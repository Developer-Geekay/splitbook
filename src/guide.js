/* SplitBook – Guide: a short, ordered walk through the app for someone using it for the first time and then growing into it.
   The words are the same words the screens use. Pictures live in guide/ and are fetched only when a topic is opened. */
'use strict';

/* Topics in the order most people need them, under a label each. */
const GUIDE_GROUPS = () => [
  [T('Getting started'), ['start', 'entries', 'categories']],
  [T('Your accounts'), ['accounts', 'transfers']],
  [T('With other people'), ['people', 'shared', 'lending', 'borrowing']],
  [T('Beyond spending'), ['assets', 'subscriptions', 'insights']],
  [T('Your data'), ['backup', 'files', 'settings']]];
const GUIDE = () => [
  { id: 'start', ico: 'sparkle', title: T('Set up SplitBook'), goal: T('Be ready to add your first entry in under a minute.'),
    steps: [T('Open SplitBook and tap your language on the first screen.'),
      T('Type your name. It is optional, and you can change it later in “Settings”.'),
      T('Check the currency. Tap it to choose a different one.'),
      T('Tap “Get started”. Your data stays on this device until you choose to back it up.')],
    shots: ['first-run', 'home-empty'] },
  { id: 'entries', ico: 'plus', title: T('Add expenses and income'), goal: T('Record money as it moves, in a few taps.'),
    steps: [T('Tap the + button.'),
      T('Type the amount and what it was for. A category is suggested from your words.'),
      T('Tap “Add expense”. For money you received, switch to “Income” first.'),
      T('Find everything in “Transactions”. Tap an entry to change it.')],
    shots: ['add-expense', 'transactions'] },
  { id: 'categories', ico: 'tag', title: T('Categories'), goal: T('See where your money goes.'),
    steps: [T('Type what it was for. SplitBook suggests a category from your words.'),
      T('To pick another, tap “Category” and choose from the list.'),
      T('SplitBook remembers your choice for similar words next time.'),
      T('Entries left as “Other” can be sorted later: open “Settings”, then “Common”, then “Sort uncategorised entries”.'),
      T('Open “Insights” to see your spending by category.')],
    shots: ['categories'] },
  { id: 'accounts', ico: 'wallet', title: T('Accounts and balances'), goal: T('Keep banks, cards and cash apart, and see what you have.'),
    steps: [T('Tap “More”, then “Accounts”.'),
      T('Tap “Add account”. Give it a name and choose its type, such as bank, cash or card.'),
      T('Enter the “Opening balance” and its date, then tap “Save”.'),
      T('When you add an entry, choose the account in “Paid from” or “Received in”.'),
      T('The top of “Accounts” shows your net worth, with each balance below it.')],
    shots: ['add-account', 'accounts-after'] },
  { id: 'transfers', ico: 'transfer', title: T('Move money between accounts'), goal: T('Record a move without counting it as spending.'),
    steps: [T('Tap the + button and choose “Transfer”.'),
      T('Type the amount, then choose the “From” and “To” accounts.'),
      T('Tap “Add transfer”.'),
      T('Both balances change. It is not counted as spending or income.'),
      T('If the two accounts use different currencies, you also enter the amount received.')],
    shots: ['transfer'] },
  { id: 'people', ico: 'user', title: T('Friends & family'), goal: T('Track money held with someone, apart from spending and loans.'),
    steps: [T('Tap “More”, then “Friends & family”, then “Add person”.'),
      T('Type a name, choose “Friends” or “Family”, and tap “Save”.'),
      T('Tap “Record a transfer”. Choose “I sent” or “I received”, then the person and the amount.'),
      T('The list shows who is holding money, and how much.'),
      T('Tap a person to see all their transfers.')],
    shots: ['person-transfer', 'people'] },
  { id: 'shared', ico: 'settle', title: T('Shared books and splitting'), goal: T('Share costs on a trip or in a flat, and see who owes whom.'),
    steps: [T('On “Home”, tap “New book”. Name it and choose who is in it. You can add someone new right there.'),
      T('Tap “Create book”, then the + button to add an expense.'),
      T('Choose who paid in “Paid by”. The cost is split equally between the people in “Split between”. For another split, open “More details” and tap “Customize split”.'),
      T('Open “Balances” to see who pays whom. Tap “Settle” when someone pays back.')],
    shots: ['new-book', 'book-balances'] },
  { id: 'lending', ico: 'trend', title: T('Lend money and track it'), goal: T('Know who owes you, and how much has come back.'),
    steps: [T('Tap “More”, then “Assets”. Under “Lent”, tap “Add”.'),
      T('Enter the name and amount, and choose the account under “Paid from”. It is added to your spending.'),
      T('Choose how it will come back: “One time”, “In parts” or “Whenever”. For parts, enter each part and the first date.'),
      T('When money comes back, open the entry and tap “Record repayment”. “Full” and “Half” fill in the amount for you.'),
      T('If you will not get the rest, tap “Forgive the rest”. No account balance changes.')],
    shots: ['lend-plan', 'lent-open'] },
  { id: 'borrowing', ico: 'loan', title: T('Loans, EMIs and borrowed money'), goal: T('See everything you owe in one place.'),
    steps: [T('Tap “More”, then “Liabilities”, then “Add liability”.'),
      T('Choose what it is: “Friends”, “Family”, “Loan” or “Others”.'),
      T('For a loan, under “How is it repaid?” choose “Monthly instalments”, then enter the monthly amount, the number of months and the first payment date.'),
      T('Each month, open it and tap “Pay instalment”. The list shows how many are paid.'),
      T('“Liabilities” also adds up card dues and what you owe in shared books.')],
    shots: ['loan-open'] },
  { id: 'assets', ico: 'bank', title: T('Assets and investments'), goal: T('Track what you own and what it is worth.'),
    steps: [T('Tap “More”, then “Assets”, then “Add asset”.'),
      T('Choose a kind: stock, mutual fund, SIP, bond, gold, property, vehicle and more.'),
      T('Enter what you paid, the date and the account under “Paid from”.'),
      T('Keep “Value now” up to date for things like property and vehicles.'),
      T('Share prices need a free key: “Settings”, then “Common”, then “Stock price key”.')],
    shots: ['asset-pick', 'asset-filled'] },
  { id: 'subscriptions', ico: 'repeat', title: T('Subscriptions'), goal: T('Never be surprised by a repeating bill.'),
    steps: [T('Tap “More”, then “Subscriptions”, then “Add”.'),
      T('Enter the name and amount. Choose how often it repeats and the next due date.'),
      T('Choose when to be reminded under “Remind me”, then tap “Save”.'),
      T('The top of the page shows what your subscriptions cost a month and a year. When one is due, open it to record the payment.'),
      T('For any other repeating entry, open “More details” when adding it and choose “Repeat”.')],
    shots: ['sub-form', 'sub-added'] },
  { id: 'insights', ico: 'chart', title: T('Insights'), goal: T('Understand your money at a glance.'),
    steps: [T('Tap “Insights” in the bottom bar.'),
      T('At the top is your “Net worth”, with what it is made of below it.'),
      T('“Money check-up” lists what to fix and what to watch.'),
      T('Scroll down for cash flow by month and where your spending goes.'),
      T('“Insights” fills in as you add entries, accounts, assets and loans.')],
    shots: ['insights'] },
  { id: 'backup', ico: 'cloud', title: T('Back up and restore with Google Drive'), goal: T('Keep a safe copy, and move to a new phone.'),
    steps: [T('Tap “More”, then “Settings”. Open “Account” and tap “Continue with Google”.'),
      T('Tap “Backup”. When it says “Backup complete”, the copy in Drive has been checked.'),
      T('Nothing is backed up by itself, so tap “Backup” again after you add more.'),
      T('On a new device, sign in with the same Google account and tap “Restore”.'),
      T('Choose a backup, then “Merge and restore” to keep what is on this device, or “Clean and restore” to replace it.')],
    shots: ['settings-account', 'backed-up', 'restore'] },
  { id: 'files', ico: 'file', title: T('Export and import'), goal: T('Keep a copy as a file, or bring data in from one.'),
    steps: [T('Tap “More”, then “Settings”, then open “Common”.'),
      T('Under “Backup”, tap “Export” to save a file with all your data.'),
      T('Keep the file somewhere safe. It leaves out the stock price key.'),
      T('To bring data in, tap “Import” and choose a SplitBook backup file. It is merged with what you already have.'),
      T('“Erase all data” is just below. “Export” first if you want to keep a copy.')],
    shots: ['settings-common'] },
  { id: 'settings', ico: 'gear', title: T('Settings and appearance'), goal: T('Make SplitBook your own.'),
    steps: [T('Tap “More”, then “Settings”.'),
      T('Open “Appearance” to choose the “Theme” (light, dark or system), the “Colour” and the “Language”.'),
      T('Open “Notifications” to choose what you are reminded about, and how many days before.'),
      T('Open “Common” to install the app, check for updates or set the stock price key.')],
    shots: ['settings-appearance'] }];

