# Habit Tracker for Two

A calm, private, mobile-first daily habit tracker built for two separate profiles, designed with a **Warm Paper & Ink** aesthetic (`Fraunces` + `DM Sans`, Sage Pine & Terracotta Clay accents).

Works **offline and locally** out of the box, or syncs **in real time across laptops and phones** with an optional free **Firebase Firestore (Spark Plan)** setup — no 7-day inactivity pause, no third-party tracking, and full JSON backup ownership.

---

## Features

- **Two separate, non-competitive profiles** with editable display names (`Me` and `Her` by default), editable habit labels/goals in **Settings → Edit Habits** (history & streaks stay intact), and a one-tap switcher.
- **Minimal daily check-in (`Today`)** opening on your local calendar date (safe around midnight in non-UTC timezones like IST `+05:30`):
  - **Profile 1 (`Me`):** 4 checkbox-only habits — *Duolingo*, *LeetCode*, *Reading* (≥ 1 page before bed), *Journaling*.
  - **Profile 2 (`Her`):** *Exercise* (checkbox only; ≥ 30 minutes), *Eating healthy*, *Entrance-exam MCQs*, and *Research and statistics study* (checkbox **+** one optional free-text topic input).
- **Smart topic safeguards:**
  - Topic input starts empty with zero predefined, suggested, or hardcoded topics.
  - Entering a topic auto-checks completion while keeping both controls visible.
  - Checking without a topic saves cleanly with no placeholder topic.
  - Unchecking when a topic exists prompts an inline confirmation and offers one-tap **Undo**.
- **Dedicated `Topics Studied` page:**
  - Lists every entered Research & statistics topic newest-first with its study date.
  - Preserves duplicate topics across different dates as separate dated records.
  - Supports inline editing, deleting (keep completion checked **or** uncheck the day), **Undo** toast, and jumping straight to that date's check-in.
  - Quiet empty state with zero topic suggestions.
- **Rich, non-competitive `History` view (per profile):**
  - **Monthly KPI strip:** `Live streak` (`🔥`, gentle 1-day *"never miss twice"* grace rule), `Month %` (`X/Y ticks`), `Days active`, and `Perfect days` (`all 4 done`).
  - **Monthly calendar grid** with 4 calm dots per day — tap any day to view or edit it.
  - **20-week activity heatmap** (*"Last 20 weeks, inked daily"*) with 5-step color intensity ramps — tap any square to jump to that date.
  - **Habit rhythm matrix (`7d | 28d`)** with slim daily tick bars, per-habit `🔥` streak badges, best runs, total days, and cumulative soft milestones (`7`, `14`, `30`, `60`, `100`, `200`, `365`).
  - **`Logged days`** list for the active month.
- **Data safety & optional cross-device sync:**
  - Automatic saving to `localStorage` with corrupted-data raw recovery export.
  - Validated **JSON Backup Export & Import** (preview + **Merge** or **Replace**).
  - Optional **Firebase Auth + Firestore** real-time sync with persistent offline cache and strict owner-only security rules (`firestore.rules`).
  - Web App Manifest & SVG icon (`public/manifest.webmanifest`, `public/icon.svg`) for **Add to Home Screen**.

---

## Tech Stack

- **UI:** React 19, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide icons
- **Routing:** React Router 7 (`HashRouter` — zero 404s on GitHub Pages subpaths)
- **Build:** Vite 8
- **Cloud Sync (optional):** Firebase JS SDK (`auth` + `firestore` with multi-tab persistent local cache)
- **Testing:** Vitest 5, React Testing Library, `@testing-library/jest-dom`, jsdom
- **Hosting:** GitHub Pages via GitHub Actions (`.github/workflows/deploy.yml`)

