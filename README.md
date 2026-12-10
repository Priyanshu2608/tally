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
| `TALLY_SECRET` | Yes | `openssl rand -hex 32`. **Never change or lose it:** every passcode and recovery code depends on it |
| `APP_URL` | Not on Vercel | The exact public address, such as `https://tally.example.com` |
| `INVITE_CODE` | No | If set, new people need this code to create a profile |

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
