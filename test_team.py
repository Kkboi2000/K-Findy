"""
Plays through Team mode's database rules as several users, on a throwaway local Postgres.

    pip install "psycopg[binary]"
    python supabase/tests/test_team.py "host=/tmp port=5433 user=postgres dbname=postgres"

It creates a fresh database (kfindy_test), loads a stand-in for Supabase auth, runs
team.sql twice (it must be safe to re-run), then checks every rule.
"""
import json
import sys
import time
import uuid
from pathlib import Path

import psycopg

HERE = Path(__file__).parent
DSN = sys.argv[1] if len(sys.argv) > 1 else 'host=/tmp port=5433 user=postgres dbname=postgres'
PALETTE = ['#ff4d6d', '#ff9f1c', '#ffd23f', '#3ddc97', '#2ec4f1', '#4d7cff', '#9d6bff', '#ff6bd6']
VERSION = 'v1-test'

with psycopg.connect(DSN, autocommit=True) as admin:
    admin.execute('drop database if exists kfindy_test')
    admin.execute('create database kfindy_test')
db = psycopg.connect(DSN.replace('dbname=postgres', 'dbname=kfindy_test'), autocommit=True)
db.execute((HERE / 'stub_supabase.sql').read_text())
for _ in range(2):
    db.execute((HERE.parent / 'team.sql').read_text())

passed = 0


def check(name, ok, detail=''):
    global passed
    if not ok:
        print(f'FAIL {name} {detail}')
        sys.exit(1)
    passed += 1
    print(f'ok   {name}')


class User:
    def __init__(self, label):
        self.label, self.id = label, str(uuid.uuid4())
        db.execute('insert into auth.users (id) values (%s)', (self.id,))

    def run(self, sql, args=(), role='authenticated'):
        """Run one statement as this user, the way PostgREST would."""
        with db.transaction():
            with db.cursor() as cur:
                cur.execute(f'set local role {role}')
                cur.execute("select set_config('request.jwt.claim.sub', %s, true)", (self.id if role == 'authenticated' else '',))
                cur.execute(sql, args)
                return cur.fetchall() if cur.description else None

    def call(self, fn, *args):
        marks = ', '.join(['%s'] * len(args))
        rows = self.run(f'select public.{fn}({marks})', args)
        return rows[0][0] if rows else None

    def fails(self, fn, *args):
        try:
            self.call(fn, *args)
        except psycopg.Error as e:
            return str(e).split('\n')[0]
        return None


def rounds(count, pictures=2):
    """A game as the host's app would send it: pictures with answer boxes."""
    out = []
    for p in range(pictures):
        spots = [{'id': i, 'kind': 'remove', 'box': {'x': 100 + i * 150, 'y': 100, 'w': 60, 'h': 60}} for i in range(count)]
        out.append({'photoId': f'photo-{p}', 'seed': 42 + p, 'width': 1672, 'height': 941, 'spots': spots})
    return json.dumps(out)


host, bea, cam, dan, eve = User('host'), User('bea'), User('cam'), User('dan'), User('eve')

# ---------------------------------------------------------------- creating and joining
made = host.call('create_room', 'Krit', PALETTE[0], 5, VERSION)
room, code = made['room_id'], made['code']
check('create_room gives a 5-digit code', len(code) == 5 and code.isdigit(), code)
state = host.call('room_state', room)
check('host is admin and in the room', state['players'][0]['is_admin'] and state['players'][0]['me'])

bea.call('join_room', code, 'Bea', PALETTE[0], VERSION)
cols = {p['name']: p['color'] for p in host.call('room_state', room)['players']}
check('a taken colour is swapped for a free one', cols['Bea'] != cols['Krit'] and cols['Bea'] in PALETTE, cols)
bea.call('join_room', code, '  Bea   B  ', PALETTE[3], VERSION)
again = [p for p in host.call('room_state', room)['players'] if p['name'].startswith('Bea')]
check('joining again brings you back, not a second seat', len(again) == 1 and again[0]['name'] == 'Bea B', again)
check('wrong code is refused', 'No room with that code' in (cam.fails('join_room', '00000', 'Cam', PALETTE[2], VERSION) or ''))
check('different app version is refused', 'different versions' in (cam.fails('join_room', code, 'Cam', PALETTE[2], 'old') or ''))
check('blank name is refused', 'Type your name' in (cam.fails('join_room', code, '   ', PALETTE[2], VERSION) or ''))
cam.call('join_room', code, 'Cam', PALETTE[2], VERSION)

