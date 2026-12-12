-- 001_phase1.sql: profiles, rooms, members, chat. Matches phase 1 step 1.
-- Login is Clerk (Supabase third-party auth). auth.uid() does not work with Clerk ids; use requesting_user_id().

create or replace function public.requesting_user_id()
returns text language sql stable
set search_path = ''
as $$ select nullif(auth.jwt() ->> 'sub', '') $$;

-- PROFILES -------------------------------------------------------------
create table public.profiles (
  id           text primary key default public.requesting_user_id(),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  upi_id       text not null check (upi_id = lower(upi_id) and upi_id ~ '^[a-z0-9._-]{2,}@[a-z]{2,64}$'
                    and char_length(split_part(upi_id, '@', 1)) <= 256),   -- Postgres regex can't count past 255
  upi_name     text not null check (char_length(btrim(upi_name)) between 1 and 60),
  created_at   timestamptz not null default now()
);

-- ROOMS ----------------------------------------------------------------
create table public.rooms (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  emoji       text not null default '💸' check (char_length(emoji) between 1 and 8),
  invite_code text not null unique check (invite_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  created_by  text not null references public.profiles(id),
  created_at  timestamptz not null default now()
);

create table public.room_members (
  room_id   uuid not null references public.rooms(id) on delete cascade,
  user_id   text not null references public.profiles(id) on delete cascade,
  role      text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index room_members_user_idx on public.room_members (user_id);

-- MESSAGES -------------------------------------------------------------
create table public.messages (
  id         bigint generated always as identity primary key,
  room_id    uuid not null references public.rooms(id) on delete cascade,
  sender_id  text references public.profiles(id),      -- null only for messages Hisaab itself posts by cron
  kind       text not null default 'text' check (kind in ('text', 'expense', 'payment', 'system')),
  body       text not null check (char_length(body) between 1 and 2000),
  expense_id uuid,                                      -- FK added in 002
  payment_id uuid,                                      -- FK added in 003
  created_at timestamptz not null default now()
);
create index messages_room_created_idx on public.messages (room_id, created_at desc);

-- HELPERS (security definer so policies don't recurse) -----------------
create or replace function public.is_room_member(room uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.room_members m
                 where m.room_id = room and m.user_id = public.requesting_user_id())
$$;

create or replace function public.is_room_owner(room uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.room_members m
                 where m.room_id = room and m.user_id = public.requesting_user_id() and m.role = 'owner')
$$;

create or replace function public.shares_room_with(other text)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.room_members a
                 join public.room_members b on b.room_id = a.room_id
                 where a.user_id = public.requesting_user_id() and b.user_id = other)
$$;

-- RLS ------------------------------------------------------------------
alter table public.profiles     enable row level security;
alter table public.rooms        enable row level security;
alter table public.room_members enable row level security;
alter table public.messages     enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = public.requesting_user_id() or public.shares_room_with(id));
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = public.requesting_user_id());
create policy profiles_update on public.profiles for update to authenticated
  using (id = public.requesting_user_id()) with check (id = public.requesting_user_id());

create policy rooms_select on public.rooms for select to authenticated
  using (public.is_room_member(id));
create policy rooms_update_owner on public.rooms for update to authenticated
  using (public.is_room_owner(id)) with check (public.is_room_owner(id));   -- dropped in 004 (RPC only)

create policy members_select on public.room_members for select to authenticated
  using (public.is_room_member(room_id));
create policy members_delete on public.room_members for delete to authenticated
  using (user_id = public.requesting_user_id() or public.is_room_owner(room_id));  -- dropped in 004 (RPC only)

create policy messages_select on public.messages for select to authenticated
  using (public.is_room_member(room_id));
create policy messages_insert on public.messages for insert to authenticated
  with check (public.is_room_member(room_id)
              and sender_id = public.requesting_user_id()
              and kind = 'text' and expense_id is null and payment_id is null);

-- RPCs -----------------------------------------------------------------
create or replace function public.gen_invite_code()
returns text language plpgsql volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- 32 chars, no 0 O 1 I
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 32), 1);
    end loop;
    exit when not exists (select 1 from public.rooms where invite_code = code);
  end loop;
  return code;
end $$;

create or replace function public.create_room(p_name text, p_emoji text default '💸')
returns public.rooms language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  r public.rooms;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = me) then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  insert into public.rooms (name, emoji, invite_code, created_by)
  values (btrim(p_name), coalesce(nullif(btrim(p_emoji), ''), '💸'), public.gen_invite_code(), me)
  returning * into r;
  insert into public.room_members (room_id, user_id, role) values (r.id, me, 'owner');
  insert into public.messages (room_id, sender_id, kind, body)
  select r.id, me, 'system', p.display_name || ' created the room' from public.profiles p where p.id = me;
  return r;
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
  if not exists (select 1 from public.profiles where id = me) then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  select id into rid from public.rooms where invite_code = upper(regexp_replace(p_code, '\s', '', 'g'));
  if rid is null then raise exception 'room_not_found' using errcode = 'P0002'; end if;
  if exists (select 1 from public.room_members where room_id = rid and user_id = me) then
    return rid;
  end if;
  insert into public.room_members (room_id, user_id, role) values (rid, me, 'member');
  insert into public.messages (room_id, sender_id, kind, body)
  select rid, me, 'system', p.display_name || ' joined' from public.profiles p where p.id = me;
  return rid;
end $$;

create or replace function public.room_preview(p_code text)
returns table (name text, emoji text, member_count int)
language sql stable security definer
set search_path = ''
as $$
  select r.name, r.emoji, (select count(*)::int from public.room_members m where m.room_id = r.id)
  from public.rooms r
  where public.requesting_user_id() is not null
    and r.invite_code = upper(regexp_replace(p_code, '\s', '', 'g'))
$$;

alter publication supabase_realtime add table public.messages;
