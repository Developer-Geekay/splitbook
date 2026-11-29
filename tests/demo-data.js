// Made-up books for the tests (daily spends, a trip, rent, subscriptions, loans, a EUR weekend). Not part of the app.
// Injected into a loaded page with harness.addDemoData(page), then run with loadSampleData(). Record ids start with "smp-".
'use strict';

function loadSampleData(seed = 7) {
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const between = (lo, hi) => lo + rnd() * (hi - lo);
  const t0 = now(); let seq = 0, nb = 0;
  ensureMe(); const M = me().id;
  const P = { me: M };
  for (const [k, name] of [['ravi', 'Ravi'], ['meera', 'Meera'], ['dev', 'Dev'], ['priya', 'Priya']]) {
    P[k] = 'smp-p-' + k; S.doc.people[P[k]] = { id: P[k], name, createdAt: t0, updatedAt: t0 };
  }
  const day = d => isoDay(Date.now() - d * 864e5);
  const mkBook = (k, name, emoji, currency, members) => {
    const id = 'smp-b-' + k; S.doc.books[id] = { id, name, emoji, currency, memberIds: members, createdAt: t0, updatedAt: t0 + (nb++) }; return id;
  };
  // spec: array => equal | {id: weight} for shares/percent | {id: major units} for exact
  const exp = (bk, d, desc, cat, amount, paidBy, spec, method = 'equal') => {
    const cur = S.doc.books[bk].currency, f = factor(cur), total = Math.round(amount * f);
    let split, vals;
    if (method === 'equal') { const w = {}; spec.forEach(i => w[i] = 1); split = byWeights(total, w); }
    else if (method === 'exact') { split = Object.fromEntries(Object.entries(spec).map(([i, v]) => [i, Math.round(v * f)])); }
    else { split = byWeights(total, spec); vals = Object.fromEntries(Object.entries(spec).map(([i, v]) => [i, String(v)])); }
    const id = 'smp-e-' + (seq++);
    S.doc.entries[id] = { id, bookId: bk, type: 'expense', desc, amount: total, paidBy, split, method, vals, date: day(d), cat, note: '', createdAt: t0 + seq, updatedAt: t0 };
  };
  const pay = (bk, d, from, to, amount) => {
    const total = Math.round(amount * factor(S.doc.books[bk].currency)), id = 'smp-e-' + (seq++);
    S.doc.entries[id] = { id, bookId: bk, type: 'settle', desc: 'Payment', amount: total, paidBy: from, split: { [to]: total }, method: 'exact', date: day(d), cat: '🤝', note: '', createdAt: t0 + seq, updatedAt: t0 };
  };
  const loan = (bk, d, lender, borrower, amount, desc, terms) => { exp(bk, d, desc, '💸', amount, lender, { [borrower]: amount }, 'exact'); S.doc.entries['smp-e-' + (seq - 1)].loan = terms || { rate: 0, due: '' }; };
  const rec = (bk, d, desc, cat, amount, paidBy, spec, period) => { exp(bk, d, desc, cat, amount, paidBy, spec); S.doc.entries['smp-e-' + (seq - 1)].repeat = period; };
  const both = [P.me, P.ravi];

  const things = [['Chai & snacks', '🍽️', 40, 120], ['Auto / cab', '🚗', 60, 350], ['Lunch', '🍽️', 120, 450], ['Groceries', '🛒', 200, 1500],
    ['Dinner out', '🍽️', 300, 1200], ['Coffee', '🍽️', 90, 260], ['Pharmacy', '🏥', 80, 600], ['Movie', '🎬', 250, 800]];
  // 0) My money — salary, freelance, rent, bills and everyday spending (no book, no people)
  ensurePersonal();
  const PB = PERSONAL_ID, pinc = (d, desc, cat, amount, period) => {
    const id = 'smp-e-' + (seq++), total = Math.round(amount * factor(S.doc.books[PB].currency));
    S.doc.entries[id] = { id, bookId: PB, type: 'income', desc, amount: total, paidBy: P.me, split: {}, method: 'equal', date: day(d), cat, note: '', createdAt: t0 + seq, updatedAt: t0 };
    if (period) S.doc.entries[id].repeat = period;
  };
  const pexp = (d, desc, cat, amount, period) => { exp(PB, d, desc, cat, amount, P.me, [P.me]); if (period) S.doc.entries['smp-e-' + (seq - 1)].repeat = period; };
  pinc(80, 'Salary', '💼', 85000, 'monthly'); pinc(52, 'Freelance project', '💻', 12000); pinc(21, 'Interest', '📈', 640); pinc(12, 'Amazon refund', '↩️', 1299);
  pexp(78, 'House rent', '🏠', 22000, 'monthly'); pexp(77, 'Phone & internet', '💡', 599, 'monthly'); pexp(75, 'Gym', '🎬', 1500, 'monthly'); pexp(74, 'Electricity', '💡', 1850, 'monthly');
  for (let d = 70; d >= 0; d -= 2) { const [desc, cat, lo, hi] = things[Math.floor(rnd() * things.length)]; pexp(d, desc, cat, Math.round(between(lo, hi)), null); }
  pexp(33, 'New headphones', '🎁', 6499, null); pexp(9, 'Flight tickets', '✈️', 8800, null);

  // 1) Daily life — small everyday spends, shared / personal / paid-for-the-other
  const daily = mkBook('daily', 'Daily life', '🍵', 'INR', both);
  for (let d = 29; d >= 0; d--) for (let k = 0, n = 1 + Math.floor(rnd() * 3); k < n; k++) {
    const [desc, cat, lo, hi] = things[Math.floor(rnd() * things.length)];
    const amt = Math.round(between(lo, hi)) + (rnd() < .3 ? .5 : 0), payer = rnd() < .55 ? P.me : P.ravi, other = payer === P.me ? P.ravi : P.me, r = rnd();
    exp(daily, d, desc, cat, amt, payer, r < .55 ? both : r < .85 ? [payer] : [other]);   // shared | personal | paid for them
  }
  pay(daily, 12, P.ravi, P.me, 500);

  // 2) Event — Goa trip: every split method, subset of people, odd cents, part-settled
  const goa = mkBook('goa', 'Goa trip', '🏖️', 'INR', [P.me, P.ravi, P.meera, P.dev]);
  exp(goa, 44, 'Flights (each own fare)', '✈️', 33400, P.meera, { [P.me]: 8200, [P.ravi]: 8200, [P.meera]: 7900, [P.dev]: 9100 }, 'exact');
  exp(goa, 43, 'Hotel · 3 nights', '🏠', 24000, P.me, [P.me, P.ravi, P.meera, P.dev]);
  exp(goa, 42, 'Scooter rental', '🚗', 1800, P.ravi, { [P.me]: 2, [P.ravi]: 1, [P.meera]: 1 }, 'shares');
  exp(goa, 42, 'Seafood dinner', '🍽️', 3499.99, P.dev, [P.me, P.ravi, P.meera, P.dev]);
  exp(goa, 41, 'Water sports (Dev skipped)', '🎬', 4500, P.meera, [P.me, P.ravi, P.meera]);
  exp(goa, 41, 'Beach shack', '🍽️', 2750, P.ravi, { [P.me]: 40, [P.ravi]: 30, [P.meera]: 20, [P.dev]: 10 }, 'percent');
  exp(goa, 40, 'Airport taxi', '🚗', 1600, P.me, [P.me, P.ravi, P.meera, P.dev]);
  pay(goa, 38, P.dev, P.me, 3000); pay(goa, 37, P.ravi, P.meera, 2000);

  // 3) Rent & bills — 3 months, different payers, shares for maid
  const flat = mkBook('flat', 'Flat 4B', '🏠', 'INR', [P.me, P.ravi, P.priya]), three = [P.me, P.ravi, P.priya];
  rec(flat, 85, 'Rent', '🏠', 36000, P.me, three, 'monthly');
  for (const [mi, d] of [[0, 85], [1, 55], [2, 25]]) {
    exp(flat, d - 2, 'Electricity', '💡', Math.round(1800 + rnd() * 1200), P.ravi, three);
    exp(flat, d - 3, 'WiFi', '💡', 1179, P.priya, three);
    exp(flat, d - 3, 'Water', '💡', 300, P.ravi, three);
    exp(flat, d - 4, 'Maid (Priya works from home)', '🏠', 3000, P.priya, { [P.me]: 1, [P.ravi]: 1, [P.priya]: 2 }, 'shares');
    if (mi === 1) exp(flat, d - 5, 'Gas cylinder', '💡', 1150, P.priya, three);
    if (mi < 2) { pay(flat, d - 8, P.ravi, P.me, 12000); pay(flat, d - 9, P.priya, P.me, 11500); }
  }

  // 4) Subscriptions — monthly shared / family plans + a personal one
  const subs = mkBook('subs', 'Subscriptions', '🔁', 'INR', [P.me, P.ravi, P.meera, P.dev, P.priya]);
  rec(subs, 70, 'Netflix', '🔁', 649, P.me, [P.me, P.ravi, P.meera, P.dev], 'monthly');
  rec(subs, 69, 'Spotify Family', '🔁', 179, P.ravi, [P.me, P.ravi, P.priya], 'monthly');
  rec(subs, 69, 'iCloud 50GB (mine)', '🔁', 75, P.me, [P.me], 'monthly');
  rec(subs, 68, 'YouTube Premium Family', '🔁', 189, P.meera, [P.me, P.meera, P.dev], 'monthly');
  rec(subs, 60, 'Cloud storage (yearly)', '🔁', 2400, P.dev, [P.me, P.dev], 'yearly');
  pay(subs, 35, P.dev, P.me, 400); pay(subs, 33, P.priya, P.ravi, 60);

  // 5) Loans & IOUs — lend, borrow, instalments, fully repaid
  const loans = mkBook('loans', 'Loans & IOUs', '💸', 'INR', [P.me, P.ravi, P.meera, P.dev, P.priya]);
  loan(loans, 120, P.me, P.ravi, 20000, 'Loan to Ravi', { rate: 12, due: day(30) });        pay(loans, 90, P.ravi, P.me, 5000); pay(loans, 60, P.ravi, P.me, 5000);
  loan(loans, 100, P.dev, P.me, 3000, 'Borrowed from Dev', { rate: 0, due: day(-20) });     pay(loans, 80, P.me, P.dev, 1000);
  exp(loans, 50, 'Meera paid my clinic bill', '🏥', 1500, P.meera, { [P.me]: 1500 }, 'exact'); pay(loans, 45, P.me, P.meera, 1500);
  loan(loans, 30, P.me, P.priya, 800, 'Lunch money for Priya', { rate: 0, due: day(10) }); pay(loans, 5, P.priya, P.me, 800);

  // 6) Foreign currency — EUR weekend, awkward cents
  const eu = mkBook('berlin', 'Berlin weekend', '✈️', 'EUR', [P.me, P.ravi, P.priya]);
  exp(eu, 16, 'Airbnb', '🏠', 285.5, P.priya, [P.me, P.ravi, P.priya]);
  exp(eu, 16, 'Train tickets', '🚗', 100.01, P.ravi, [P.me, P.ravi, P.priya]);
  exp(eu, 15, 'Museum pass', '🎬', 45, P.me, { [P.me]: 15, [P.ravi]: 15, [P.priya]: 15 }, 'exact');
  exp(eu, 15, 'Dinner', '🍽️', 128.9, P.priya, { [P.me]: 1, [P.ravi]: 1, [P.priya]: 2 }, 'shares');
  exp(eu, 14, 'Beers', '🍽️', 33.3, P.me, [P.me, P.ravi, P.priya]);
  materializeRecurring(); touched();
}
