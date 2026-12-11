-- K-Findy Team mode database.
--
-- Paste all of this into Supabase → SQL Editor → Run. It is safe to run again
-- after an update: it only creates what is missing and refreshes the functions.
--
-- How it stays fair:
--   • Players sign in anonymously (no email), so each one has a private ID.
--   • Players can only READ their own room. Nobody can write to the tables directly.
--   • Every change goes through the functions below, which check on the server
--     who is asking: only a room's admin can start, reveal, move on or remove players,
--     and every found spot is checked against the real answer boxes.

-- ─────────────────────────────────────────────────────────────── tables

create table if not exists public.rooms (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique check (code ~ '^[0-9]{5}$'),
  status       text not null default 'lobby' check (status in ('lobby', 'playing', 'finished')),
  spot_count   int  not null default 5 check (spot_count in (3, 5, 7)),
  set_version  text not null default '',          -- which photo set the game was built with
  rounds       jsonb not null default '[]'::jsonb, -- the pictures of this game and their answer boxes
  round_index  int  not null default 0,
  revealed     boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.players (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references public.rooms (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 20),
  color        text not null check (color in ('#ff4d6d', '#ff9f1c', '#ffd23f', '#3ddc97', '#2ec4f1', '#4d7cff', '#9d6bff', '#ff6bd6')),
  is_admin     boolean not null default false,
  locked_until timestamptz not null default '-infinity', -- a short pause after a wrong claim
  joined_at    timestamptz not null default now(),
  unique (room_id, user_id),
  unique (room_id, color)
);
create unique index if not exists players_one_admin on public.players (room_id) where is_admin;
create index if not exists players_user on public.players (user_id);

create table if not exists public.finds (
  room_id      uuid not null references public.rooms (id) on delete cascade,
  round        int  not null,
  spot         int  not null,
  player_id    uuid references public.players (id) on delete set null,
  color        text not null,                      -- kept, so a circle stays if its finder leaves
  found_at     timestamptz not null default now(),
  primary key (room_id, round, spot)
);

-- ─────────────────────────────────────────────────────────────── private helpers
-- Kept in their own schema, which the public API does not expose.

create schema if not exists kfindy;
revoke all on schema kfindy from public;
grant usage on schema kfindy to authenticated;

create or replace function kfindy.palette() returns text[]
language sql immutable set search_path = '' as $$
  select array['#ff4d6d', '#ff9f1c', '#ffd23f', '#3ddc97', '#2ec4f1', '#4d7cff', '#9d6bff', '#ff6bd6']
$$;

-- Is the person asking a member of this room? Used by the read rules.
create or replace function kfindy.is_member(p_room uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.players where room_id = p_room and user_id = (select auth.uid()))
$$;

create or replace function kfindy.me(p_room uuid) returns public.players
language plpgsql stable security definer set search_path = '' as $$
declare v public.players;
begin
  if auth.uid() is null then raise exception 'Please reopen K-Findy and try again.'; end if;
  select * into v from public.players where room_id = p_room and user_id = auth.uid();
  if not found then raise exception 'You are not in this room any more.'; end if;
  return v;
end $$;

create or replace function kfindy.admin(p_room uuid) returns public.players
language plpgsql stable security definer set search_path = '' as $$
declare v public.players := kfindy.me(p_room);
begin
  if not v.is_admin then raise exception 'Only the room''s host can do that.'; end if;
  return v;
end $$;

-- The colour asked for if it is free, otherwise the first free one.
create or replace function kfindy.free_color(p_room uuid, p_wanted text, p_except uuid default null) returns text
language plpgsql stable security definer set search_path = '' as $$
declare c text;
begin
  if p_wanted = any (kfindy.palette()) and not exists (
    select 1 from public.players where room_id = p_room and color = p_wanted and id is distinct from p_except) then
    return p_wanted;
  end if;
  foreach c in array kfindy.palette() loop
    if not exists (select 1 from public.players where room_id = p_room and color = c and id is distinct from p_except) then
      return c;
    end if;
  end loop;
  raise exception 'That room is full (8 players).';
end $$;

-- Remove a player; if it was the host, the longest-standing player becomes host,
-- and an empty room is closed.
create or replace function kfindy.drop_player(p public.players) returns void
language plpgsql security definer set search_path = '' as $$
declare v_next uuid;
begin
  delete from public.players where id = p.id;
  if p.is_admin then
    select id into v_next from public.players where room_id = p.room_id order by joined_at limit 1;
    if v_next is null then
      delete from public.rooms where id = p.room_id;
      return;
    end if;
    update public.players set is_admin = true where id = v_next;
  end if;
  update public.rooms set updated_at = now() where id = p.room_id;
end $$;

create or replace function kfindy.clean_name(p_name text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 20);
begin
  if v = '' then raise exception 'Type your name first.'; end if;
  return v;
end $$;

-- ─────────────────────────────────────────────────────────────── read rules

alter table public.rooms   enable row level security;
alter table public.players enable row level security;
alter table public.finds   enable row level security;

revoke all on public.rooms, public.players, public.finds from anon, authenticated;
grant select on public.rooms, public.players, public.finds to authenticated;

drop policy if exists "members read their room" on public.rooms;
create policy "members read their room" on public.rooms
  for select to authenticated using ((select kfindy.is_member(id)));

drop policy if exists "members read their room's players" on public.players;
create policy "members read their room's players" on public.players
  for select to authenticated using ((select kfindy.is_member(room_id)));

drop policy if exists "members read their room's finds" on public.finds;
create policy "members read their room's finds" on public.finds
  for select to authenticated using ((select kfindy.is_member(room_id)));

-- Live updates: tell Supabase Realtime to watch these tables.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['rooms', 'players', 'finds'] loop
      if not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────── game functions

-- Everything one player needs to draw the room. Null if they are not in it.
create or replace function public.room_state(p_room uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not kfindy.is_member(p_room) then null else jsonb_build_object(
    'room', (select jsonb_build_object('id', r.id, 'code', r.code, 'status', r.status, 'spot_count', r.spot_count,
                                       'set_version', r.set_version, 'rounds', r.rounds, 'round_index', r.round_index,
                                       'revealed', r.revealed, 'updated_at', r.updated_at)
             from public.rooms r where r.id = p_room),
    'players', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'color', p.color,
                                                             'is_admin', p.is_admin, 'me', p.user_id = auth.uid())
                                          order by p.joined_at), '[]'::jsonb)
                from public.players p where p.room_id = p_room),
    'finds', (select coalesce(jsonb_agg(jsonb_build_object('round', f.round, 'spot', f.spot, 'player_id', f.player_id,
                                                           'color', f.color) order by f.found_at), '[]'::jsonb)
              from public.finds f where f.room_id = p_room)
  ) end
