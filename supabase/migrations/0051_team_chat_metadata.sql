-- Team chat stores sender details per message. The app also works without
-- this column (sender info is carried in the message content header).
alter table public.mo_messages add column if not exists metadata jsonb;
create index if not exists mo_messages_business_conversation_idx
  on public.mo_messages (business_id, conversation_id, created_at);