const GUIDE_PIC = { w: 585, h: 1266 };
function guideView() {
  const all = GUIDE(), topic = S.ui.guide && all.find(t => t.id === S.ui.guide);
  if (topic) return guideTopicView(topic, all);
  const byId = Object.fromEntries(all.map(t => [t.id, t]));
  const row = t => `<button class="ir" data-act="open-guide" data-v="${t.id}"><span class="tile">${icon(t.ico)}</span><span class="t"><b>${esc(t.title)}</b><small>${esc(t.goal)}</small></span>${icon('next')}</button>`;
  const groups = GUIDE_GROUPS().map(([label, ids]) => `<div><div class="gl">${esc(label)}</div><div class="gcard">${ids.map(i => row(byId[i])).join('')}</div></div>`);
  return `${topBar(eT('Guide'))}<main><div class="pg guide"><p class="note">${eT('Short steps for using SplitBook, in the order most people need them.')}</p><div class="cols">${groups.join('')}</div></div></main>${navBar('settings')}`;
}
function guideTopicView(t, all) {
  const next = all[all.indexOf(t) + 1];
  return `${topBar(esc(t.title), true)}<main><div class="pg guide"><p class="note">${esc(t.goal)}</p>
    <div class="gl">${eT('Steps')}</div><div class="card gsteps"><ol class="inst-steps">${t.steps.map(s => `<li><span>${esc(s)}</span></li>`).join('')}</ol></div>
    <div class="gshots">${t.shots.map(f => `<figure><img src="guide/${f}.webp" alt="${esc(t.title)}" width="${GUIDE_PIC.w}" height="${GUIDE_PIC.h}" loading="lazy" decoding="async"></figure>`).join('')}</div>
    ${next ? `<div class="gcard gnext"><button class="ir" data-act="open-guide" data-v="${next.id}"><span class="tile">${icon(next.ico)}</span><span class="t"><b>${eT('Next: {title}', { title: next.title })}</b><small>${esc(next.goal)}</small></span>${icon('next')}</button></div>` : ''}</div></main>${navBar('settings')}`;
}
/* A picture that cannot be loaded (offline, the first time) is left out rather than shown broken. */
document.addEventListener('error', e => { const i = e.target; if (i && i.tagName === 'IMG' && i.closest('.gshots')) i.closest('figure').remove(); }, true);
