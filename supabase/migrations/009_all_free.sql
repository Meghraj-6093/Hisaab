-- 009_all_free.sql: there is no paid plan. Every feature is open to everyone and
-- there is no room limit.
--
-- Every plan check (room slots, feature checks, the receipts upload policy,
-- monthly bills and my_plan) goes through is_pro(), so this one function is
-- enough. The subscriptions and webhook_events tables are left in place so that
-- nothing already stored is lost.

create or replace function public.is_pro(p_user text)
returns boolean language sql immutable
set search_path = ''
as $$ select true $$;

revoke execute on function public.is_pro(text) from public, anon, authenticated;

-- Turn monthly bills that were paused because Pro ended back on. A date that has
-- already passed moves to the next one, so missed months are not added at once.
update public.recurring_bills
set active = true,
    paused_reason = null,
    next_run_on = case
      when next_run_on < (now() at time zone 'Asia/Kolkata')::date
        then public.next_month_day((now() at time zone 'Asia/Kolkata')::date, day_of_month)
      else next_run_on
    end
where paused_reason = 'pro_ended';
