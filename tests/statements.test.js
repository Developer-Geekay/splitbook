// Regression on real-world data built from bank statements (tools/statements_to_backup.py → sample_data/generated):
// several accounts in two currencies. The data is private, so it is not in the repository: without it this file skips,
// and it never prints amounts or descriptions.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { start } = require('./serve');
const { makeDrive, newDevice, signIn, addIndicFonts, layoutDetect } = require('./harness');
let pass = 0; const failures = [];                             // a failed check is recorded and the rest still run
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const none = (list, m) => ok(list.length === 0, m + (list.length ? ` — ${list.length} problem(s):\n      ${list.slice(0, 40).join('\n      ')}` : ''));

const DIR = process.env.SB_DATA || path.join(__dirname, '..', 'sample_data', 'generated');
const BACKUP = path.join(DIR, 'splitbook-all.json');
if (!fs.existsSync(BACKUP)) { console.log('SKIP statement-data tests: no generated data (see tools/statements_to_backup.py)'); process.exit(0); }
const data = JSON.parse(fs.readFileSync(BACKUP, 'utf8')), want = JSON.parse(fs.readFileSync(path.join(DIR, 'expected-all.json'), 'utf8'));
const FIELDS = ['bookId', 'accountId', 'type', 'desc', 'amount', 'paidBy', 'split', 'method', 'date', 'cat', 'note', 'createdAt'];
const canon = v => v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => k + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
const differing = (expected, actual) => Object.keys(expected).filter(id => !actual[id] || FIELDS.some(f => canon(expected[id][f]) !== canon(actual[id][f])));
const CURS = [...new Set(Object.values(data.accounts).map(a => a.currency))].sort();
const monthEnd = ym => ym + '-31';
/* What a currency's net worth must be at the end of a month: account openings by then, plus income minus spending so far. */
const worthAt = (cur, ym) => Object.values(data.accounts).filter(a => a.currency === cur && (!a.openingDate || a.openingDate <= monthEnd(ym))).reduce((s, a) => s + a.opening, 0)
  + Object.entries(want.months[cur] || {}).filter(([k]) => k <= ym).reduce((s, [, m]) => s + m.inc - m.exp, 0);
