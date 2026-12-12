-- 005b_grants.sql: Table grants for Phase 5 tables under RLS
grant select on public.subscriptions, public.recurring_bills, public.recurring_bill_people to authenticated;