# ---------------------------------------------------------------- who can see what
check('outsiders get no room state', eve.call('room_state', room) is None)
check('outsiders cannot read rooms', eve.run('select count(*) from public.rooms')[0][0] == 0)
check('outsiders cannot read players', eve.run('select count(*) from public.players')[0][0] == 0)
check('members can read their room', bea.run('select count(*) from public.players')[0][0] == 3)
for sql in ["update public.rooms set status = 'finished'", "insert into public.finds (room_id, round, spot, color) values (gen_random_uuid(), 0, 0, '#fff')",
            'delete from public.players', "update public.players set is_admin = true"]:
    try:
        bea.run(sql)
        check(f'direct write refused: {sql[:30]}', False)
    except psycopg.errors.InsufficientPrivilege:
        check(f'direct write refused: {sql[:30]}', True)
try:
    host.run('select public.create_room(%s, %s, %s, %s)', ('X', PALETTE[0], 5, VERSION), role='anon')
    check('signed-out visitors cannot make rooms', False)
except psycopg.errors.InsufficientPrivilege:
    check('signed-out visitors cannot make rooms', True)
try:
    host.run('select kfindy.drop_player(null)')
    check('private helpers are not callable', False)
except psycopg.errors.InsufficientPrivilege:
    check('private helpers are not callable', True)

# ---------------------------------------------------------------- host-only controls
check('guests cannot start', "host can do that" in (bea.fails('start_game', room, rounds(5)) or ''))
check('guests cannot change differences', "host can do that" in (bea.fails('set_spots', room, 3) or ''))
check('guests cannot remove players', "host can do that" in (bea.fails('remove_player', room, state['players'][0]['id']) or ''))
host.call('set_spots', room, 3)
check('host changes differences in the lobby', host.call('room_state', room)['room']['spot_count'] == 3)
check('wrong number of answers is refused', 'needs 3 differences' in (host.fails('start_game', room, rounds(5)) or ''))
check('more than 4 pictures is refused', '1 to 4 pictures' in (host.fails('start_game', room, rounds(3, 5)) or ''))
host.call('start_game', room, rounds(3))
st = host.call('room_state', room)['room']
check('start_game starts picture 1', st['status'] == 'playing' and st['round_index'] == 0 and not st['revealed'])
check('differences are locked during a game', 'between games' in (host.fails('set_spots', room, 5) or ''))

# ---------------------------------------------------------------- claiming spots
r = bea.call('claim_spot', room, 0, 130, 130, 10)
check('a tap on a difference is a hit', r == {'result': 'hit', 'spot': 0}, r)
r = cam.call('claim_spot', room, 0, 131, 131, 10)
check('a spot someone found is taken', r == {'result': 'taken', 'spot': 0}, r)
r = bea.call('claim_spot', room, 0, 1600, 900, 10)
check('a tap on nothing is a miss', r['result'] == 'miss', r)
r = bea.call('claim_spot', room, 0, 280, 130, 10)
check('right after a miss, claims pause briefly', r['result'] == 'locked', r)
time.sleep(0.5)
r = bea.call('claim_spot', room, 0, 280, 130, 10)
check('after the pause, claims work again', r == {'result': 'hit', 'spot': 1}, r)
r = cam.call('claim_spot', room, 0, 1600, 900, 1e9)
check('a huge tolerance is capped by the server', r['result'] == 'miss', r)
r = cam.call('claim_spot', room, 1, 130, 130, 10)
check('claims for another picture are closed', r['result'] == 'closed', r)
finds = host.call('room_state', room)['finds']
check('finds keep the finder and their colour', len(finds) == 2 and all(f['color'] == cols['Bea'] for f in finds), finds)