const closingOf = cur => Object.values(want.accounts).filter(a => a.currency === cur).reduce((s, a) => s + a.closing, 0) + (cur === 'INR' ? want.deposits.reduce((s, d) => s + d.principal, 0) : 0);

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const dev = async (drive = makeDrive(), o = {}) => { const d = await newDevice(b, URL, drive, o); devs.push(d); return d; };
  const importThroughSettings = async p => {
    await p.click('.top .iconbtn[data-act=settings]');
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-x=import]')]);
    await chooser.setFiles(BACKUP); await p.waitForFunction(() => /Imported/.test(document.querySelector('#toast').textContent));
  };
  const drive = makeDrive(), A = await dev(drive), p = A.p;
  const docOf = q => q.evaluate(() => JSON.parse(JSON.stringify(S.doc)));

  console.log(`Import (${want.entries} entries, ${Object.keys(data.accounts).length} accounts, ${CURS.join(' + ')})`);
  await importThroughSettings(p);
  let doc = await docOf(p);
  ok(Object.values(doc.entries).filter(e => !e.deleted).length === want.entries, 'every entry arrives');
  none(differing(data.entries, doc.entries), 'and none is altered by validation');
  const state = await p.evaluate(() => [accountList().map(a => a.id).sort(), viewCurrency(), live('people').filter(x => x.isMe).length, storageOk]);
  ok(canon(state) === canon([Object.keys(data.accounts).sort(), want.base, 1, true]), 'exactly the file’s accounts, one "You", saved on the device');
  await importThroughSettings(p);
  ok(await p.evaluate(() => live('entries').length) === want.entries, 'importing the same file again duplicates nothing');

  console.log('Accounts agree with the statements');
  for (const [name, a] of Object.entries(want.accounts)) {
    const got = await p.evaluate(id => {
      const es = live('entries').filter(e => e.accountId === id), sum = l => l.reduce((s, e) => s + e.amount, 0), inc = es.filter(e => e.type === 'income'), exp = es.filter(e => e.type === 'expense');
      return { closing: accountBalances()[id], debits: sum(exp), credits: sum(inc), debitCount: exp.length, creditCount: inc.length, currency: accountById(id).currency, type: accountById(id).type };
    }, a.id);
    none(['closing', 'debits', 'credits', 'debitCount', 'creditCount', 'currency', 'type'].filter(k => got[k] !== a[k]), `${name}: balance, debits, credits, counts, currency and type`);
  }
  const deposits = await p.evaluate(() => accountList().filter(a => a.type === 'deposit').map(a => ({ id: a.id, principal: accountBalances()[a.id], rate: a.rate, due: a.maturity, opened: a.openingDate })));
  none(want.deposits.filter(d => !deposits.some(x => x.id === d.id && x.principal === d.principal && x.rate === d.rate && x.due === d.due && x.opened === d.opened)).map(d => d.id), `${want.deposits.length} fixed deposits with principal, rate and dates`);

  for (const cur of CURS) {
    console.log(`Totals in ${cur}`);
    await p.evaluate(c => setViewCurrency(c), cur);
    const months = await p.evaluate(([keys, cur]) => Object.fromEntries(keys.map(k => { const s = monthStats('my-money', k, cur); return [k, { inc: s.inc, exp: s.exp }]; })), [Object.keys(want.months[cur]), cur]);
    none(Object.keys(want.months[cur]).filter(k => canon(months[k]) !== canon(want.months[cur][k])), `income and spending match in all ${Object.keys(want.months[cur]).length} months`);
    const ins = await p.evaluate(() => { const D = insightsData(); return { cur: D.cur, net: D.netWorth, score: D.score, series: D.series.map(x => [x.k, x.v]), text: D.findings.map(f => f.title + ' ' + f.detail).join(' ') }; });
    ok(ins.cur === cur && ins.net === closingOf(cur), 'net worth = the accounts of this currency');
    none(ins.series.filter(([k, v]) => v !== worthAt(cur, k)).map(([k]) => k), 'the 12-month net-worth line matches month by month');
    ok(ins.score >= 0 && ins.score <= 100 && !/NaN|undefined|Infinity/.test(ins.text), 'money check-up produces a score and clean findings');
    await p.evaluate(() => { S.ui.tab = 'entries'; location.hash = 'book/my-money'; route(); });
    ok(await p.evaluate(([v, cur]) => document.querySelector('.hero.compact .hero-row').textContent.includes(money(v, cur)), [closingOf(cur), cur]), 'My money shows the balance');
  }

  console.log('Amounts typed or pasted the way a statement writes them');
  for (const cur of CURS) {
    const amounts = [...new Set(Object.values(data.entries).filter(e => data.accounts[e.accountId].currency === cur).map(e => e.amount))];
    const badParse = (q, loc) => q.evaluate(([values, loc, cur]) => values.filter(v => {
      const grouped = (v / 100).toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return [grouped, symbol(cur) + ' ' + grouped, fmt(v, cur), toInput(v, cur)].some(s => parseMoney(s, cur) !== v) || (v % 100 === 0 && parseMoney((v / 100).toLocaleString(loc), cur) !== v);
    }).length, [amounts, loc, cur]);
    ok(await badParse(p, 'en-IN') === 0, `${amounts.length} distinct ${cur} amounts parse exactly`);
    ok(await badParse((await dev(makeDrive(), { locale: 'de-DE' })).p, 'de-DE') === 0, 'and in a comma-decimal locale');
  }

  console.log('Splitting real amounts');
  const split = await p.evaluate(() => {
    const bad = [];
    for (const e of live('entries')) for (const w of [{ x: 1, y: 1, z: 1 }, { x: 2, y: 1, z: 1 }, { x: 33.33, y: 33.33, z: 33.34 }]) {
      const s = byWeights(e.amount, w), v = Object.values(s);
      if (v.reduce((a, c) => a + c, 0) !== e.amount || v.some(n => !Number.isInteger(n) || n < 0) || (w.x === 1 && Math.max(...v) - Math.min(...v) > 1)) bad.push(e.id);
    }
    return bad;
  });
  none(split, 'equal, share and percent splits never lose or invent a minor unit');

  console.log('Edit every entry and save it untouched');
  const rt = await p.evaluate(fields => {
    const canon = v => v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => k + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
    const diffs = [], ids = live('entries').map(e => e.id);
    for (const id of ids) {
      const before = S.doc.entries[id]; entrySheet(id); document.querySelector('#savebtn').click();
      if (document.querySelector('.overlay')) { diffs.push(id + ' not saved'); closeSheet(); continue; }
      const after = S.doc.entries[id], changed = fields.filter(f => canon(before[f]) !== canon(after[f]));
      if (changed.length) diffs.push(id + ' ' + changed.join('/'));
    }
    return { n: ids.length, diffs };
  }, FIELDS);
  none(rt.diffs, `${rt.n} entries survive edit → save unchanged`);

  console.log('Transfers between your accounts');
  const moves = await p.evaluate(curs => {
    const original = JSON.stringify(S.doc);
    const sum = () => Object.fromEntries(curs.map(c => { const rows = costRows(c); return [c, { inc: rows.reduce((s, r) => s + r.inc, 0), exp: rows.reduce((s, r) => s + r.cost, 0) }]; }));
    const t0 = performance.now(), found = transferSuggestions(), ms = Math.round(performance.now() - t0);
    const notCash = found.filter(s => s.cash && /purchase|\bfees?\b|charge/i.test(s.out.desc + ' ' + s.out.note)).length;
    const bal = accountBalances(), totals = sum();
    const expectOut = {}, expectIn = {}, cashIn = {}; let pairs = 0, cash = 0, wrong = 0;
    for (const s of found) {
      const c = accountOf(s.out).currency; expectOut[c] = (expectOut[c] || 0) + s.out.amount;
      if (s.cash) { cash++; cashIn[c] = (cashIn[c] || 0) + s.out.amount; }
      else { pairs++; const d = accountOf(s.in).currency; expectIn[d] = (expectIn[d] || 0) + s.in.amount; if (d !== c || s.in.amount !== s.out.amount || accountOf(s.in).id === accountOf(s.out).id || Math.abs(daysBetween(s.out.date, s.in.date)) > 3) wrong++; }
    }
    const done = confirmAllTransfers(), after = sum(), nb = accountBalances();
    const badTotals = curs.filter(c => after[c].exp !== totals[c].exp - (expectOut[c] || 0) || after[c].inc !== totals[c].inc - (expectIn[c] || 0));
    const badBalances = accountList().filter(a => a.type !== 'cash' && nb[a.id] !== bal[a.id]).map(a => a.id);
    const badCash = accountList().filter(a => a.type === 'cash' && nb[a.id] - (bal[a.id] || 0) !== (cashIn[a.currency] || 0)).map(a => a.id);
    const share = Object.fromEntries(curs.map(c => [c, { spending: Math.round(100 * (expectOut[c] || 0) / (totals[c].exp || 1)), income: Math.round(100 * (expectIn[c] || 0) / (totals[c].inc || 1)) }]));
    // link one transfer across currencies by hand, as a user would, and see what the learned rate then suggests
    const es = bookEntries('my-money'), outs = es.filter(e => e.type === 'expense' && accountOf(e).currency === 'SAR' && e.amount >= 50000 && /transfer|beneficiary/i.test(e.desc + e.note));
    let link = null;
    for (const o of outs) { const i = es.find(i => i.type === 'income' && accountOf(i).currency === 'INR' && Math.abs(daysBetween(o.date, i.date)) <= 3 && i.amount / o.amount > 20 && i.amount / o.amount < 27); if (i) { link = { out: o, in: i }; break; } }
    let cross = 0, crossBalances = true;
    if (link) {
      const x = accountBalances(); confirmTransfer(link);
      const more = transferSuggestions().filter(s => !s.cash && accountOf(s.out).currency !== accountOf(s.in).currency); cross = more.length; for (const s of more) confirmTransfer(s);
      const y = accountBalances(); crossBalances = accountList().filter(a => a.type !== 'cash').every(a => y[a.id] === x[a.id]);
    }
    S.doc = JSON.parse(original); persist(); render();
    return { pairs, cash, wrong, notCash,n: done.n, badTotals, badBalances, badCash, ms, share, linked: !!link, cross, crossBalances };
  }, CURS);
  console.log(`   suggested: ${moves.pairs} pairs and ${moves.cash} cash withdrawals in ${moves.ms} ms; share of totals they remove: ${CURS.map(c => `${c} spending ${moves.share[c].spending}%, income ${moves.share[c].income}%`).join(' · ')}`);
  console.log(`   after linking one remittance by hand: ${moves.cross} more cross-currency suggestion(s)`);
  ok(moves.pairs > 0 && moves.wrong === 0 && moves.n === moves.pairs + moves.cash, 'every suggested pair is the same amount, in two accounts, within three days — and all confirm');
  ok(moves.notCash === 0, 'no purchase or fee is offered as a cash withdrawal');
  none(moves.badTotals,'income and spending fall by exactly the confirmed amounts');
  none(moves.badBalances.concat(moves.badCash), 'bank and card balances are unchanged; withdrawn cash lands in the cash account');
  ok(moves.linked && moves.crossBalances, 'cross-currency transfers keep every balance');
  ok(moves.ms < 500, 'suggestions are found quickly');

  console.log('A real subscription made recurring');
  const rec = await p.evaluate(() => {
    const t = live('entries').filter(e => e.cat === '🔁' && e.type === 'expense').sort((a, b) => b.date.localeCompare(a.date))[0]; if (!t) return null;
    const original = JSON.stringify(S.doc), count = () => live('entries').filter(e => e.fromRule === t.id);
    saveEntry({ ...t, repeat: 'monthly' }, t); materializeRecurring();
    const early = count().filter(e => e.date <= t.date).length;
    const d = new Date(t.date + 'T00:00'); d.setDate(d.getDate() - 2);
    const tpl = S.doc.entries[t.id]; saveEntry({ ...tpl, date: ymd(d) }, tpl); materializeRecurring();
    const months = [S.doc.entries[t.id], ...count()].map(e => e.date.slice(0, 7)), next = nextDue(S.doc.entries[t.id]) > isoDay(Date.now()), kept = count().every(e => e.accountId === t.accountId);
    S.doc = JSON.parse(original); persist(); render();
    return { early, doubled: months.length - new Set(months).size, next, kept };
  });
  if (rec) ok(rec.early === 0 && rec.doubled === 0 && rec.next && rec.kept, 'no back-dated or doubled occurrences, same account, next one in the future');
  await p.waitForTimeout(100);

  console.log('Every screen, both currencies, six languages, two phone widths');
  const screens = [['home', '', 'entries'], ['my money', 'book/my-money', 'entries'], ['accounts', 'book/my-money', 'accounts'], ['summary', 'book/my-money', 'summary'], ['insights', 'insights', 'entries']];
  const show = (hash, tab) => p.evaluate(([hash, tab]) => { S.ui.tab = tab; S.ui.limit = 40; location.hash = hash; route(); }, [hash, tab]);
  await addIndicFonts(p);
  for (const width of [320, 390]) {
    await p.setViewportSize({ width, height: 844 });
    const bad = [];
    for (const cur of CURS) for (const lang of ['en', 'hi', 'bn', 'mr', 'te', 'ta']) {
      await p.evaluate(([l, c]) => { setLang(l); setViewCurrency(c); }, [lang, cur]);
      for (const [name, hash, tab] of screens) {
        await show(hash, tab); await p.waitForTimeout(20);
        const problems = await p.evaluate(() => {
          const out = [], text = document.querySelector('#app').innerText;
          if (/NaN|undefined|\[object|Infinity|Invalid Date|Something went wrong/.test(text)) out.push('bad text');
          if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page scrolls ${document.documentElement.scrollWidth - innerWidth}px sideways`);
          const first = document.querySelector('.slides .slide');
          for (const el of document.querySelectorAll('.hero-n, .hero-row b, .qm b, .tx-end b, .stat-grid b, .mrow > span')) {
            const slide = el.closest('.slide'); if (slide && slide !== first && slide.getBoundingClientRect().left >= innerWidth) continue;
            const r = el.getBoundingClientRect(); if (!r.width) continue;
            if ((!slide && r.right > innerWidth + 1) || (el.clientWidth && el.scrollWidth > el.clientWidth + 1)) out.push(`amount does not fit in .${el.closest('[class]').className.split(' ')[0]}`);
          }
          return [...new Set(out)];
        });
        problems.forEach(x => bad.push({ x, at: `${cur}/${lang}/${name}` }));
      }
    }
    none([...new Set(bad.map(f => f.x))].map(x => { const at = bad.filter(f => f.x === x).map(f => f.at); return `${x} (${at.length}×, e.g. ${at.slice(0, 3).join(', ')})`; }),
      `${width}px: ${screens.length} screens × ${CURS.length} currencies × 6 languages — no bad text, sideways scrolling or clipped amounts`);
  }
  await p.evaluate(c => { setLang('en'); setViewCurrency(c); }, want.base);
  await show('book/my-money', 'entries');
  const mine = await p.evaluate(() => bookEntries('my-money').filter(e => touchesCur(e, viewCurrency())).length);
  while (await p.locator('[data-act=more]').count()) await p.click('[data-act=more]');
  ok(await p.locator('main .tx:not(.rec)').count() === mine, `"Show older" reaches all ${mine} ${want.base} entries`);
  const layout = [];
  const longest = await p.evaluate(() => { const es = live('entries'); const by = f => es.slice().sort((a, b) => f(b) - f(a))[0].id; return [...new Set([by(e => e.amount), by(e => e.desc.length), by(e => e.note.length)])]; });
  for (const id of longest) { await p.evaluate(id => entrySheet(id), id); await p.waitForTimeout(80); layout.push(...await p.evaluate(layoutDetect)); await p.click('[data-x=type][data-v=transfer]'); layout.push(...await p.evaluate(layoutDetect)); await p.evaluate(() => closeSheet()); }
  await p.evaluate(() => transferSheet()); await p.waitForTimeout(80); layout.push(...await p.evaluate(layoutDetect)); await p.evaluate(() => closeSheet());
  none(layout, 'entry, transfer and review sheets hold the largest amounts and longest texts at 390px');

  console.log('Speed');
  const times = await p.evaluate(() => Object.fromEntries([['home', 'home', null], ['all entries', 'book', 'entries'], ['accounts', 'book', 'accounts'], ['summary', 'book', 'summary'], ['insights', 'insights', null]].map(([n, view, tab]) => {
    Object.assign(S.ui, { view, bookId: 'my-money', tab: tab || 'entries', limit: 1e4 }); const t = performance.now(); render(); document.body.offsetHeight; return [n, Math.round(performance.now() - t)];
  })));
  console.log('   ms:', JSON.stringify(times));
  ok(Object.values(times).every(ms => ms < 1000), 'every screen draws in under a second');

  console.log('Backup and sync');
  await p.evaluate(() => { location.hash = ''; route(); });
  await p.click('.top .iconbtn[data-act=settings]');
  const [download] = await Promise.all([p.waitForEvent('download'), p.click('[data-x=export]')]);
  const exported = JSON.parse(fs.readFileSync(await download.path(), 'utf8')); await download.delete();
  doc = await docOf(p);
  none(differing(data.entries, exported.entries), 'the exported backup holds every entry unchanged');
  const balances = q => q.evaluate(() => JSON.stringify(Object.entries(accountBalances()).sort()));
  const C = await dev(); await C.p.evaluate(d => importBackup(d), exported);
  ok(differing(doc.entries, (await docOf(C.p)).entries).length === 0 && await balances(C.p) === await balances(p), 'and restores identically on a new device');
  await p.evaluate(() => closeSheet()); await signIn(p);
  const B = await dev(drive); await signIn(B.p);
  ok(differing(doc.entries, (await docOf(B.p)).entries).length === 0 && await balances(B.p) === await balances(p), 'a second device receives the same entries and balances through Drive');
  for (const d of [A, B, A, B]) { await d.p.evaluate(() => sync(true)); await d.p.waitForTimeout(500); }
  const [up, down] = [drive.uploads, drive.downloads]; for (const d of [A, B]) await d.p.evaluate(() => sync(true));
  ok(drive.uploads === up && drive.downloads === down, 'once settled, syncing transfers nothing');
  console.log(`   data file ${Math.round(JSON.stringify(drive.doc()).length / 1024)} KB, device storage ${Math.round(await p.evaluate(() => JSON.stringify(localStorage).length) / 1024)} KB`);

  none(devs.flatMap(d => d.p.errors), 'no page errors');
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nPASS (${pass})`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
