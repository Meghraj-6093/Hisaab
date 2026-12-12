-- 004_phase4.sql: room management, leaving, deleting an account, push tokens, rate limits.

-- PROFILES: soft delete and column-level write rights -----------------
alter table public.profiles add column deleted_at timestamptz;
alter table public.profiles alter column upi_id drop not null, alter column upi_name drop not null;
alter table public.profiles add constraint profiles_upi_required
  check (deleted_at is not null or (upi_id is not null and upi_name is not null));

-- Users may only change these columns on their own row (RLS still limits the row).
revoke update on public.profiles from anon, authenticated;
grant update (display_name, upi_id, upi_name) on public.profiles to authenticated;

-- ROOMS and MEMBERS: changes go through RPCs only ----------------------
drop policy rooms_update_owner on public.rooms;
drop policy members_delete on public.room_members;
revoke insert, update, delete on public.rooms, public.room_members from anon, authenticated;
revoke update, delete on public.messages from anon, authenticated;

-- Chat: no new text in archived rooms, and the sender's account must exist.
drop policy messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (public.is_room_member(room_id)
              and sender_id = public.requesting_user_id()
              and kind = 'text' and expense_id is null and payment_id is null
              and not exists (select 1 from public.rooms r where r.id = room_id and r.archived_at is not null));

-- At most 30 chat messages a minute per person (stops a stuck loop or spam).
create or replace function public.limit_message_rate()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  if new.kind = 'text' and new.sender_id is not null and
     (select count(*) from public.messages
      where sender_id = new.sender_id and kind = 'text' and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'too_many_messages' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger messages_rate_limit before insert on public.messages
  for each row execute function public.limit_message_rate();

-- PUSH TOKENS (Expo push, Android APK only) ----------------------------
create table public.push_tokens (
  token      text primary key,
  user_id    text not null references public.profiles(id) on delete cascade,
  platform   text not null check (platform in ('android', 'ios', 'web')),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
create policy push_tokens_select on public.push_tokens for select to authenticated
  using (user_id = public.requesting_user_id());
create policy push_tokens_delete on public.push_tokens for delete to authenticated
  using (user_id = public.requesting_user_id());

-- Save this phone's token. If another account used the same phone before, the token moves to this account.
create or replace function public.save_push_token(p_token text, p_platform text)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_token !~ '^ExponentPushToken\[[A-Za-z0-9_-]+\]$' then raise exception 'bad_push_token' using errcode = 'P0001'; end if;
  insert into public.push_tokens (token, user_id, platform) values (p_token, me, p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end $$;

-- JOIN RATE LIMIT ------------------------------------------------------
create table public.join_attempts (
  id         bigint generated always as identity primary key,
  user_id    text not null,
  created_at timestamptz not null default now()
);
create index join_attempts_user_idx on public.join_attempts (user_id, created_at desc);
alter table public.join_attempts enable row level security;   -- no policies: only security definer code touches it

create or replace function public.note_join_attempt(p_user text)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.join_attempts
      where user_id = p_user and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'too_many_join_attempts' using errcode = 'P0001';
  end if;
  insert into public.join_attempts (user_id) values (p_user);
end $$;
revoke execute on function public.note_join_attempt(text) from public, anon, authenticated;

-- Free room limit hook. A no-op until 005 replaces it.
create or replace function public.assert_room_slot(p_user text)
returns void language plpgsql stable
set search_path = ''
as $$ begin return; end $$;

create or replace function public.create_room(p_name text, p_emoji text default '💸')
returns public.rooms language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  r public.rooms;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = me and deleted_at is null) then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  perform public.assert_room_slot(me);
  insert into public.rooms (name, emoji, invite_code, created_by)
  values (btrim(p_name), coalesce(nullif(btrim(p_emoji), ''), '💸'), public.gen_invite_code(), me)
  returning * into r;
  insert into public.room_members (room_id, user_id, role) values (r.id, me, 'owner');
  insert into public.messages (room_id, sender_id, kind, body)
  values (r.id, me, 'system', public.display_name_of(me) || ' created the room');
  return r;
end $$;

-- Preview before joining. Counts toward the join limit so codes can't be guessed quickly.
create or replace function public.room_preview(p_code text)
returns table (name text, emoji text, member_count int)
language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  perform public.note_join_attempt(me);
  return query
    select r.name, r.emoji, (select count(*)::int from public.room_members m where m.room_id = r.id)
    from public.rooms r
    where r.invite_code = upper(regexp_replace(p_code, '\s', '', 'g')) and r.archived_at is null;
end $$;

create or replace function public.join_room(p_code text)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  rid uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = me and deleted_at is null) then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  select id into rid from public.rooms
  where invite_code = upper(regexp_replace(p_code, '\s', '', 'g')) and archived_at is null;
  if rid is not null and exists (select 1 from public.room_members where room_id = rid and user_id = me) then
    return rid;
  end if;
  perform public.note_join_attempt(me);
  -- Not found returns null instead of raising, so the attempt above is kept (a raise would undo it).
  if rid is null then return null; end if;
  perform public.assert_room_slot(me);
  insert into public.room_members (room_id, user_id, role) values (rid, me, 'member');
  insert into public.messages (room_id, sender_id, kind, body)
  values (rid, me, 'system', public.display_name_of(me) || ' joined');
  return rid;
end $$;

-- ROOM MANAGEMENT -----------------------------------------------------
create or replace function public.net_in_room(p_room uuid, p_user text)
returns bigint language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select sum(e.amount_paise) from public.expenses e where e.room_id = p_room and e.paid_by = p_user and e.deleted_at is null), 0)
  - coalesce(
    (select sum(s.share_paise) from public.expense_shares s join public.expenses e on e.id = s.expense_id
     where e.room_id = p_room and s.user_id = p_user and e.deleted_at is null), 0)
  + coalesce(
    (select sum(p.amount_paise) from public.payments p where p.room_id = p_room and p.from_user = p_user and p.status = 'confirmed'), 0)
  - coalesce(
    (select sum(p.amount_paise) from public.payments p where p.room_id = p_room and p.to_user = p_user and p.status = 'confirmed'), 0)
