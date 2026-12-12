# SplitBook — personal expense journal (PWA)

A Splitwise-style app: create **books** (trip, flat, friends), add people, record expenses split
equally / by exact amount / by % / by shares, see balances and suggested settle-ups, and record payments.

* **Currency signs** – ₹ $ € £ ¥, and the Saudi riyal sign (U+20C1) where the device’s fonts have it (otherwise “SAR”); other currencies show their code.
* **Local-first & offline** – everything is saved on the device immediately (localStorage); the app shell is cached by a service worker.
* **Google sign-in + backups in Drive** – signing in changes nothing in your data. **Settings → Account** then has **Backup** and **Restore**
  (signed out, it has only *Continue with Google*). Nothing runs by itself: no automatic sync, and no pull-to-sync.
  Each device keeps **its own backup file** in your Drive's hidden *appDataFolder* (scope `drive.appdata`, so the app can't see any of your other
  files), named for the device and stamped with the time; **Backup** replaces that device's file, and pending receipts go up with it.
  **Restore** lists every device's backup (name, time, entries); pick one and confirm and it **replaces** what is on this device, with an Undo.
  An account keeps at most **5 devices**: a sixth is told to delete one in the Restore list first. The file of the old automatic sync
  (`splitbook-data.json`) is still listed there as *Earlier automatic copy*, so nothing already in a Drive is lost.
