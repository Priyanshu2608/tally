# Changes

## 1.6.1 (12 December 2026)

- Plainer wording in Insights:
  - "Received" is now "Money in"
  - "Kept" is now "Left over"
  - "Short by" is now "Spent more than came in", with a line explaining that the rest came from money you already had
- Patterns use rupees instead of percentages. For example, "₹940 more on Food than this time in November" instead of "Food is up 313%"
- The marker on the category bars is labelled "Same days in November"

## 1.6.0 (12 December 2026)

- Money details are now stored encrypted (AES-256-GCM): account names, last four digits, balances and limits, every amount and note, bills, budgets and feedback messages. A copy of the database on its own can't be read
- Each encrypted value is tied to its own row, so it can't be copied onto another row
- Bank statement lines are kept only as fingerprints, so duplicates are still spotted without the figures being readable
- Existing data is encrypted automatically when the new version starts, and reads exactly as before
- Dates of birth, dates, category names and profile names stay readable, because the app needs them to sort and search

## 1.5.0 (12 December 2026)

- The Today card follows the clock. "Spent nothing" is offered only from 6 pm, when the day is mostly over. Until then it says "Nothing added yet today"
- Just after midnight, yesterday's spending stays on the Today card until 5 am, instead of an empty new day
- Bills has its own tab. It shows what's still to pay this month, then overdue bills, bills due in the next 7 days and later ones, plus repeating payments Tally found
- Bill reminders now come three days before the due date, then the day before and on the day
- Insights now explains patterns, not just totals:
  - spending against the same point last month
  - an estimate for the month end
  - categories that rose or fell
  - small spends adding up
  - the place you pay most often
  - weekend and weekday habits
  - your largest spend
  - how much of your income you kept
  - no-spend days
- New charts: spending through the month against last month (drag to read any day), and average spending by day of the week
- The greeting says "Hello" in the small hours instead of "Good evening"
- During the beta, Insights has a "Send feedback" card that opens the feedback form directly

## 1.4.0 (12 December 2026)

- Setup now ends with step-by-step instructions for adding Tally to the Home Screen, for iPhone and Android. On Android, Chrome's one-tap install is offered when available
- Settings has "Add to Home Screen" for anyone who hasn't yet
- Beta testers can send feedback from Settings: something's wrong, an idea, or other. The app version and type of phone go with it, never any money data
- A private feedback page for the owner, opened with a secret key
- Larger app icons, so Android can install Tally like an app

## 1.3.1 (11 December 2026)

- A calmer, more professional look: no emoji anywhere in the app
- Home greets you with "Good morning", "Good afternoon" or "Good evening" above the month, without the extra line
- Avatars are your initials on a colour you choose in your profile
- Occupation and date of birth are plain, simple choices
- Birthday card and reminders use plainer wording
- Setup is simpler: your name, then an optional "About you" step

## 1.3.0 (11 December 2026)

- Home says hi by name, with a fresh line each time to nudge you to add what you spent
- Everyone gets a random animal avatar; tap it to shuffle
- A profile with what you do (student, working and more) and your birthday
- A birthday card for the two weeks before, and reminders a week before, the day before and on the day: the party’s on you, so save up
- A friendlier setup: your avatar waves hello as you type your name, then a short "about you" step you can skip

## 1.2.1 (11 December 2026)

- Taps can be felt again on iOS 26.5 and later, which stopped the old way of doing it. The keypad, categories, tabs, + and the Today buttons all tick
- More colour in both themes: every category has its own colour everywhere it appears, cards carry a soft glow, money received is green, and the main buttons are richer
- Slide along the tab bar to switch tabs
- Every page sits on a soft glow of colour that changes with the tab, seen through see-through cards; sheets, Settings, lock and setup too
- Settings rows have coloured icons
- The title that appears when you scroll fades softly into the page instead of sitting on a hard-edged bar
- The passcode ring is larger and no longer cut off when Safari's toolbars take up room

## 1.2.0 (11 December 2026)

- A Today card: how much went out today, a streak of days you kept up, and one tap for "Spent nothing"
- What you buy again and again, like the same chai, can be added again with one tap
- The first tally of the day says how long your streak is; the + button breathes until something is added
- Taps you can feel on iPhone: keypad, tabs, turning the dial, choosing an account, swipe to delete
- Smoother motion: tabs slide in from their side, cards settle in, days in the Ledger fold open and shut, charts draw themselves, switches glide
- The evening reminder stays quiet on a day marked as no-spend

## 1.1.0 (11 December 2026)

- Home compares this month with last month, and shows where most money went and how many days had no spending
- The Ledger shows one line a day; tap a day to open it
- The account filter sits beside search
- "Entries" are now called tallies

## 1.0.1 (11 December 2026)

- The install tip no longer covers "Get started" on a first visit in Safari

## 1.0.0 (10 December 2026)

The first stable version.

- Quick add, ledger with search, accounts, transfers, themes and CSV export
- Profiles with Face ID, a passcode and a recovery code
- Statement import for HDFC, ICICI and SBI, read on the phone
- Budgets, balance limits, your own categories, bills and subscriptions
- Notifications for bills, balances and budgets

Fixed while making it stable:

- An app left open during an update now offers to reload, instead of blaming the connection
- A slow reply can no longer hide an entry added a moment later
- A bill is ticked off only once its payment is stored
- An account can be deleted together with its entries, without changing other balances
- A "Not on statement" entry that is deleted and restored is still replaced by the next statement
- Entries can't be dated in the future
- The Undo message no longer covers the profile button