---

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:5173/`. Without a `.env.local` file, the app runs seamlessly in **local-only mode**.

### Verification Commands

```bash
npm run typecheck   # Strict TypeScript check across app & node configs
npm run test:run    # Run all unit and component tests (55 tests)
npm run build       # Production build into ./dist (base: /habit-tracker-for-two/)
npm run preview     # Preview production build locally
```

---

## Project Structure

```text
src/
  config/habits.ts              # Single source of truth: defaults, 4+4 habits, 30-min goal
  types/storage.ts              # TrackerDataV1 and validation types
  lib/
    dates.ts                    # Local YYYY-MM-DD helpers (no UTC drift)
    storage.ts                  # localStorage adapter, validation, export/import, merge
    topics.ts                   # Pure selector for newest-first Topics Studied list
    consistency.ts              # Streaks (1-day grace), 20-week heatmap, monthly KPIs
    firebase.ts                 # Lazy Firebase Auth + Firestore initialization
    cloudSync.ts                # Granular per-date Firestore sync & batch helpers
  hooks/
    useAuth.ts                  # Shared household sign-in / session persistence
    useTracker.ts               # State, debounced autosave, undo toast, cloud sync
  components/
    AuthGate.tsx                # Calm sign-in screen (shown only when Firebase configured)
    SyncBadge.tsx               # Header status pill (Synced / Syncing / Offline / Issue)
    ProfileSwitcher.tsx         # Fast 2-segment toggle
    DateStepper.tsx             # Prev/next day, date picker, Jump back to Today
    HabitCard.tsx               # Accessible checkbox row (+ topic input when configured)
    ProfileSummaryStrip.tsx     # Monthly KPI cards with 🔥 live streak & perfect days
    ActivityHeatmap.tsx         # 20-week Mon–Sun dot-sticking grid
    ConsistencySection.tsx      # 7d / 28d habit matrix with tick bars & 🔥 streaks
    Toast.tsx                   # Floating notification with Undo support
  pages/
    TodayPage.tsx
    HistoryPage.tsx
    TopicsPage.tsx
    SettingsPage.tsx
firestore.rules                 # Owner-only Firestore Security Rules
.env.example                    # Safe placeholder env template
.github/workflows/deploy.yml    # Automated test + build + GitHub Pages deploy
```

> **Note:** Never hardcode personal entries, study topics, exports, or credentials into the repository. `.gitignore` excludes `.env*`, `*.backup.json`, and `habit-tracker-*.json`.

---

## Optional: Enable Real-Time Cross-Device Sync (Firebase Free Tier)

Use this to keep your **laptop, phones, and partner's device** in lockstep all year long without pauses.

1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a project on the **Spark (free)** plan (no credit card required).
2. Enable **Authentication → Sign-in method → Email/Password**.
3. Go to **Authentication → Users → Add user** and create **one shared email + strong password** for all your devices (keeps public sign-up closed).
4. Create **Firestore Database** in **Production mode** (pick the region nearest you, e.g., `asia-south1`).
5. In **Firestore Database → Rules**, paste the contents of [`firestore.rules`](./firestore.rules) and click **Publish**.
6. In **Project Settings → Your apps → Web (`</>`)**, register a web app and copy `apiKey`, `authDomain`, `projectId`, and `appId`.
7. **For local dev:** copy `.env.example` to `.env.local` and fill in those 4 values (`VITE_FIREBASE_*`).
8. **For GitHub Pages:** go to your GitHub repo → **Settings → Secrets and variables → Actions → New repository secret**, and add:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_APP_ID`
9. Push to `main` (or re-run the deploy workflow), open the app on each device, and **sign in once**.
   - If you already saved local entries on one browser before turning sync on, go to **Settings → Cloud Sync → Upload local entries to cloud**.
   - Keep downloading an occasional **JSON backup** from **Settings** as an independent offline copy.

---

## Deploying to GitHub Pages

1. Create a GitHub repository named **`habit-tracker-for-two`**.
2. Push this project to the `main` branch.
3. In GitHub: **Settings → Pages → Build and deployment → Source → GitHub Actions**.
4. (Optional) Add the 4 `VITE_FIREBASE_*` repository secrets described above for cloud sync.
5. Push any change (or trigger **Actions → Deploy to GitHub Pages → Run workflow**). Your app will be live at:
   `https://<YOUR-USERNAME>.github.io/habit-tracker-for-two/`

---

## Completed Milestones (Ready for GitHub Issues)

- **Milestone 1:** Project scaffold, React 19 + Vite 8 + Tailwind v4 config, design tokens, `habits.ts`, `dates.ts`, `storage.ts`, `topics.ts`, CI workflow
- **Milestone 2:** Daily check-in (`Today`), profile switcher, date stepper, autosave, and uncheck-with-topic safeguard + undo
- **Milestone 3:** Per-profile monthly `History` calendar grid and tap-to-edit past days
- **Milestone 4:** `Topics Studied` view with newest-first user-entered list, preserved duplicates, inline edit, delete options, and empty state
- **Milestone 5:** `Settings`, editable profile names, validated JSON backup export/import (Merge & Replace), guarded reset, manifest & SVG icon
- **Milestone 6:** Calm consistency analytics (`Live streak 🔥`, monthly KPIs, 20-week heatmap, `7d | 28d` matrix with tick bars & soft milestones)
- **Milestone 6C:** Optional Firebase Auth + Firestore real-time cross-device sync with owner-only rules and offline cache
- **Milestone 7:** Documentation, security audit, and GitHub Pages deployment setup