* **First-run setup** – brand-new users get a one-screen setup (language, name, currency) before anything else; existing users never see it.
* **Navigation** – a floating bar with Home, Transactions, Money and Insights, and Add beside it. Shared books open from Home and have a back button.
* **Shared books** – Home shows the three most recently changed; **See all** lists every book, with **New book** at the top. The gear on a book opens its settings (name, symbol, currency, people, delete); a new book starts in the currency being shown.
* **No zooming** – pinch and double-tap zoom are turned off, so the screen behaves like an app.
* **Pull to refresh** – in the installed app, pull down from the top of a screen to check for a new version, refresh prices and redraw (the page is not reloaded). A browser tab keeps the browser’s own gesture.
* **Erase all data** – in Settings: removes everything on the device (books, entries, receipts, settings, sign-in) and, if signed in and chosen, the data file and receipts in Google Drive. Export first if you may want it back. Sign out on other devices before erasing, or they upload their copy again.
* **Appearance** – **Settings → Appearance**: Light, Dark or System (follows the device), the colour (seven circles), and the language. The type is Firjar, bundled in `fonts/`.
* **Home** – balance, this month’s income and spending, the next repeating bill, the five latest transactions with **See all**, and shared books.
* **Money** – net worth per currency (accounts and assets, plus what you are owed, minus what you owe), your accounts, and what you have lent and borrowed.
* **Lent and borrowed** – **Add** beside either list: friends, family, loan, EMI or others. Money that changes hands is also an entry in My money: lending and repaying are spending, borrowing and getting money back are income. Choose **Don’t add an entry** when it happened before you started. For entries already recorded (from a statement, say), use **Link recorded entries**: nothing is added or counted twice. **Unlink** undoes a wrong pick, and deleting a person removes only the entries the app added, never linked ones. Record repayments in any account (in another currency you enter both amounts). An EMI takes the monthly amount, number of months and first date; what is outstanding is everything still to be paid, charges included. Due and overdue payments show on Home, in Insights and as reminders. Loans inside shared books work as before.
* **Subscriptions** – a register of regular payments, on **Money**. It never creates entries by itself, so nothing is counted twice: **Record payment** picks the expense already recorded (or adds one), and the text on your statement helps find payments to link. Each has a schedule (any number of weeks, months or years, or no fixed date), a next due date that follows the latest payment, a reminder, **Skip this one**, and **Close** / **Reopen** with a history. Due ones show on Home; notifications arrive once when due soon, on the day, then weekly while unpaid.
* **Assets** – gold, stocks, mutual funds, bonds, PF, land, house, vehicle and others, on **Money** and in net worth. Paying for one is spending on that day; selling it, or money it pays, is income. Choose **Don’t add an entry** when it is already recorded, or use **Link recorded entries**. Gold (by grams and purity) and Indian mutual funds (by units) can follow a market price when online; shares are priced by hand; everything else has a value you type.
* **Investments** – on **Money**, above other assets. **Stocks**: search, buy and sell with fees, the average cost and the gain on what was sold; live prices need a free key from Alpha Vantage (paste it under *Prices*; it is saved with your data, so it follows you through Drive, and backup files leave it out). **Mutual funds**: units are worked out from the fund's price on the day when you leave them empty. **SIP**: a schedule with an optional step-up (every N months, by an amount or a percentage, up to a limit); each instalment is either linked to the bank entry that already shows it (default, so nothing is counted twice) or added by the app on its date. **Bonds**: interest schedule, interest received (income), maturity; no live price.
* **Market prices** – fetched only for assets that ask for them, at most hourly (or on pull to refresh), and kept on the device for offline use. Gold comes from [gold-api.com](https://gold-api.com) (international market price, without local duty, tax or making charges; Gulf currencies pegged to the dollar are converted at the peg), fund prices from [mfapi.in](https://www.mfapi.in). Only the currency, fund number or search text is sent.
* **Cash in hand** – under each cash account on **Money**: type what you really hold and the difference is recorded as spent (or received).
* **Transactions** – every entry in the chosen currency, grouped by day; **Filter** picks the currency, account and dates (this month, last month, this year, or your own from and to). Tapping an account on **Money** lists its transactions, the pencil beside it edits it, and **Add account** is at the top.
* **Notifications** – the bell on every screen (with a count) opens a full page of what is due: bills and subscriptions, loans and EMI, SIP instalments, bond interest and your own reminders, grouped as overdue, today, next 7 days and later. Tap one for what fits it (match, record, open), or **Snooze** / **Skip**. **Done** lists what you have dealt with; **My reminders** are ones you set yourself, recurring (every N days, weeks, months or years, with an end) or on a fixed date, with an optional amount and account, a time, how early, and push on or off. They sync like everything else.
* **Push** – opt in under **Settings → Notifications**: what you are told about (bills, loans, SIP and bond interest, shared books, your reminders), how early, and an earliest time of day. It works while the app is open or installed on the phone; an exact-time message while it is fully closed needs a push server, which the app does not have (the Settings page says so). What is due always waits in the bell.
* **Provident fund & pension** – under **Money → Assets → Add**. An **EPF** keeps one balance for each member ID (one for each employer you have had) with the employee and employer shares; **Update from passbook** types what the EPFO site shows now and keeps the old balance in Updates. PPF, NPS, APY and others are one value you type. It is an asset (in net worth), not an account.
* **Updates** – when a new version is deployed, installed apps show an "A new version is ready" popup (Update / Later). Settings → Common → App has **Check for updates** and **Reset app cache** (clears saved app files and reloads; your data is kept).
* **Voice entry** (currently hidden from the main screen; the code is in place for a later release) – tap 🎤 beside **Add** and say “Lunch 250 yesterday”, “Got salary 50000”, “Dinner 1200 with Ravi”, “Ravi paid 800 for cab”, “lent 500 to Ravi” or “Netflix 649 every month” — in any of the six languages (English, Hindi/Hinglish, Bengali, Marathi, Telugu, Tamil; number words like *ढाई सौ*, *two thousand five hundred*, *2.5 lakh* work). You get a preview to **Save** in one tap or **Edit**. Uses the browser's speech recognition (Chrome, Edge, Safari; needs internet); every browser can type the same sentence instead. Voice listens in your app language (browsers cannot truly auto-detect the spoken language); the Settings toggle "Auto-detect spoken language" is a disabled placeholder for a future release.
* **Six languages** – English, हिन्दी, বাংলা, मराठी, తెలుగు, தமிழ். Auto-detected from your phone, chosen on the first-run setup page, switchable in Settings. Amounts and dates look the same on every device: Latin digits, "." before decimals, lakh grouping for rupee currencies and thousands for the rest. Translations live in `i18n.js`; a test checks that every string exists in every language and that no screen leaks English.
* **Month by month** – on Insights, step through months to see income and spending by parent group (everyday, lent, borrowed, EMI, shared books), then category or person, with the accounts used.
* **Insights** – net worth now and over 12 months, a *money check-up* score with findings (savings rate, spending pace, category spikes, fixed-bill load, cash runway, overdue loans, unusual spends, possible duplicates, missing receipts), cash-flow charts, subscriptions & bills, shared-book exposure.
* **Receipts** – attach photos (auto-shrunk) or PDFs to any entry; stored on the device, uploaded to your Drive as separate files when you tap Backup, downloaded on demand on other devices.
* **Install prompt** – offered once on first visit (Android/desktop; Share → Add to Home Screen steps on iPhone) and always available in Settings until installed.
* **My money** – the built-in personal space for **income and expenses**, no book needed: recurring salary/rent/bills, and spending by category under Insights.
* **Accounts** – *My money* is split into accounts (bank, cash, credit card, wallet, deposit), each with its own currency and balance.
  A switch on Home and Insights (and Filter on Transactions) picks the currency shown; totals are never converted or added across currencies.
  Older data moves into one *Main account* in its currency. Update every device before using accounts: older versions do not know them.
* **Transfers** – money moved between your accounts (cash withdrawal, card payment, remittance) is neither income nor spending.
  Across currencies you enter both amounts. The app suggests likely transfers for you to confirm; across currencies it only does
  so after you have recorded one, using that rate. Confirmed cash withdrawals raise the *Cash* balance until you record what you spent.
* **Recurring entries** – mark any expense *Every week / month / year* (Netflix, rent, bills). Past and due occurrences are created automatically, safe across devices (deterministic ids, no duplicates, deleted ones stay deleted). Moving the start date never fills a period twice; changing the frequency, or resuming a stopped series, carries on from today.
* **Loans** – pick the 💸 *Loan* category to lend/borrow with optional interest (% per year, simple) and a due date. See repaid/outstanding, overdue badges, a home-screen reminder, one-tap repayment, and *add interest to balance*.
* **No demo data** – the app starts empty. Data comes in by adding entries or through Settings → Backup → Import.
  If demo data from an earlier version is still present, Settings offers *Remove sample data*.
* **No native popups** – confirmations, the currency picker (160+ currencies, searchable) and the repeat options are all in-app UI, so nothing gets blocked or shows browser warnings.
* Installable (Add to Home screen), dark mode, JSON export/import.

## Design

Every screen is built from one set of parts (six buttons, inputs, groups of rows, toggles, menus, sheets, icons, Firjar type). The rules are in [`DESIGN.md`](DESIGN.md) and a living page showing them on the real stylesheet is `design-system.html`. Reuse a part before making one.

## Run

No build step. Serve the folder over HTTPS (or `localhost`):

```bash
npm start                                     # http://localhost:8080
# or any static server, e.g. python3 -m http.server 8080
```

## Code layout

Plain scripts that share one global scope, loaded in the order listed in `index.html`.

| File | Contents |
|---|---|
| `src/core.js` | helpers, languages, money formatting and parsing |
| `src/icons.js` | the line icons used across the interface |
| `src/data.js` | state, persistence, merging, record validation, identity, split and balance maths |
| `src/accounts.js` | accounts, balances, transfers and suggestions, account screens |
| `src/sync.js` | Google sign-in and Drive access |
| `src/backup.js` | Backup, Restore and the 5-device limit |
| `src/recurring.js` | recurring entries and loans |
| `src/format.js` | categories, avatars, dates |
| `src/receipts.js` | receipt files (IndexedDB and Drive) |
| `src/dialogs.js` | illustrations, dialogs, pickers, toast, routing |
| `src/views.js` | screens |
| `src/notify.js` | local push: what to tell you, how early, and when |
| `src/reminders.js` | the bell, the Notifications page, what is due, and your own reminders |
| `src/pf.js` | EPF and other provident funds |
| `src/forms.js` | book and entry forms |
| `src/owing.js` | money lent and borrowed, and instalment loans |
| `src/subs.js` | subscriptions: schedule, payments and history |
| `src/assets.js` | assets and their market prices |
| `src/invest.js` | shares, funds, SIPs and bonds: forms, schedules, matching, Home reminders |
| `src/settings.js` | the Settings page (Account, Appearance, Notifications, Common), theme, backup import |
| `src/voice-ui.js`, `voice.js` | voice entry screen; sentence parser |
| `src/insights.js` | net worth and money check-up |
| `src/refresh.js` | pull down to refresh in the installed app |
| `src/main.js` | install prompt, events, updates, start-up (loads last) |

A new file in `src/` must be added to `index.html` and to the list in `sw.js`; `npm run check` fails otherwise.

## Test

```bash
npm ci && npx playwright install chromium
npm run check && npm test
```

### Testing with real bank statements

Put statements in a folder per bank:

| Folder | Files | Currency | Checked against |
|---|---|---|---|
| `sample_data/HDFC/` | `<ACCOUNT>_<period>.xls`, optionally `FD.xls` | INR | running balance, and the summary where the sheet has one |
| `sample_data/D360/` | account statement `.pdf` | SAR | running balance and account summary |
| `sample_data/SAB/` | credit card or current account statements `.pdf` (told apart by their heading) | SAR | summary box (and, for the account, every running balance and the debit and credit counts); each statement follows the last |
| `sample_data/CANARA/` | account statements `.csv` | INR | running balance only (no summary) |
| `sample_data/SNB/` | account statements `.xls` | SAR | running balance only (no summary) |

```bash
pip install xlrd==2.0.1 pdfplumber==0.11.7
npm run test:data
```

Statements may overlap (shared rows are taken once), and entry ids stay the same when a file is added later. The converter stops unless every statement reconciles; a bank folder without a reader also stops it. It writes
`sample_data/generated/splitbook-all.json` (an account for each bank, card, deposit and cash, with the statement rows as
their entries) and `expected-all.json`, which `tests/statements.test.js` compares the app against. The test skips when
there is no data. A card is stored as money owed. Transfers are not guessed by the converter: the app suggests them.

To see the data in the app: `npm start`, open it, then **Settings → Backup → Import** and choose that file.

Statements show cash being withdrawn but not what it was spent on. An optional `sample_data/cash-ledger.json` records
that (withdrawals that went into cash, receipts that were cash paid in, moves between your own accounts, relabelling, rent and other spending, cash received, and what is left in hand; the format is
described in the converter). The converter then also writes `splitbook-with-cash.json`, and stops if cash would be
overspent or does not end at the amount given. Import that file instead.

`sample_data/` is personal financial data and is git-ignored. Import the backup only into a throw-away browser
profile that is **not signed in**: importing merges it with whatever the app already holds.

## About and privacy pages

`about.html` and `privacy.html` are published beside the app and linked from Settings. Google asks for them (home page and
privacy policy) before the sign-in can be switched from testing to production. Keep the policy in step with what the app
stores or contacts. The `google-site-verification` tag in `index.html` and `about.html` proves ownership of the address to
Google Search Console; keep it.

## Google setup (one time, ~3 minutes)

1. [Google Cloud Console](https://console.cloud.google.com) → new project → **APIs & Services → Library → enable "Google Drive API"**.
2. **OAuth consent screen**: External, add yourself as a *test user* (no verification needed for personal use). Add scope `.../auth/drive.appdata`.
3. **Credentials → Create credentials → OAuth client ID → Web application**.
   Add your app origin(s) under *Authorized JavaScript origins* (e.g. `http://localhost:8080`, `https://you.github.io`).
4. Put the Client ID in `config.js` (`GOOGLE_CLIENT_ID`) — on GitHub Pages the workflow injects it from the repo variable. Users never see or enter it.
5. Open the app → ⚙️ → **Sign in with Google**.

## Notes

* Designed for **one Google account across your devices**. To share a book with friends you'd enter
  their share as people in the book; they don't need the app.
* Access tokens last 1 h; Backup and Restore ask for a new one when you tap them (Google may show its small sign-in window).
* Amounts are stored as integer minor units, so splits never lose a cent (remainders use largest-remainder allocation).

## GitHub CI/CD & hosting (no local machine needed)

`.github/workflows/ci.yml` runs on every pull request and every push to `main`:
syntax check + Playwright tests (mocked Google/Drive, per-device backups and restore).
Pushes to `main` that pass are deployed to **GitHub Pages**.

One-time repo setup:
1. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
2. **Settings → Secrets and variables → Actions → Variables → New variable** `GOOGLE_CLIENT_ID` = your OAuth client ID (it is public, not a secret).
3. In Google Cloud, add `https://<your-user>.github.io` to *Authorized JavaScript origins* (origin only, no path).
4. Merge to `main`; the app appears at `https://<your-user>.github.io/<repo>/`. Open it on your phone and use *Add to Home screen*.

Each deploy stamps a new service-worker cache name. Installed apps keep serving the files of their release until
the user taps **Update**. An unstamped local copy loads from the network first, so edits show on reload.
