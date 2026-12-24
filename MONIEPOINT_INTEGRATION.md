# Moniepoint POS Integration (Lane A: push + webhook)

Merchant-connect integration: each Busmo business connects its **own**
Moniepoint account. Busmo pushes the sale amount to the merchant's
terminal; when Moniepoint confirms payment, the sale, stock and Daily
Check reconcile automatically. **Busmo never holds merchant funds** —
settlement stays with Moniepoint. No Moniepoint partnership is required
for this lane, and none exists yet.

## How it works

1. Owner: Settings → Moniepoint POS in Busmo, follows the 5 steps
   (enable ERP Integration in Moniepoint, create API client, paste API
   key, paste Busmo webhook URL into Moniepoint + save webhook secret,
   add terminal serials).
2. Cashier: Record Sale → payment method **Moniepoint POS** (full total)
   → pick terminal → **Send to terminal**.
3. Customer pays by card or POS transfer on the terminal.
4. Moniepoint webhook (`POST /api/webhooks/moniepoint`) triggers Busmo;
   Busmo **confirms via the status API** (`GET
   /v1/transactions/merchants/{reference}`) — the webhook alone never
   marks a sale paid. Cashier UI also polls status as fallback.
5. On confirmed approval with strict reference + amount + terminal
   match, the sale is recorded **exactly once** (atomic claim +
   idempotency key = merchant reference) and stock deducts once.
   Declines/cancels leave the sale unrecorded; amount mismatches are
   flagged `mismatch` for owner review, never auto-recorded.
6. Daily Check (Cash Reconciliation) shows approved Moniepoint totals
   as expected-in-bank (not cash), pending list, and attention items.

Growth plan feature (`standard` entitlement; trial/grandfathering via
the canonical resolver).

## Code map

| Piece | Path |
|---|---|
| Migration | `supabase/migrations/0050_moniepoint_pos_integration.sql` |
| Credential encryption (AES-256-GCM) | `src/lib/pos/crypto.ts` |
| Payload parsing / matching / signature | `src/lib/pos/moniepoint-parse.ts` |
| Moniepoint API client | `src/lib/pos/moniepoint-client.ts` |
| Idempotent reconciliation | `src/lib/pos/reconcile.ts` |
| Connect / terminals / push / status / summary | `src/app/api/integrations/moniepoint/*` |
| Webhook | `src/app/api/webhooks/moniepoint/route.ts` |
| Settings UI | `src/app/owner/dashboard/MoniepointSettings.tsx` |
| Record Sale panel | `src/app/owner/dashboard/MoniepointSalePanel.tsx` |
| Daily Check lines | `src/app/owner/dashboard/MoniepointDailyCheck.tsx` |
| Unit tests | `node scripts/test-moniepoint-pos.mjs` |

## Environment variables (Vercel: Production + Preview)

| Name | Required | Notes |
|---|---|---|
| `POS_CREDENTIALS_ENCRYPTION_KEY` | **Yes** | 32-byte base64/hex. Generate: `openssl rand -base64 32`. Without it, connect fails closed (503). Rotating it makes stored credentials unreadable — merchants must reconnect. |
| `MONIEPOINT_POS_BASE_URL` | No | Defaults to `https://api.pos.moniepoint.com`. |
| `NEXT_PUBLIC_APP_URL` | Yes (existing) | Used to build the webhook URL shown to merchants. |

Merchant API keys/webhook secrets are **not** env vars — each merchant
pastes their own in Settings; stored AES-256-GCM encrypted, service-role
only (RLS with no anon/authenticated policies on `pos_connections`).

## Before go-live (majnun)

1. Merge PR, then apply migration `0050` to production Supabase.
2. Set `POS_CREDENTIALS_ENCRYPTION_KEY` in Vercel (Prod + Preview), redeploy.
3. Run the ₦100 live test below with a real Moniepoint terminal
   (terminal app ≥ 1.7.2).

## ₦100 live-test checklist (verify the unknowns)

Docs confirm the push payload (`terminalSerial`, `amount` int,
`merchantReference`, `transactionType: PURCHASE`, `paymentMethod`) and
status shape (`processingStatus` PROCESSED/CANCELLED/PENDING,
`responseCode`, `actualAmount`). These are **not yet verified live**:

- [ ] **Amount unit.** Default assumption: kobo (minor units), so a
      ₦100 sale pushes `amount: 10000`. Push a ₦100 test sale and check
      what the terminal displays. If it shows ₦10,000, the unit is
      kobo-as-assumed is wrong in the other direction — set the
      connection's `amount_unit` to `naira` (DB) and retest. If it
      shows ₦100, assumption confirmed. **Do not pilot before this.**
- [ ] **Webhook payload + signature.** Complete the test payment;
      inspect `pos_webhook_events.raw_payload` and
      `signature_verified`. If signature is `null/false` but payment
      reconciled via status API, capture the actual signature header
      name/format from the delivery and extend
      `verifyWebhookSignature` candidates.
- [ ] **Decline path.** Pay with a card that declines (or cancel on
      terminal): request must end `declined`/`cancelled`, no sale row.
- [ ] **Duplicate webhook.** Resend the webhook from Moniepoint
      dashboard: second delivery must be a no-op (one sale, one stock
      deduction).
- [ ] **POS transfer.** Pay via transfer on terminal:
      `actual_payment_method = POS_TRANSFER`, Daily Check transfer line.
- [ ] **Offline cashier.** Close Busmo after push, pay, reopen:
      sale must already be recorded by webhook reconciliation.
- [ ] **Wrong terminal serial** in Settings: push must fail cleanly
      (`push_failed`), cart intact, cash fallback works.

## Rollback

- Feature is additive: disconnecting in Settings wipes credentials;
  removing the payment method from Record Sale hides the flow.
- Migration rollback: `drop table pos_webhook_events,
  pos_payment_requests, pos_terminals, pos_connections;` (sales rows
  recorded via POS remain valid sales).
- No existing sale/cash paths were changed; `moniepoint_pos` sales
  count as bank money, never cash, in reconciliation.

## Known limits (v1)

- Moniepoint POS must cover the full sale total (no split yet).
- Pending requests expire after 30 minutes on status check.
- Nightly reconciliation sweep for stuck pendings is a follow-up
  (webhook + poll cover the pilot).
- Lane B (Busmo app on terminal via PaaP) is separate, later work.
