# Tally

Live at https://tally-rupee.vercel.app (new profiles need an invite code).

A private money app, built as a Home Screen web app for iPhone. Many people can use one installation; each sees only their own data.

## Run it

| Command | What it does |
| --- | --- |
| `npm run dev` | On this Mac: http://localhost:3000 (use `localhost`, not an IP, or Face ID won't work) |
| `npm run demo:live` | For a phone on the same Wi-Fi: `http://<mac-ip>:3100`. Has a sample profile (passcode 258036). No Face ID, because that needs https |
| `npm run demo:phone` | The same as a faster finished build, without live changes |
| `npm run check` | Types, lint and unit tests. A deploy stops if these fail |
| `npm run e2e` | Drives the built app in Chrome: sign-in, statements, bills, notifications, updates and more. Run `npm run build` first |

Without `DATABASE_URL`, data lives in `.data/` (embedded Postgres, ignored by git).

## Host it

| Variable | Needed | Value |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Any Postgres. Tables are created on first start |
| `TALLY_SECRET` | Yes | `openssl rand -hex 32`. **Never change or lose it:** every passcode, recovery code and all stored money data depend on it. Without it the data can't be decrypted |
| `APP_URL` | Not on Vercel | The exact public address, such as `https://tally.example.com` |
| `INVITE_CODE` | No | If set, new people need this code to create a profile |
| `FEEDBACK_KEY` | No | At least 16 characters. Opens the private feedback list at `/feedback?key=…`. Without it the page doesn't exist |

### On Vercel

1. Import this repository as a new project. Add `TALLY_SECRET` (and `INVITE_CODE` if you want one) before the first deploy.
2. In the project's Storage tab, create a Neon Postgres database and connect it. That sets `DATABASE_URL`.
3. Redeploy, then open the production address, not a preview one.

Face ID sign-ins belong to one web address. Changing the address means everyone must set Face ID up again, using their recovery code.

## How sign-in works

- **Passcode:** six digits, and only works on a device that is already signed in. Six wrong tries sign that device out.
- **Face ID:** a passkey. Unlocks the app and signs in on a new device.
- **Recovery code:** 20 characters, shown once. Sets a new passcode and signs out every other device.
- Locking is enforced by the server, so a locked app sends no money data to the browser.

Money is stored as whole paise. Dates are India dates. `/?add` opens straight into quick add.

## Statement upload

`src/lib/statement.ts` reads HDFC, ICICI and SBI savings and current account PDFs. The PDF is opened in the browser, so the file and its password never reach the server; only dates, amounts, balances, names and categories do.

- A line counts only if its amount equals the step between two running balances. One mismatch refuses the whole file.
- Each line is remembered by date, amount and balance, so overlapping uploads add nothing twice.
- After an import, the account equals the bank's closing balance on the last day. Any later difference becomes one "Not on statement" entry, which the next statement replaces.
- The layouts were built from made-up samples. When a real one is refused, add its shape to `tests/statement.test.ts` first, with invented names and numbers.

## Transfers and categories

- The same amount leaving one account and reaching another within three days is suggested as a transfer, never joined without asking.
- Entries refer to categories by name, and the database renames them together. Deleting a category moves its entries to Other.

## Bills

`src/lib/bills.ts` finds payments that repeat weekly, monthly, quarterly or yearly, and suggests them. A bill is ticked off when a payment with its name appears, or by hand. Bills still to come this month are set aside from the daily amount shown under the budget.

## Notifications

Web push, with no outside service. On iPhone it works only when Tally is opened from the Home Screen.

- `vercel.json` runs two private functions in India time, around 9 am and 9 pm. `src/lib/notices.ts` decides what is worth sending.
- Each cause is sent once. Amounts are left out unless the person turns them on.
- A device is tied to its sign-in, so signing out stops its notifications.
- The signing key is derived from `TALLY_SECRET`.

---

# Project handbook

This half of the README is the working context for anyone picking the project up again, person or AI assistant. Read it before changing anything. `CHANGELOG.md` has the user-facing history and `AGENTS.md` has framework notes.

