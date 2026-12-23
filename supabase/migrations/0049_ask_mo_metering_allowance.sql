-- 0049: Ask MO server credit metering — monthly plan allowance on the
-- existing MO credit wallet (one wallet for Ask MO + MO Sales).
--
-- Apply BEFORE setting ASK_MO_METERING_STRICT=1 / ENTITLEMENT_STRICT=1.
-- The app code fails open (logged) if this migration is not applied yet,
-- so merge order is not a lockout risk; insufficient-credit 402s only
-- start once these RPCs exist.
--
-- Rollback: drop functions mo_credits_debit_metered / mo_credits_refund_metered,
-- restore mo_credits_available / mo_credits_deduct_for_response /
-- mo_credits_refund_usage from 0007, drop the allowance_* columns.
-- Ledger rows written by metered debits are ordinary message_usage rows
-- and remain valid after rollback.

alter table public.mo_credit_wallets
  add column if not exists allowance_credits_granted integer not null default 0,
  add column if not exists allowance_credits_used integer not null default 0,
  add column if not exists allowance_period text,
  add column if not exists allowance_plan text;

-- Available = remaining allowance (current period only is enforced by the
-- debit RPC resetting stale periods) + remaining trial + remaining purchased.
create or replace function public.mo_credits_available(w public.mo_credit_wallets)
returns integer
language sql
immutable
as $$
  select greatest(
    0,
    greatest(0, coalesce(w.allowance_credits_granted, 0) - coalesce(w.allowance_credits_used, 0))
    + (w.trial_credits_granted - w.trial_credits_used)
    + (w.purchased_credits - w.purchased_credits_used)
  );
$$;

-- Atomic metered debit (Ask MO / industries MO / transcribe / builder AI).
-- Ensures the wallet exists, (re)grants the monthly allowance when the
-- period rolls or the plan allowance grows, then debits
-- allowance -> trial -> purchased. Idempotent on p_idempotency_key
-- (stored as ledger message_id; unique index from 0007).
create or replace function public.mo_credits_debit_metered(
  p_business_id text,
  p_amount integer,
  p_allowance integer,
  p_period text,
  p_idempotency_key text,
  p_description text default 'Ask MO message',
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  w public.mo_credit_wallets%rowtype;
  available integer;
  use_allowance integer;
  use_trial integer;
  use_purchased integer;
  new_balance integer;
  lid text;
begin
  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_amount');
  end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) = 0 then
    return jsonb_build_object('ok', false, 'error', 'idempotency_key_required');
  end if;

  insert into public.mo_credit_wallets (business_id)
  values (p_business_id)
  on conflict (business_id) do nothing;

  select * into w
  from public.mo_credit_wallets
  where business_id = p_business_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_wallet', 'balance', 0);
  end if;

  -- Idempotent: same request already charged (checked before allowance
  -- reset so a retry in a new period does not re-charge or re-grant).
  select id into lid
  from public.mo_credit_ledger
  where business_id = p_business_id
    and type = 'message_usage'
    and message_id = p_idempotency_key
  limit 1;
  if lid is not null then
    return jsonb_build_object(
      'ok', true, 'balance', public.mo_credits_available(w),
      'ledger_id', lid, 'duplicate', true
    );
  end if;

  -- Monthly allowance: reset on period roll; top up (never shrink
  -- mid-period) when the plan allowance increased, e.g. after upgrade.
  if w.allowance_period is distinct from p_period then
    update public.mo_credit_wallets set
      allowance_credits_granted = greatest(coalesce(p_allowance, 0), 0),
      allowance_credits_used = 0,
      allowance_period = p_period,
      allowance_plan = p_metadata->>'plan',
      updated_at = now()
    where business_id = p_business_id
    returning * into w;
  elsif coalesce(p_allowance, 0) > w.allowance_credits_granted then
    update public.mo_credit_wallets set
      allowance_credits_granted = p_allowance,
      allowance_plan = p_metadata->>'plan',
      updated_at = now()
    where business_id = p_business_id
    returning * into w;
  end if;

  available := public.mo_credits_available(w);
  if available < p_amount then
    return jsonb_build_object('ok', false, 'error', 'insufficient_credits', 'balance', available);
  end if;

  use_allowance := least(p_amount, greatest(0, w.allowance_credits_granted - w.allowance_credits_used));
  use_trial := least(p_amount - use_allowance, greatest(0, w.trial_credits_granted - w.trial_credits_used));
  use_purchased := p_amount - use_allowance - use_trial;

  update public.mo_credit_wallets set
    allowance_credits_used = allowance_credits_used + use_allowance,
    trial_credits_used = trial_credits_used + use_trial,
    purchased_credits_used = purchased_credits_used + use_purchased,
    total_credits_used = total_credits_used + p_amount,
    updated_at = now()
  where business_id = p_business_id
  returning * into w;

  new_balance := public.mo_credits_available(w);
  lid := gen_random_uuid()::text;

  insert into public.mo_credit_ledger (
    id, business_id, type, amount, balance_after, message_id, description, metadata
  ) values (
    lid, p_business_id, 'message_usage', -p_amount, new_balance,
    p_idempotency_key, p_description,
    coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object(
      'from_allowance', use_allowance,
      'from_trial', use_trial,
      'from_purchased', use_purchased,
      'period', p_period
    )
  );

  return jsonb_build_object(
    'ok', true, 'balance', new_balance, 'ledger_id', lid,
    'from_allowance', use_allowance, 'from_trial', use_trial,
    'from_purchased', use_purchased
  );
