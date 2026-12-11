# Putting K-Findy online

**Part 1** puts the game on the internet; solo play works straight away. **Part 2** switches on Team mode (rooms with friends) using a free Supabase project.

Everything here is free. Use a personal GitHub account, not a work organisation.

---

## Part 1: the game on the internet (GitHub Pages)

**You need:** a free GitHub account (github.com) and the GitHub Desktop app (desktop.github.com).

1. **Unzip** `k-findy.zip` somewhere you keep projects, e.g. `Documents/k-findy`.
2. **Make it a repository.** Open GitHub Desktop and sign in. Choose **File → Add local repository**, pick the `k-findy` folder, and when it says the folder isn't a repository yet, click **create a repository** → **Create repository**.
3. **Publish it.** Click **Publish repository**. Keep the name `k-findy`, **untick "Keep this code private"** (GitHub's free plan only hosts sites from public repositories), and set **Organization** to **None** so it goes to your personal account rather than a work organisation.
4. **Turn on Pages.** On github.com open the repository → **Settings → Pages**. Under *Build and deployment*, set **Source** to **GitHub Actions**.
5. **Run the first deploy.** Open the **Actions** tab → **Deploy to GitHub Pages** → **Run workflow**. (If a first run already failed because Pages wasn't on yet, open it and click **Re-run all jobs**.) It takes about two minutes and runs the tests before publishing.
6. **Play** at `https://YOUR-GITHUB-NAME.github.io/k-findy/`.
7. **Install on phones.** Android (Chrome): tap **Install K-Findy** on the title screen, or the browser menu's *Install app*. iPhone (Safari): **Share → Add to Home Screen**.

**Updating later:** replace the files in the folder with a new version, then in GitHub Desktop write a short summary, click **Commit to main**, then **Push origin**. The site republishes by itself.

> Comfortable with a terminal instead? `git init -b main && git add . && git commit -m "K-Findy" && git remote add origin https://github.com/YOUR-GITHUB-NAME/k-findy.git && git push -u origin main`, then steps 4–6.

---

## Part 2: Team mode (Supabase)

**You need:** a free Supabase account (supabase.com). Signing in with GitHub keeps it simple.

1. **Create a project.** **New project**, name `k-findy`, the region closest to your players (Tokyo if listed), a database password kept in your password manager (the game never needs it), **Free** plan.
2. **Copy two values.** Click **Connect** (or **Settings → API Keys** and **Data API**):
   - the **Project URL**, like `https://abcdefgh.supabase.co`
   - the **Publishable key**, which starts with `sb_publishable_`

   Never copy the **secret key** (`sb_secret_…`) into the game, GitHub, or a chat. K-Findy never needs it.
3. **Turn on anonymous sign-ins.** **Authentication → Sign In / Providers → Allow anonymous sign-ins → Save.** Each player then gets a private, automatic ID (no email, no account) so the database can tell the host from the guests.
4. **Create the rooms database.** Open `supabase/team.sql` from this project, copy all of it, then in Supabase: **SQL Editor → New query → paste → Run**. You should see *Success. No rows returned*. It is safe to run again after an update.
5. **Give the two values to the website build.** On github.com: repository → **Settings → Secrets and variables → Actions → Variables** tab → **New repository variable**:

   | Name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | your Project URL |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | your publishable key |

6. **Rebuild the site.** **Actions → Deploy to GitHub Pages → Run workflow** (or push any change). The build bakes the two values in.
7. **Try it with two devices.** On one: **Play with friends → New game**. Share the room code (or the **Invite** button's link). On the other: **Join game**, type the code.

### How a team game works

- The **host** (whoever made the room) chooses 3, 5 or 7 differences, starts the game, shows the answers, moves to the next picture, and can remove players. These rules are checked by the database, not just hidden in the app.
- Everyone hunts the same 4 pictures at once. A found difference is circled in its finder's colour on every screen; if two people tap the same one, the first claim wins.
- Up to 8 players, one colour each. If the host leaves, the next player becomes host; the last one out closes the room.
- If a phone sleeps or the page reloads, **Play with friends → Back to room** returns you to it.

### Why the publishable key is safe in a public site

It only lets visitors do what the database rules allow: read the room they're in, and call the game's own functions, which check who is asking. Tables can't be written directly. The secret key, which could bypass the rules, is never used anywhere.

---

## Keeping the free database awake

- Supabase **pauses free projects that get too little database activity over 7 days**. It emails you about a week before pausing. A paused project keeps its data and can be restored from the dashboard with **Resume project** for up to a year.
- The **Keep Supabase awake** job (in the Actions tab) runs once a day. It does a small, real piece of database work: it clears rooms nobody has touched for 2 days. Real games count as activity too. Neither is a guarantee, because Supabase decides what counts as enough activity.
- To check it works: **Actions → Keep Supabase awake → Run workflow**. The log should end with something like `{"ok": true, "open_rooms": 0, "removed": 0, …}`.
- GitHub **switches off scheduled jobs in public repositories after 60 days with no commits**, and emails you when it does. If that happens, open **Actions → Keep Supabase awake → Enable workflow**.
- The only way to rule out pausing entirely is Supabase's paid plan.

## Optional: stronger protection against sign-up spam

Supabase recommends adding a CAPTCHA (Cloudflare Turnstile or hCaptcha) to anonymous sign-ins on busy public sites. K-Findy doesn't use one yet. For a game shared with friends, Supabase's built-in limit of 30 new anonymous players per hour per network is usually enough.

## Running it on your computer

Copy `.env.example` to `.env.local` and fill in the two values, then `npm install` and `npm run dev`. The database rules have their own tests: `python supabase/tests/test_team.py` (needs a local Postgres), and `python tests/e2e/team.py http://localhost:5173/` plays a two-player game against your project.
