"""
Two players, one room, a whole Team game, against the real Supabase project.
Needs the dev server (its debug hook lets the test tap real answers) with .env.local set:

    npm run dev
    python tests/e2e/team.py http://localhost:5173/

A host on a desktop-sized window and a guest on a phone-sized one: create, join by invite
link, start, find spots (each circle in its finder's colour, on both screens), a two-player
race for the same spot, answers revealed by the host, results, removing a player, leaving.
"""
import re
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5173/'
SHOTS = Path(sys.argv[2] if len(sys.argv) > 2 else 'qa-out/team')
SHOTS.mkdir(parents=True, exist_ok=True)
passed = 0


def check(name, ok, detail=''):
    global passed
    if not ok:
        print(f'FAIL {name} {detail}')
        raise SystemExit(1)
    passed += 1
    print(f'PASS {name}')


def wait_until(fn, timeout=8.0, step=0.15):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v:
            return v
        time.sleep(step)
    return fn()


def hunt(pg):
    return pg.evaluate('window.__kfindy && window.__kfindy.hunt')


def tap_spot(pg, spot, mobile):
    """Tap the middle of one answer box on the changed picture."""
    h = hunt(pg)
    panel = pg.locator('.panel').nth(1).bounding_box()
    sc = panel['width'] / h['width']
    b = h['spots'][spot]['box']
    x, y = panel['x'] + (b['x'] + b['w'] / 2) * sc, panel['y'] + (b['y'] + b['h'] / 2) * sc
    pg.touchscreen.tap(x, y) if mobile else pg.mouse.click(x, y)


def dot_colors(pg):
    return pg.eval_on_selector_all('.spot-dots li', "els => els.map(e => e.classList.contains('on') ? getComputedStyle(e).getPropertyValue('--dot').trim() : '')")