$$;
revoke execute on function public.net_in_room(uuid, text) from public, anon, authenticated;

create or replace function public.update_room(p_room_id uuid, p_name text, p_emoji text)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and user_id = me and role = 'owner') then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  if exists (select 1 from public.rooms where id = p_room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
  update public.rooms set name = btrim(p_name), emoji = coalesce(nullif(btrim(p_emoji), ''), emoji) where id = p_room_id;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' renamed the room to ' || btrim(p_name));
end $$;

create or replace function public.rotate_invite_code(p_room_id uuid)
returns text language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id(); new_code text;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and user_id = me and role = 'owner') then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  new_code := public.gen_invite_code();
  update public.rooms set invite_code = new_code where id = p_room_id;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' made a new invite code. The old one no longer works.');
  return new_code;
end $$;

-- Owner removes someone. Allowed only when that person is settled (less than ₹1 either way).
create or replace function public.remove_member(p_room_id uuid, p_user text)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and user_id = me and role = 'owner') then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  if p_user = me then raise exception 'use_leave_room' using errcode = 'P0001'; end if;
  if not public.is_member_of(p_room_id, p_user) then raise exception 'not_a_member' using errcode = 'P0001'; end if;
  if abs(public.net_in_room(p_room_id, p_user)) >= 100 then raise exception 'member_not_settled' using errcode = 'P0001'; end if;
  delete from public.room_members where room_id = p_room_id and user_id = p_user;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' removed ' || public.display_name_of(p_user));
end $$;

-- Leave a room. Blocked while you owe or are owed ₹1 or more.
-- If the owner leaves, the earliest-joined member becomes owner. If nobody is left, the room is archived.
create or replace function public.leave_room(p_room_id uuid)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  was_owner boolean; heir text;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select role = 'owner' into was_owner from public.room_members where room_id = p_room_id and user_id = me;
  if was_owner is null then raise exception 'not_a_member' using errcode = 'P0001'; end if;
  if abs(public.net_in_room(p_room_id, me)) >= 100 then raise exception 'not_settled' using errcode = 'P0001'; end if;
  delete from public.room_members where room_id = p_room_id and user_id = me;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' left');
  if was_owner then
    select user_id into heir from public.room_members where room_id = p_room_id order by joined_at, user_id limit 1;
    if heir is null then
      update public.rooms set archived_at = now() where id = p_room_id;
    else
      update public.room_members set role = 'owner' where room_id = p_room_id and user_id = heir;
      insert into public.messages (room_id, sender_id, kind, body)
      values (p_room_id, null, 'system', public.display_name_of(heir) || ' is now the room owner');
    end if;
  end if;
end $$;

-- Owner archives a room once everyone is settled. Archived rooms are read-only and don't count toward the Free limit.
create or replace function public.archive_room(p_room_id uuid)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and user_id = me and role = 'owner') then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  if exists (select 1 from public.room_members m where m.room_id = p_room_id
             and abs(public.net_in_room(p_room_id, m.user_id)) >= 100) then
    raise exception 'room_not_settled' using errcode = 'P0001';
  end if;
  update public.rooms set archived_at = coalesce(archived_at, now()) where id = p_room_id;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' archived the room');
end $$;

-- Delete my account (step 1 of 2; /api/account/delete then deletes the Clerk user).
-- Blocked while any room is unsettled. Keeps old bills readable as "Deleted user".
create or replace function public.delete_my_account()
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id(); rid uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if exists (select 1 from public.room_members m where m.user_id = me
             and abs(public.net_in_room(m.room_id, me)) >= 100) then
    raise exception 'not_settled' using errcode = 'P0001';
  end if;
  for rid in select room_id from public.room_members where user_id = me loop
    perform public.leave_room(rid);
  end loop;
  delete from public.push_tokens where user_id = me;
  update public.profiles set display_name = 'Deleted user', upi_id = null, upi_name = null, deleted_at = now()
  where id = me;
end $$;
