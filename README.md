# K-Findy

A Photo Hunt game: two pictures, a few sneaky changes, find them all. Play alone now; Team mode with friends arrives with the Supabase connection.

It runs entirely in the browser, installs on phones like an app, and is hosted free on GitHub Pages.

## How a game works

- Pick **3, 5 or 7** differences per picture. That is the only setting.
- Each game is **4 photos drawn at random** from the library of 24, favouring ones you have not seen lately.
- Every difference is one of three kinds, so it is clear once you spot it:
  - **Missing**: an object is gone, and the background is painted back in where it stood.
  - **Colour**: an object is a clearly different colour.
  - **Size**: an object is about 1.6× bigger, or clearly smaller when there is no room to grow.
- People are never changed. Every difference was checked by eye before it shipped.

Team mode will add one more choice per player: the colour of their circle.

## Put it online

Step-by-step instructions are in **[SETUP.md](SETUP.md)**: GitHub Pages for the game (solo works straight away), then the free Supabase project for Team mode.

Every push to `main` republishes automatically. The deploy runs the tests first and refuses to publish if any fail.

## Install on a phone

- **Android (Chrome):** open the game and tap **Install K-Findy** on the title screen, or use the browser menu's "Install app".
- **iPhone (Safari):** tap Share, then **Add to Home Screen**.

Photos are saved for offline play the first time you play them.

## Add or replace photos

The differences are prepared once by `tools/photo-hunt` (see its README): it finds objects with an AI segmentation model, skips people, and makes the missing / colour / size versions, painting in backgrounds with an inpainting model. You check the proof sheets, list anything that looks wrong in `rejects.json`, and pack. The game ships only the results (`public/photos/` and `src/content/photos.json`), so it needs no AI, server or API key to play.

## Run it on your computer

Needs Node.js 22.

```
npm install
npm run dev        # play at http://localhost:5173
npm test           # every photo, the difference planner, the game rules
npm run build      # production build into dist/
```

`python tests/e2e/smoke.py http://localhost:4173/ --pwa` (after `npm run build && npm run preview`) drives the real game in a browser on desktop and phone sizes. It needs `pip install playwright && playwright install chromium`.

## Project map

```
src/engine/       Picks the differences for a round and draws the two pictures.
src/content/      The photo library (photos.json lists every ready-made difference).
src/game/         Game rules: judging taps, round state, picking 4 photos.
src/ui/           Screens: title with solo and team setup, play board, results.
public/photos/    Each photo, plus its sheet of edited patches.
tools/photo-hunt/ The one-time pipeline that prepares the differences.
tests/            Unit tests and the browser smoke test.
```

## Roadmap

| Phase | What | Status |
|---|---|---|
| 1 | Foundation: design, auto-deploy, installable app | Done |
| 2 | Solo game: zoom, pencil, answers, progression | Done |
| 3 | Photo library: 24 photos, missing / colour / size differences, 4 random photos a game | Done |
| 4 | Team mode on Supabase: 5-digit rooms, spots and circle colour, live circles, admin controls, daily keep-alive ping | Next |

Team mode will read two settings from `.env.example`. The publishable Supabase key is safe to expose because database rules protect the data; the service-role key must never be added to this repository.

## Credits

Photos: Krit. Logo and code: Krit’s vibe code. Third-party licences are in `THIRD_PARTY_NOTICES.md`.