with sync_playwright() as p:
    browser = p.chromium.launch()
    errors = []

    def open_player(label, size, mobile, url=URL):
        ctx = browser.new_context(viewport={'width': size[0], 'height': size[1]}, has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(f'{label}: {e}'))
        pg.on('console', lambda m: errors.append(f'{label}: {m.text}') if m.type == 'error' and '404' not in m.text else None)
        pg.goto(url)
        pg.wait_for_timeout(1200)
        return pg

    # ---------------------------------------------------------------- host makes a room
    host = open_player('host', (1280, 800), False)
    host.get_by_role('button', name='Play with friends').click()
    host.fill('input[autocomplete=nickname]', 'Krit')
    host.get_by_role('radio', name='Red').click()
    host.locator('#team-panel').get_by_role('radio', name='3').click()
    host.get_by_role('button', name='New game').click()
    code_el = host.locator('.room-code strong')
    code_el.wait_for(timeout=15000)
    code = re.sub(r'\D', '', code_el.get_attribute('aria-label') or '')
    check('host gets a 5-digit room code', len(code) == 5, code)
    check('host sees the host controls', host.get_by_role('button', name=re.compile('Start')).is_visible())
    host.screenshot(path=str(SHOTS / 'host-1-lobby.png'))

    # ---------------------------------------------------------------- guest joins by invite link
    guest = open_player('guest', (390, 844), True, f'{URL}?room={code}')
    check('invite link opens Join with the code filled in', guest.locator('.code-input').input_value() == code)
    guest.fill('input[autocomplete=nickname]', 'Bea')
    check('a colour can be picked before joining', guest.get_by_role('radio', name='Red').is_enabled())
    guest.get_by_role('radio', name='Red').click()
    guest.get_by_role('button', name='Join room').click()
    guest.locator('.lobby-wait').wait_for(timeout=15000)
    check('guest waits for the host', 'Waiting for Krit' in guest.locator('.lobby-wait').inner_text())
    check('guest has no host controls', guest.get_by_role('button', name=re.compile('Start')).count() == 0)
    check('host sees the guest arrive live', wait_until(lambda: host.locator('.players li').count() == 2))
    check('a colour someone has is greyed out for the guest', guest.get_by_role('radio', name='Red (taken)').is_disabled())
    guest_color = guest.eval_on_selector('.players li:has(em)', "e => getComputedStyle(e).getPropertyValue('--c').trim()")
    check('the guest was given a free colour', guest_color and guest_color != '#ff4d6d', guest_color)
    guest.get_by_role('radio', name='Green').click()
    check('colour changes show up for the host', wait_until(lambda: host.eval_on_selector_all('.players li', "els => els.map(e => getComputedStyle(e).getPropertyValue('--c').trim())").count('#3ddc97') == 1))
    guest.screenshot(path=str(SHOTS / 'guest-1-lobby.png'), full_page=True)

    # ---------------------------------------------------------------- the game starts for both
    host.get_by_role('button', name=re.compile('Start')).click()
    check('host goes to picture 1', wait_until(lambda: hunt(host), 15))
    check('guest goes to picture 1', wait_until(lambda: hunt(guest), 15))
    host.wait_for_timeout(600)
    check('both draw the same differences', hunt(host)['spots'] == hunt(guest)['spots'])
    check('guest cannot show answers', guest.get_by_role('button', name='Show answers').count() == 0)

    tap_spot(guest, 0, True)
    check("guest's find appears on the host's screen in the guest's colour", wait_until(lambda: dot_colors(host)[0] == '#3ddc97'), dot_colors(host))
    # Both reach for the same spot at once: exactly one of them gets it.
    tap_spot(host, 1, False)
    tap_spot(guest, 1, True)
    winner = wait_until(lambda: dot_colors(guest)[1])
    check('a two-player race has one winner, the same on both screens', winner in ('#ff4d6d', '#3ddc97') and wait_until(lambda: dot_colors(host)[1] == winner), (winner, dot_colors(host)))
    host.screenshot(path=str(SHOTS / 'host-2-finds.png'))
    tap_spot(host, 2, False)
    check('clearing the picture celebrates on both screens', wait_until(lambda: guest.locator('.celebrate').count() == 1) and wait_until(lambda: host.locator('.celebrate').count() == 1))
    guest.screenshot(path=str(SHOTS / 'guest-2-cleared.png'))
    check('guest is told the host moves on', wait_until(lambda: 'moves on when ready' in guest.locator('.tool-bar').inner_text()))

    host.get_by_role('button', name='Next picture').click()
    check('the host moves everyone to picture 2', wait_until(lambda: 'Picture 2 of 4' in guest.locator('.play-title').inner_text(), 15))
    wait_until(lambda: hunt(guest) and hunt(guest)['photoId'] != '', 10)
    host.wait_for_timeout(800)
    host.get_by_role('button', name='Show answers').click()
    check('answers revealed by the host appear for the guest', wait_until(lambda: guest.locator('.mark-reveal').count() >= 3, 10))
    guest.screenshot(path=str(SHOTS / 'guest-3-revealed.png'))
    for _ in range(3):
        host.get_by_role('button', name=re.compile('Next picture|See results')).click()
        host.wait_for_timeout(900)
        if host.locator('.results').count():
            break
        host.get_by_role('button', name='Show answers').click()
        host.wait_for_timeout(700)
    check('after the last picture both see the results', wait_until(lambda: guest.locator('.results').count() == 1, 10) and host.locator('.results').count() == 1)
    podium = guest.locator('.podium li').all_inner_texts()
    check('results rank players by finds', len(podium) == 2, podium)
    guest.screenshot(path=str(SHOTS / 'guest-4-results.png'), full_page=True)
    host.screenshot(path=str(SHOTS / 'host-4-results.png'), full_page=True)

    # ---------------------------------------------------------------- removing and leaving
    host.get_by_role('button', name='Remove Bea').click()
    host.get_by_role('button', name='Remove Bea?').click()
    check('a removed guest is sent back to the start with a note', wait_until(lambda: guest.locator('.notice').count() == 1, 10))
    guest.screenshot(path=str(SHOTS / 'guest-5-removed.png'))
    host.get_by_role('button', name='Leave room').click()
    host.get_by_role('button', name='Leave room').click()
    check('leaving returns the host to the start', wait_until(lambda: host.locator('.title-word').count() == 1, 10))

    real = [e for e in errors if 'favicon' not in e]
    check('no errors in either browser', not real, real[:5])
    browser.close()

print(f'\nAll {passed} team checks passed.')
