-- 008_recurring_retry.sql
-- Fix: turning a monthly bill back on after a failed run skipped the failed month.
-- run_recurring_bills() pauses a bill with paused_reason = 'error' and leaves
-- next_run_on at the failed date. The old set_recurring_bill_active() then moved
-- next_run_on to next month, so that month's bill was never added, even though the
-- app says "Turn it on to try again".
--
-- Now, when a bill paused by an error is turned back on and its failed date is still
-- in the current IST month, next_run_on is kept. The next cron run (next_run_on <= today)
-- retries that month. Other cases are unchanged.

create or replace function public.set_recurring_bill_active(p_bill_id uuid, p_active boolean)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  b public.recurring_bills;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  keep_failed boolean;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select * into b from public.recurring_bills where id = p_bill_id for update;
  if b.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.created_by <> me then raise exception 'not_creator' using errcode = '42501'; end if;
  if p_active then perform public.assert_feature(me, 'recurring'); end if;

  keep_failed := p_active
    and b.paused_reason = 'error'
    and b.next_run_on < today
    and date_trunc('month', b.next_run_on) = date_trunc('month', today);

  update public.recurring_bills
  set active = p_active,
      paused_reason = case when p_active then null else 'paused_by_user' end,
      next_run_on = case
        when p_active and b.next_run_on < today and not keep_failed
          then public.next_month_day(today, b.day_of_month)
        else b.next_run_on
      end
  where id = b.id;
end $$;