check('guests cannot reveal', "host can do that" in (cam.fails('reveal', room) or ''))
host.call('reveal', room)
check('host reveals answers', host.call('room_state', room)['room']['revealed'])
check('after the reveal, claims are closed', cam.call('claim_spot', room, 0, 430, 130, 10)['result'] == 'closed')
check('guests cannot move on', "host can do that" in (cam.fails('next_round', room) or ''))
host.call('next_round', room)
st = host.call('room_state', room)['room']
check('next picture resets the reveal', st['round_index'] == 1 and not st['revealed'] and st['status'] == 'playing')
time.sleep(0.5)  # Cam's deliberate miss above started a short pause
r = cam.call('claim_spot', room, 1, 430, 130, 10)
check('claims work on the next picture', r == {'result': 'hit', 'spot': 2}, r)
host.call('next_round', room)
check('after the last picture the game is finished', host.call('room_state', room)['room']['status'] == 'finished')
host.call('set_spots', room, 7)
check('differences can change between games', host.call('room_state', room)['room']['spot_count'] == 7)
host.call('start_game', room, rounds(7, 4))
check('a new game clears old finds', host.call('room_state', room)['finds'] == [])

# ---------------------------------------------------------------- colours and names
check('a colour someone has is refused', 'already has that colour' in (cam.fails('set_me', room, 'Cam', cols['Krit']) or ''))
cam.call('set_me', room, 'Cammy', PALETTE[7])
me = [p for p in cam.call('room_state', room)['players'] if p['me']][0]
check('players change their own name and colour', me['name'] == 'Cammy' and me['color'] == PALETTE[7], me)

# ---------------------------------------------------------------- removing and leaving
bea_id = [p for p in host.call('room_state', room)['players'] if p['name'] == 'Bea B'][0]['id']
host.call('remove_player', room, bea_id)
check('a removed player loses the room', bea.call('room_state', room) is None)
check('a removed player cannot claim', 'not in this room' in (bea.fails('claim_spot', room, 0, 130, 130, 10) or ''))
dan.call('join_room', code, 'Dan', PALETTE[4], VERSION)
host.call('leave_room', room)
st = cam.call('room_state', room)
check('when the host leaves, the next player becomes host', [p['name'] for p in st['players'] if p['is_admin']] == ['Cammy'], st['players'])
cam.call('leave_room', room)
dan.call('leave_room', room)
check('the last one out closes the room', db.execute('select count(*) from public.rooms where id = %s', (room,)).fetchone()[0] == 0)

# ---------------------------------------------------------------- one hosted room per person
first = host.call('create_room', 'Krit', PALETTE[0], 5, VERSION)
bea.call('join_room', first['code'], 'Bea', PALETTE[1], VERSION)
second = host.call('create_room', 'Krit', PALETTE[0], 5, VERSION)
st = bea.call('room_state', first['room_id'])
check('hosting a new room hands the old one over', st is not None and st['players'][0]['is_admin'] and st['players'][0]['me'])
solo = cam.call('create_room', 'Cam', PALETTE[0], 3, VERSION)
cam.call('create_room', 'Cam', PALETTE[0], 3, VERSION)
check('an empty old room is closed', db.execute('select count(*) from public.rooms where id = %s', (solo['room_id'],)).fetchone()[0] == 0)

# ---------------------------------------------------------------- full rooms
crowd = [User(f'p{i}') for i in range(7)]
for i, u in enumerate(crowd):
    u.call('join_room', second['code'], f'P{i}', PALETTE[0], VERSION)
cols = [p['color'] for p in host.call('room_state', second['room_id'])['players']]
check('8 players get 8 different colours', sorted(cols) == sorted(PALETTE), cols)
check('a 9th player is refused', 'full' in (eve.fails('join_room', second['code'], 'Eve', PALETTE[0], VERSION) or ''))

# ---------------------------------------------------------------- keep-alive
db.execute("update public.rooms set updated_at = now() - interval '3 days' where id = %s", (second['room_id'],))
r = User('robot').run('select public.keep_alive()', role='anon')[0][0]
check('keep_alive runs without signing in and clears stale rooms', r['ok'] and r['removed'] == 1, r)
pub = {t for (t,) in db.execute("select tablename from pg_publication_tables where pubname = 'supabase_realtime'")}
check('live updates watch rooms, players and finds', pub == {'rooms', 'players', 'finds'}, pub)

print(f'\nAll {passed} checks passed.')
