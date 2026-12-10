# Putting K-Findy online

Two parts. **Part 1** puts the game on the internet today, and solo play works straight away. **Part 2** prepares the free database that Team mode will use; the team rooms themselves are the next build.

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

## Part 2: the Team mode database (Supabase)

**You need:** a free Supabase account (supabase.com). Sign in with your GitHub account to keep it simple.

1. **Create a project.** Click **New project**. Name: `k-findy`. Region: **Northeast Asia (Tokyo)** if it's listed, otherwise the Asia-Pacific option; closest to your players is fastest. Set a database password and keep it in your password manager; the game never needs it. Plan: **Free**.
2. **Copy two values.** In the project, click **Connect** (or go to **Settings → API Keys**) and copy:
   - the **Project URL**, which looks like `https://abcdefgh.supabase.co`
   - the **Publishable key**, which starts with `sb_publishable_`

   Never copy the **secret key** (`sb_secret_…`) into the game, GitHub, or a chat. K-Findy never needs it.
3. **Give them to the website build.** On github.com: repository → **Settings → Secrets and variables → Actions → Variables** tab → **New repository variable**. Add two:

   | Name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | your Project URL |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | your publishable key |

4. **Send Claude the same two values.** The publishable key is designed to be public: it only lets visitors do what the database rules allow.

**What happens next (Claude's side):** build the team rooms, plus one database file for you to paste into Supabase → **SQL Editor** → **Run**. That file creates the room tables and the rules that keep admin powers on the server, so nobody can grant themselves admin from their browser. It also adds a once-a-day keep-alive job.

---

## Keeping the free database awake

- Supabase **pauses free projects that get too little database activity over 7 days**. It emails you about a week before pausing. A paused project keeps its data and can be restored from the dashboard with **Resume project** for up to a year.
- The keep-alive job reads one row from the database once a day, and real games count as activity too. Neither is a guarantee: Supabase decides what counts as enough activity.
- GitHub **switches off scheduled jobs in public repositories after 60 days with no activity in the repository**, and emails you when it does. If that happens, open **Actions → Keep Supabase awake → Enable workflow**.