end;
$$;

-- Refund a metered debit (provider failure after charging). Idempotent.
create or replace function public.mo_credits_refund_metered(
  p_business_id text,
  p_idempotency_key text,
  p_reason text default 'provider_failed'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  usage_row public.mo_credit_ledger%rowtype;
  w public.mo_credit_wallets%rowtype;
  refund_amt integer;
  from_allowance integer;
  from_trial integer;
  from_purchased integer;
  new_balance integer;
  lid text;
  existing text;
begin
  select * into usage_row
  from public.mo_credit_ledger
  where business_id = p_business_id
    and type = 'message_usage'
    and message_id = p_idempotency_key
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'usage_not_found');
  end if;

  select id into existing
  from public.mo_credit_ledger
  where business_id = p_business_id
    and type = 'refund'
    and message_id = p_idempotency_key
  limit 1;
  if existing is not null then
    select * into w from public.mo_credit_wallets where business_id = p_business_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'ledger_id', existing, 'balance', public.mo_credits_available(w));
  end if;

  refund_amt := abs(usage_row.amount);
  from_allowance := coalesce((usage_row.metadata->>'from_allowance')::int, 0);
  from_trial := coalesce((usage_row.metadata->>'from_trial')::int, 0);
  from_purchased := coalesce((usage_row.metadata->>'from_purchased')::int, refund_amt - from_allowance - from_trial);

  select * into w from public.mo_credit_wallets where business_id = p_business_id for update;

  update public.mo_credit_wallets set
    allowance_credits_used = greatest(0, allowance_credits_used - from_allowance),
    trial_credits_used = greatest(0, trial_credits_used - from_trial),
    purchased_credits_used = greatest(0, purchased_credits_used - from_purchased),
    total_credits_used = greatest(0, total_credits_used - refund_amt),
    updated_at = now()
  where business_id = p_business_id
  returning * into w;

  new_balance := public.mo_credits_available(w);
  lid := gen_random_uuid()::text;
  insert into public.mo_credit_ledger (
    id, business_id, type, amount, balance_after, message_id, description, metadata
  ) values (
    lid, p_business_id, 'refund', refund_amt, new_balance, p_idempotency_key,
    coalesce(p_reason, 'Refund unused MO credit'),
    jsonb_build_object(
      'from_allowance', from_allowance, 'from_trial', from_trial,
      'from_purchased', from_purchased, 'reason', p_reason
    )
  );

  return jsonb_build_object('ok', true, 'ledger_id', lid, 'balance', new_balance, 'refunded', refund_amt);
end;
$$;