## Where things stand

- **Current version:** 1.6.0, deployed at https://tally-rupee.vercel.app. Pushing to `main` deploys automatically on Vercel (region `sin1`). The deploy runs `npm run check` first.
- **Release steps:** bump `version` in `package.json` (Settings shows it), add a `CHANGELOG.md` entry in plain words, commit, tag `vX.Y.Z`, push with `--tags`. If the user says "update this release only", amend the current version's notes and move the tag instead of bumping.
- **Commits:** plain messages like `Tally 1.3.1: …`, with no co-author or "generated with" trailers.

### Versions so far

| Version | What it brought |
| --- | --- |
| 1.0.0 | Profiles with passcode, Face ID and recovery code; accounts; quick add; budget; HDFC, ICICI and SBI statement upload; transfers; categories; bills; web push |
| 1.0.1 / 1.1.0 | Fixes, plus a clearer way of counting what was "spent" (see `calc.ts`) |
| 1.2.0 | Motion and interaction pass: tabs slide, dial, day folds, swipe to delete, the Today card with streak, "Spent nothing" (no-spend days) and one-tap usual spends |
| 1.2.1 | Working haptics on iOS, more colour in both themes, the translucent aurora glow on every page, a resized passcode ring, and a soft fade instead of the scrolled title bar |
| 1.3.0 | Personal profile: avatar, occupation, date of birth, a birthday card and birthday reminders, and an "About you" setup step |
| 1.3.1 | **Toned down to formal and minimal:** no emoji anywhere, initials avatars, a small "Good evening, Name" greeting, plain wording |
| 1.6.0 | Encryption of stored money data (`src/lib/seal.ts`, `src/lib/vault.ts`), with automatic conversion of old rows |
| 1.5.0 | Time-aware Today card ("Spent nothing" only from 6 pm; yesterday shown until 5 am), Bills as its own tab, bill reminders 3 days before, Insights with written patterns and two new charts |
| 1.4.0 | Beta: install instructions at the end of setup (iPhone and Android, with Chrome's one-tap install), "Add to Home Screen" in Settings, in-app feedback and a private owner page for reading it, larger icons for Android |

## What the app does

Tabs: **Today**, **Ledger**, **Bills**, **Insights**, **Accounts**, plus the round **+** button for quick add. Settings opens from the avatar.

- **Today:** a "Good morning/afternoon/evening, Name" line above the month, and a dial of the month's spending (drag it to look back over past days). Below it:
  - a birthday card for the 14 days before a birthday
  - the Today card, with today's total, a streak flame and up to three one-tap "usual" spends. It changes with the hour in India:
    - 0–5 am: yesterday's total
    - 5 am–6 pm: "Nothing added yet today"
    - from 6 pm: "How did today go?" with "Spent nothing"
  - the budget with what's left per day after upcoming bills
  - bills due, accounts at a glance, and the list for the day picked on the dial
- **Ledger:** every entry, grouped by day, with search, swipe to delete and undo.
- **Bills:** what's still to pay this month, then overdue, next 7 days, later, and repeating payments found in spending.
- **Insights:**
  - a six-month strip, and received against kept
  - "What stands out": written patterns from `src/lib/patterns.ts`, which only appear once there is enough data
  - a "Through the month" chart comparing with last month
  - categories against last month
  - average spending by weekday over 12 weeks
- **Accounts:** banks, cards, wallets and cash as cards, with statement upload.
- **Profile** (Settings, then the name): avatar colour (8 muted tones), name, occupation (Student, Salaried, Business owner, Self-employed, Homemaker, Other) and date of birth.
- **Notifications:**
  - morning at 9 am: bills 3 days before, the day before, on the day and once if overdue; statements to upload; birthday notices 7, 1 and 0 days before
  - evening at 9 pm: a reminder only on days with nothing added and not marked no-spend
- **Setup:** Hello, then Name, About you (optional), Passcode, Face ID, Recovery code, Accounts, Budget and Add to Home Screen. The last step is shown only when not already opened from the home screen. An interrupted setup resumes where it stopped.

- **Feedback (beta):**
  - Settings → Send feedback stores a kind (problem, idea or other), the message, the app version and a short device description in the `feedback` table. Limit 20 a day per person.
  - The owner reads it at `/feedback?key=FEEDBACK_KEY` (`src/app/feedback/page.tsx`, `src/lib/feedback.ts`).
- **Android:** works the same as on iPhone. Install from Chrome's menu or the one-tap prompt (captured early in `layout.tsx`). Notifications work even in the browser. Fingerprint passkeys replace Face ID, and haptics use `navigator.vibrate`.

The word for an entry in the UI is "tally" / "tallies".

## Design and tone rules (agreed with the owner)

- **Formal, minimal, professional.**
  - No emoji anywhere: UI text, notifications or onboarding.
  - No cutesy or "AI-sounding" copy, no random motivational lines, no confetti.
  - Use Phosphor icons and quiet typography.
- **Look:** iPhone-like.
  - Translucent glass cards (`--card`) over a soft coloured aurora background on every screen (`.stage[data-tab]` sets `--aura-b`/`--aura-c`).
  - Dark mode is true black with colour coming from the glow.
  - Category colours come from the icon key (`data-hue` on the glyph svg, mapped in CSS).
  - Income uses `--good` green.
- **Motion:** smooth but restrained. Spring easing (`--spring`), directional tab slides, staggered screen entry, folds via `grid-template-rows`.
- The owner rejects "safe/basic" UI too. The aim is distinctive and premium, but calm.

## Code map

| Path | What it holds |
| --- | --- |
| `src/app/page.tsx` | Server entry: reads the session, loads money data, renders `Welcome`, `Locked` or `App` |
| `src/app/api/morning`, `evening` | Scheduled push functions (see `vercel.json`) |
| `src/components/App.tsx` | The main client app: tabs, screens, sheets, state, the greeting |
| `src/components/Welcome.tsx` | Setup and sign-in on a new device |
| `src/components/Settings.tsx` | Settings and the Profile page |
| `src/components/TodayCard.tsx`, `BirthdayCard.tsx`, `Dial.tsx`, `TxList.tsx`, `QuickAdd.tsx`, `Sheet.tsx` | Main home pieces |
| `src/components/AboutYou.tsx`, `Avatar.tsx` | Avatar colour picker, occupation and date-of-birth fields, the initials avatar |
| `src/components/Tick.tsx` + `src/lib/haptics.ts` | Haptics (see below) |
| `src/lib/db.ts` | Schema, migrations, data loading. PGlite locally, `pg`/Neon in production |
| `src/lib/auth.ts`, `auth-actions.ts`, `passkey.ts`, `codes.ts` | Sessions, passcode, Face ID, recovery codes, profile saving |
| `src/lib/actions.ts` | Server actions for money data. All return `Result<T>` |
| `src/lib/calc.ts` | Totals, balances, streaks, usual spends, dates. Pure and unit tested |
| `src/lib/patterns.ts` + `src/components/InsightsExtra.tsx` | Insight patterns, the month-pace chart and the weekday chart |
| `src/lib/profile.ts` | Avatars (`"0.c"` = colour index), initials, roles, greeting, birthday maths and wording |
| `src/lib/notices.ts`, `push.ts` | Which notifications to send, and sending them |
| `src/lib/statement.ts`, `pdf.ts` | Bank statement parsing, in the browser |
| `src/lib/bills.ts` | Finding repeating payments |
| `src/app/globals.css` | All styling, plain CSS. Later sections override earlier ones |

## Encryption of stored data

- **Encrypted:**
  - Each table has a `sealed` column holding AES-256-GCM encrypted JSON: accounts (name, last4, opening, min), transactions (amount, note), bills (name, amount, match), category budgets (`categories.sealed`), the monthly budget (`users.budget_sealed`) and feedback messages.
  - The key comes from `TALLY_SECRET` via HKDF. The row is bound in as associated data (`table:id`).
- **Fingerprinted:** `statement_lines.key` is an HMAC of `date|amount|balance`. Its plain date lives in `statement_lines.date`.
- **Readable on purpose:**
  - dates, kinds, category names, account type and ids, for queries, ordering and the category-rename cascade
  - the profile name, role and date of birth
- **Writing:** always go through `vault.ts` (`sealTx`, `sealAccount`, …) and leave the old plain columns null. Never do arithmetic on amounts in SQL; do it in JS after `openTx`.
- **Reading:** readers accept both sealed and old plain rows. `sealLegacy()` converts plain rows on every server start. It is idempotent and safe to run from several servers at once.
- **Tests:** e2e tests read stored values with `opened(db, table)` from `e2e/lib.mjs`.

## Things that are easy to get wrong

- **Next.js 16.5 is newer than most training data.** Check `node_modules/next/dist/docs/` before relying on an API.
- **Money is whole paise, dates are India dates** (`Asia/Kolkata`).
  - Streaks count by the India date an entry was *created*, plus no-spend days.
  - 19:00 UTC is already tomorrow in India.
- **Database migrations:** `db.ts` has an idempotent `UPDATES` block. On the hosted database it is skipped when a marker column already exists (currently the `feedback.sealed` column). **When you add to `UPDATES`, change that marker** to something the new migration creates, or production won't migrate.
- **Haptics on iOS 26.5+:**
  - Only a real finger tap on a `<label>` for an `<input type="checkbox" switch>` produces a tick.
  - The app mounts one hidden switch (`#tally-tick`, `mountTick()`), and buttons that should tick contain `<Tick />`, a label overlay for it.
  - Dragging (such as on the dial) cannot produce haptics on iOS. This has been accepted.
  - On Android `haptic()` uses `navigator.vibrate`.
- **Hydration:** anything random or clock-dependent (the avatar colour at setup, the greeting hour) is picked in the browser, or marked `suppressHydrationWarning`.
- **CSS `light-dark()`** only takes colours. For other values that differ in dark mode, use a media query and `[data-theme]`.
- **Unit tests** run with Node's type stripping, so lib modules imported by tests must use `.ts` extensions in their own imports (for example `import { shiftDay } from "./calc.ts"`).
- **Face ID passkeys are bound to `tally-rupee.vercel.app`.** Don't change the domain casually.

## Testing

- `npm run check`: types, lint and unit tests (`tests/*.test.ts`).
- `npm run build && npm run e2e [suite…]`: Puppeteer suites in `e2e/`.
  - Suites: `auth`, `money`, `bills`, `notifications`, `stability`, `newyear`, `habits`, `feedback`.
  - Setup in tests ends on the install step, so `finish()` taps Done.
  - Each starts the built app on port 3300 with a fresh database and a fixed clock.
  - `person(browser, { now: app.now })` needs `now`, or dates break.
  - Helpers live in `e2e/lib.mjs`. `tap(label)` waits for the element to be stable and reachable. Give buttons an `aria-label` when their text isn't a clean label.
- Statement tests use invented data only.

## Safety rules

- Never commit `.data/`, `.env*` or any secret. Delete any `.env.local` the Vercel CLI creates.
- `TALLY_SECRET` must never be rotated or lost (see *Host it*).
- Statement PDFs and their passwords never leave the device. Only masked details go into reports and tests.
- Testing against the live site:
  - use a throwaway profile and delete it afterwards
  - never send notifications to real people

## Ideas not built yet

These were suggested and are waiting for the owner's go-ahead:

1. Split or lent money (who owes whom)
2. Savings goals
3. "Safe to spend" today, and a "hide amounts" privacy toggle
4. Capturing spends from bank SMS via an iOS Shortcut, and auto-categorising
5. A month-end review

Open questions for the owner:
- Should refunds reduce "spent"?
- Should there be a weekly encrypted backup?