$$;

-- New game: makes a room with a fresh 5-digit code and its creator as host.
-- Hosting a new room hands over (or closes) any room you were hosting before.
create or replace function public.create_room(p_name text, p_color text, p_spots int, p_version text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_name text := kfindy.clean_name(p_name);
  v_room public.rooms;
  v_old  public.players;
  v_try  int := 0;
begin
  if v_uid is null then raise exception 'Please reopen K-Findy and try again.'; end if;
  if p_spots not in (3, 5, 7) then raise exception 'Pick 3, 5 or 7 differences.'; end if;
  for v_old in select * from public.players where user_id = v_uid and is_admin loop
    perform kfindy.drop_player(v_old);
  end loop;
  loop
    v_try := v_try + 1;
    begin
      insert into public.rooms (code, spot_count, set_version)
      values (lpad((10000 + floor(random() * 90000))::int::text, 5, '0'), p_spots, left(coalesce(p_version, ''), 40))
      returning * into v_room;
      exit;
    exception when unique_violation then
      if v_try >= 30 then raise exception 'Could not find a free room code. Please try again.'; end if;
    end;
  end loop;
  insert into public.players (room_id, user_id, name, color, is_admin)
  values (v_room.id, v_uid, v_name, kfindy.free_color(v_room.id, p_color), true);
  return jsonb_build_object('room_id', v_room.id, 'code', v_room.code);
end $$;

-- Join with a code. Joining a room you are already in just brings you back.
create or replace function public.join_room(p_code text, p_name text, p_color text, p_version text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_name text := kfindy.clean_name(p_name);
  v_room public.rooms;
  v_me   public.players;
begin
  if v_uid is null then raise exception 'Please reopen K-Findy and try again.'; end if;
  select * into v_room from public.rooms where code = btrim(coalesce(p_code, '')) for update;
  if not found then raise exception 'No room with that code. Check the 5 digits.'; end if;
  if v_room.set_version <> '' and coalesce(p_version, '') <> v_room.set_version then
    raise exception 'You and the host have different versions of K-Findy. Both close the app fully, reopen it, and try again.';
  end if;
  select * into v_me from public.players where room_id = v_room.id and user_id = v_uid;
  if found then
    update public.players set name = v_name where id = v_me.id;
  else
    if (select count(*) from public.players where room_id = v_room.id) >= 8 then
      raise exception 'That room is full (8 players).';
    end if;
    insert into public.players (room_id, user_id, name, color)
    values (v_room.id, v_uid, v_name, kfindy.free_color(v_room.id, p_color));
  end if;
  update public.rooms set updated_at = now() where id = v_room.id;
  return jsonb_build_object('room_id', v_room.id, 'code', v_room.code);
end $$;

-- Change your own name or circle colour (a colour someone else has is refused).
create or replace function public.set_me(p_room uuid, p_name text, p_color text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.players := kfindy.me(p_room);
begin
  if p_color is distinct from v_me.color and kfindy.free_color(p_room, p_color, v_me.id) <> p_color then
    raise exception 'Someone already has that colour.';
  end if;
  update public.players set name = kfindy.clean_name(coalesce(p_name, v_me.name)), color = coalesce(p_color, v_me.color)
  where id = v_me.id;
  update public.rooms set updated_at = now() where id = p_room;
end $$;

-- Host: differences per picture, between games.
create or replace function public.set_spots(p_room uuid, p_spots int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform kfindy.admin(p_room);
  if p_spots not in (3, 5, 7) then raise exception 'Pick 3, 5 or 7 differences.'; end if;
  update public.rooms set spot_count = p_spots, updated_at = now() where id = p_room and status <> 'playing';
  if not found then raise exception 'Change the differences between games.'; end if;
end $$;

-- Host: start a game. The host's app picks the pictures; the server checks their shape.
create or replace function public.start_game(p_room uuid, p_rounds jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_room public.rooms;
  v_r    jsonb;
  v_s    jsonb;
begin
  perform kfindy.admin(p_room);
  select * into v_room from public.rooms where id = p_room for update;
  if jsonb_typeof(p_rounds) is distinct from 'array' or jsonb_array_length(p_rounds) not between 1 and 4
     or octet_length(p_rounds::text) > 60000 then
    raise exception 'A game has 1 to 4 pictures.';
  end if;
  for v_r in select value from jsonb_array_elements(p_rounds) loop
    if jsonb_typeof(v_r -> 'width') <> 'number' or jsonb_typeof(v_r -> 'height') <> 'number'
       or jsonb_typeof(v_r -> 'spots') is distinct from 'array'
       or jsonb_array_length(v_r -> 'spots') <> v_room.spot_count then
      raise exception 'Each picture needs % differences.', v_room.spot_count;
    end if;
    for v_s in select value from jsonb_array_elements(v_r -> 'spots') loop
      if jsonb_typeof(v_s -> 'id') <> 'number' or jsonb_typeof(v_s -> 'box' -> 'x') <> 'number'
         or jsonb_typeof(v_s -> 'box' -> 'y') <> 'number' or jsonb_typeof(v_s -> 'box' -> 'w') <> 'number'
         or jsonb_typeof(v_s -> 'box' -> 'h') <> 'number' then
        raise exception 'A picture''s answers are malformed.';
      end if;
    end loop;
  end loop;
  delete from public.finds where room_id = p_room;
  update public.rooms
  set status = 'playing', rounds = p_rounds, round_index = 0, revealed = false, updated_at = now()
  where id = p_room;
end $$;

-- Anyone in the room: claim a difference at a point of the current picture.
-- The server measures the tap against the real answer boxes; the first claim wins.
create or replace function public.claim_spot(p_room uuid, p_round int, p_x float8, p_y float8, p_tol float8)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me    public.players := kfindy.me(p_room);
  v_room  public.rooms;
  v_pic   jsonb;
  v_tol   float8;
  v_best  int;
  v_bestd float8 := 'Infinity';
  v_s     jsonb;
  v_d     float8;
  v_x0    float8; v_y0 float8; v_x1 float8; v_y1 float8;
begin
  perform 1 from public.players where id = v_me.id for update; -- one claim at a time per player
  select * into v_room from public.rooms where id = p_room;
  if v_room.status <> 'playing' or v_room.revealed or p_round is distinct from v_room.round_index then
    return jsonb_build_object('result', 'closed');
  end if;
  if (select locked_until from public.players where id = v_me.id) > now() then
    return jsonb_build_object('result', 'locked');
  end if;
  v_pic := v_room.rounds -> p_round;
  v_tol := least(greatest(coalesce(p_tol, 0), 0), (v_pic ->> 'width')::float8 * 0.06);
  for v_s in select value from jsonb_array_elements(v_pic -> 'spots') loop
    v_x0 := (v_s -> 'box' ->> 'x')::float8;  v_y0 := (v_s -> 'box' ->> 'y')::float8;
    v_x1 := v_x0 + (v_s -> 'box' ->> 'w')::float8;  v_y1 := v_y0 + (v_s -> 'box' ->> 'h')::float8;
    v_d := sqrt(power(greatest(v_x0 - p_x, 0, p_x - v_x1), 2) + power(greatest(v_y0 - p_y, 0, p_y - v_y1), 2));
    if v_d <= v_tol and v_d < v_bestd then
      v_bestd := v_d;
      v_best := (v_s ->> 'id')::int;
    end if;
  end loop;
  if v_best is null then
    update public.players set locked_until = now() + interval '450 milliseconds' where id = v_me.id;
    return jsonb_build_object('result', 'miss');
  end if;
  insert into public.finds (room_id, round, spot, player_id, color)
  values (p_room, p_round, v_best, v_me.id, v_me.color)
  on conflict do nothing;
  if not found then
    return jsonb_build_object('result', 'taken', 'spot', v_best);
  end if;
  update public.rooms set updated_at = now() where id = p_room;
  return jsonb_build_object('result', 'hit', 'spot', v_best);
end $$;

-- Host: show the answers of the current picture.
create or replace function public.reveal(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform kfindy.admin(p_room);
  update public.rooms set revealed = true, updated_at = now() where id = p_room and status = 'playing';
end $$;

-- Host: next picture, or the results after the last one.
create or replace function public.next_round(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform kfindy.admin(p_room);
  update public.rooms
  set round_index = case when round_index + 1 < jsonb_array_length(rounds) then round_index + 1 else round_index end,
      status      = case when round_index + 1 < jsonb_array_length(rounds) then 'playing' else 'finished' end,
      revealed    = false,
      updated_at  = now()
  where id = p_room and status = 'playing';
end $$;

-- Host: remove another player from the room.
create or replace function public.remove_player(p_room uuid, p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin  public.players := kfindy.admin(p_room);
  v_target public.players;
begin
  select * into v_target from public.players where id = p_player and room_id = p_room;
  if not found then return; end if;
  if v_target.id = v_admin.id then raise exception 'To leave your own room, use Leave.'; end if;
  perform kfindy.drop_player(v_target);
end $$;

-- Leave a room. A leaving host hands over to the next player; the last one out closes it.
create or replace function public.leave_room(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.players;
begin
  select * into v_me from public.players where room_id = p_room and user_id = auth.uid();
  if found then perform kfindy.drop_player(v_me); end if;
end $$;

-- Daily keep-alive (called by the GitHub "Keep Supabase awake" job, which has no sign-in).
-- It does real database work: clears rooms nobody has touched for 2 days.
create or replace function public.keep_alive() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_removed int;
begin
  delete from public.rooms where updated_at < now() - interval '2 days';
  get diagnostics v_removed = row_count;
  return jsonb_build_object('ok', true, 'open_rooms', (select count(*) from public.rooms), 'removed', v_removed, 'at', now());
end $$;

-- ─────────────────────────────────────────────────────────────── who may call what

revoke all on all functions in schema kfindy from public, anon, authenticated;
grant execute on function kfindy.is_member(uuid) to authenticated;

revoke all on function public.room_state(uuid)                              from public, anon;
revoke all on function public.create_room(text, text, int, text)            from public, anon;
revoke all on function public.join_room(text, text, text, text)             from public, anon;
revoke all on function public.set_me(uuid, text, text)                      from public, anon;
revoke all on function public.set_spots(uuid, int)                          from public, anon;
revoke all on function public.start_game(uuid, jsonb)                       from public, anon;
revoke all on function public.claim_spot(uuid, int, float8, float8, float8) from public, anon;
revoke all on function public.reveal(uuid)                                  from public, anon;
revoke all on function public.next_round(uuid)                              from public, anon;
revoke all on function public.remove_player(uuid, uuid)                     from public, anon;
revoke all on function public.leave_room(uuid)                              from public, anon;

grant execute on function public.room_state(uuid)                              to authenticated;
grant execute on function public.create_room(text, text, int, text)            to authenticated;
grant execute on function public.join_room(text, text, text, text)             to authenticated;
grant execute on function public.set_me(uuid, text, text)                      to authenticated;
grant execute on function public.set_spots(uuid, int)                          to authenticated;
grant execute on function public.start_game(uuid, jsonb)                       to authenticated;
grant execute on function public.claim_spot(uuid, int, float8, float8, float8) to authenticated;
grant execute on function public.reveal(uuid)                                  to authenticated;
grant execute on function public.next_round(uuid)                              to authenticated;
grant execute on function public.remove_player(uuid, uuid)                     to authenticated;
grant execute on function public.leave_room(uuid)                              to authenticated;

revoke all on function public.keep_alive() from public;
grant execute on function public.keep_alive() to anon, authenticated;