-- MO Sales deduct now spends allowance first too (one wallet, one balance),
-- and its refund restores the allowance portion.
create or replace function public.mo_credits_deduct_for_response(
  p_business_id text,
  p_amount integer,
  p_conversation_id text default null,
  p_message_id text default null,
  p_provider_message_id text default null,
  p_description text default 'MO response'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  w public.mo_credit_wallets%rowtype;
  available integer;
  use_allowance integer;
  use_trial integer;
  use_purchased integer;
  new_balance integer;
  lid text;
begin
  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_amount');
  end if;

  select * into w
  from public.mo_credit_wallets
  where business_id = p_business_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_wallet', 'balance', 0);
  end if;

  if p_message_id is not null then
    select id into lid
    from public.mo_credit_ledger
    where business_id = p_business_id
      and type = 'message_usage'
      and message_id = p_message_id
    limit 1;
    if lid is not null then
      return jsonb_build_object('ok', true, 'balance', public.mo_credits_available(w), 'ledger_id', lid, 'duplicate', true);
    end if;
  end if;

  available := public.mo_credits_available(w);
  if available < p_amount then
    return jsonb_build_object('ok', false, 'error', 'insufficient_credits', 'balance', available);
  end if;

  use_allowance := least(p_amount, greatest(0, w.allowance_credits_granted - w.allowance_credits_used));
  use_trial := least(p_amount - use_allowance, greatest(0, w.trial_credits_granted - w.trial_credits_used));
  use_purchased := p_amount - use_allowance - use_trial;

  update public.mo_credit_wallets set
    allowance_credits_used = allowance_credits_used + use_allowance,
    trial_credits_used = trial_credits_used + use_trial,
    purchased_credits_used = purchased_credits_used + use_purchased,
    total_credits_used = total_credits_used + p_amount,
    updated_at = now()
  where business_id = p_business_id
  returning * into w;

  new_balance := public.mo_credits_available(w);
  lid := gen_random_uuid()::text;

  insert into public.mo_credit_ledger (
    id, business_id, type, amount, balance_after,
    conversation_id, message_id, provider_message_id, description, metadata
  ) values (
    lid, p_business_id, 'message_usage', -p_amount, new_balance,
    p_conversation_id, p_message_id, p_provider_message_id, p_description,
    jsonb_build_object('from_allowance', use_allowance, 'from_trial', use_trial, 'from_purchased', use_purchased)
  );

  return jsonb_build_object(
    'ok', true, 'balance', new_balance, 'ledger_id', lid,
    'from_allowance', use_allowance, 'from_trial', use_trial, 'from_purchased', use_purchased
  );
end;
$$;

create or replace function public.mo_credits_refund_usage(
  p_business_id text,
  p_message_id text,
  p_reason text default 'outbound_send_failed'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  usage_row public.mo_credit_ledger%rowtype;
  w public.mo_credit_wallets%rowtype;
  refund_amt integer;
  from_allowance integer;
  from_trial integer;
  from_purchased integer;
  new_balance integer;
  lid text;
  existing text;
begin
  select * into usage_row
  from public.mo_credit_ledger
  where business_id = p_business_id
    and type = 'message_usage'
    and message_id = p_message_id
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'usage_not_found');
  end if;

  select id into existing
  from public.mo_credit_ledger
  where business_id = p_business_id
    and type = 'refund'
    and message_id = p_message_id
  limit 1;
  if existing is not null then
    select * into w from public.mo_credit_wallets where business_id = p_business_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'ledger_id', existing, 'balance', public.mo_credits_available(w));
  end if;

  refund_amt := abs(usage_row.amount);
  from_allowance := coalesce((usage_row.metadata->>'from_allowance')::int, 0);
  from_trial := coalesce((usage_row.metadata->>'from_trial')::int, 0);
  from_purchased := coalesce((usage_row.metadata->>'from_purchased')::int, refund_amt - from_allowance - from_trial);

  select * into w from public.mo_credit_wallets where business_id = p_business_id for update;

  update public.mo_credit_wallets set
    allowance_credits_used = greatest(0, allowance_credits_used - from_allowance),
    trial_credits_used = greatest(0, trial_credits_used - from_trial),
    purchased_credits_used = greatest(0, purchased_credits_used - from_purchased),
    total_credits_used = greatest(0, total_credits_used - refund_amt),
    updated_at = now()
  where business_id = p_business_id
  returning * into w;

  new_balance := public.mo_credits_available(w);
  lid := gen_random_uuid()::text;
  insert into public.mo_credit_ledger (
    id, business_id, type, amount, balance_after,
    conversation_id, message_id, provider_message_id, description, metadata
  ) values (
    lid, p_business_id, 'refund', refund_amt, new_balance,
    usage_row.conversation_id, p_message_id, usage_row.provider_message_id,
    coalesce(p_reason, 'Refund unused MO response credit'),
    jsonb_build_object('from_allowance', from_allowance, 'from_trial', from_trial, 'from_purchased', from_purchased, 'reason', p_reason)
  );

  return jsonb_build_object('ok', true, 'ledger_id', lid, 'balance', new_balance, 'refunded', refund_amt);
end;
$$;

-- These RPCs are service-role only. 0007 left EXECUTE granted to PUBLIC,
-- which with security definer let any anon-key holder grant/deduct credits.
revoke execute on function public.mo_credits_debit_metered(text, integer, integer, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.mo_credits_refund_metered(text, text, text) from public, anon, authenticated;
revoke execute on function public.mo_credits_deduct_for_response(text, integer, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.mo_credits_refund_usage(text, text, text) from public, anon, authenticated;
revoke execute on function public.mo_credits_ensure_trial(text, integer) from public, anon, authenticated;
revoke execute on function public.mo_credits_grant_purchase(text, integer, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.mo_credits_debit_metered(text, integer, integer, text, text, text, jsonb) to service_role;
grant execute on function public.mo_credits_refund_metered(text, text, text) to service_role;
grant execute on function public.mo_credits_deduct_for_response(text, integer, text, text, text, text) to service_role;
grant execute on function public.mo_credits_refund_usage(text, text, text) to service_role;
grant execute on function public.mo_credits_ensure_trial(text, integer) to service_role;
grant execute on function public.mo_credits_grant_purchase(text, integer, text, text, integer, text) to service_role;
