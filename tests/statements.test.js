// Regression on real-world data, one run per currency, built from bank statements (tools/statements_to_backup.py → sample_data/generated).
// The data is private, so it is not in the repository: without it this file skips, and it never prints amounts or descriptions.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { start } = require('./serve');
const { makeDrive, newDevice, signIn, addIndicFonts, layoutDetect } = require('./harness');
let pass = 0; const failures = [];                             // a failed check is recorded and the rest still run
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const none = (list, m) => ok(list.length === 0, m + (list.length ? ` — ${list.length} problem(s):\n      ${list.slice(0, 40).join('\n      ')}` : ''));

const DIR = process.env.SB_DATA || path.join(__dirname, '..', 'sample_data', 'generated');
const SETS = (fs.existsSync(DIR) ? fs.readdirSync(DIR) : []).map(f => (f.match(/^splitbook-(\w+)\.json$/) || [])[1]).filter(Boolean);   // one per currency
if (!SETS.length) { console.log('SKIP statement-data tests: no generated data (see tools/statements_to_backup.py)'); process.exit(0); }
const FIELDS = ['bookId', 'type', 'desc', 'amount', 'paidBy', 'split', 'method', 'date', 'cat', 'note', 'createdAt', 'loan'];
const canon = v => v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => k + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
const differing = (expected, actual) => Object.keys(expected).filter(id => !actual[id] || FIELDS.some(f => canon(expected[id][f]) !== canon(actual[id][f])));

async function check(code, b, URL) {
  const BACKUP = path.join(DIR, `splitbook-${code}.json`);
  const data = JSON.parse(fs.readFileSync(BACKUP, 'utf8')), want = JSON.parse(fs.readFileSync(path.join(DIR, `expected-${code}.json`), 'utf8'));
  const cur = want.currency, fd = want.depositBook;
  const closing = Object.values(want.accounts).reduce((s, a) => s + a.closing, 0);
  const principal = (want.deposits || []).reduce((s, d) => s + d.principal, 0);
  const devs = [];
  const dev = async (drive = makeDrive(), o = {}) => { const d = await newDevice(b, URL, drive, o); devs.push(d); return d; };
  console.log(`\n━━ ${cur}: ${Object.keys(want.accounts).join(', ')}`);
  const importThroughSettings = async (p, file) => {
    await p.click('.top .iconbtn[data-act=settings]');
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-x=import]')]);
    await chooser.setFiles(file); await p.waitForFunction(() => /Imported/.test(document.querySelector('#toast').textContent));
  };
  const drive = makeDrive(), A = await dev(drive), p = A.p;

  console.log(`Import (${want.entries} entries)`);
  await importThroughSettings(p, BACKUP);
  const docOf = q => q.evaluate(() => JSON.parse(JSON.stringify(S.doc)));
  let doc = await docOf(p);
  ok(Object.values(doc.entries).filter(e => !e.deleted).length === want.entries, 'every entry arrives');
  none(differing(data.entries, doc.entries), 'and none is altered by validation');
  ok(await p.evaluate(([id, cur]) => live('people').filter(x => x.isMe).length === 1 && me().id === id && personalBook().currency === cur && storageOk, [want.me, cur]), `one "You", My money in ${cur}, saved on the device`);
  await importThroughSettings(p, BACKUP);
  ok(await p.evaluate(() => live('entries').length) === want.entries, 'importing the same file again duplicates nothing');

  console.log('Totals agree with the statements');
  const months = await p.evaluate(keys => Object.fromEntries(keys.map(k => { const s = monthStats('my-money', k); return [k, { inc: s.inc, exp: s.exp }]; })), Object.keys(want.months));
  none(Object.keys(want.months).filter(k => canon(months[k]) !== canon(want.months[k])), `income and spending match in all ${Object.keys(want.months).length} months`);
  for (const [name, a] of Object.entries(want.accounts)) {
    const got = await p.evaluate(prefix => {
      const es = live('entries').filter(e => e.id.startsWith(prefix)), rows = es.filter(e => !e.id.endsWith('-opening'));
      const sum = list => list.reduce((s, e) => s + e.amount, 0), inc = rows.filter(e => e.type === 'income'), exp = rows.filter(e => e.type === 'expense');
      return { balance: sum(es.filter(e => e.type === 'income')) - sum(es.filter(e => e.type === 'expense')), debits: sum(exp), credits: sum(inc), debitCount: exp.length, creditCount: inc.length };
    }, a.prefix);
    none(['debits', 'credits', 'debitCount', 'creditCount'].filter(k => got[k] !== a[k]).concat(got.balance !== a.closing ? ['closing balance'] : []), `${name}: debits, credits, counts and closing balance`);
  }
  await p.evaluate(() => { S.ui.tab = 'entries'; go('book/my-money'); }); await p.waitForSelector('.hero.compact');
  ok(await p.evaluate(([v, cur]) => document.querySelector('.hero.compact .hero-row').textContent.includes(money(v, cur)), [closing, cur]), 'My money shows the all-time balance');
  const ins = await p.evaluate(() => { const D = insightsData(); return { net: D.netWorth, cash: D.cash, owed: D.owed, score: D.score, series: D.series.map(x => [x.k, x.v]), text: D.findings.map(f => f.title + ' ' + f.detail).join(' ') }; });
  ok(ins.cash === closing && ins.owed === principal && ins.net === closing + principal, 'net worth = account balances + fixed deposits');
  const upTo = ym => Object.entries(want.months).filter(([k]) => k <= ym).reduce((s, [, m]) => s + m.inc - m.exp, 0) + (want.deposits || []).filter(d => d.opened.slice(0, 7) <= ym).reduce((s, d) => s + d.principal, 0);
  none(ins.series.filter(([k, v]) => v !== upTo(k)).map(([k]) => k), 'the 12-month net-worth line matches month by month');
  ok(ins.score >= 0 && ins.score <= 100 && !/NaN|undefined|Infinity/.test(ins.text), 'money check-up produces a score and clean findings');

  if (want.deposits) {
    console.log(`Fixed deposits as loans (${want.deposits.length})`);
    const loans = await p.evaluate(book => ({ today: isoDay(Date.now()), list: loanReport(book) }), fd);
    none(want.deposits.filter(d => {
      const r = loans.list.find(x => x.id === d.id), days = Math.round((new Date(loans.today) - new Date(d.opened)) / 864e5);
      return !r || r.out !== d.principal || r.rate !== d.rate || r.due !== d.due || r.overdue !== (d.due < loans.today) || Math.abs(r.accrued - Math.round(d.principal * d.rate / 100 * days / 365)) > 1;
    }).map(d => d.id), 'principal, rate, due date, overdue flag and simple interest are right');
  }

  console.log('Amounts typed or pasted the way a statement writes them');
  const amounts = [...new Set(Object.values(data.entries).map(e => e.amount))];
  const badParse = list => list.evaluate(([values, loc, cur]) => values.filter(v => {
    const grouped = (v / 100).toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return [grouped, symbol(cur) + ' ' + grouped, fmt(v, cur), toInput(v, cur)].some(s => parseMoney(s, cur) !== v) || (v % 100 === 0 && parseMoney((v / 100).toLocaleString(loc), cur) !== v);
  }).length, [amounts, list === p ? 'en-IN' : 'de-DE', cur]);
  ok(await badParse(p) === 0, `${amounts.length} distinct amounts parse exactly (grouped digits)`);
  ok(await badParse((await dev(makeDrive(), { locale: 'de-DE' })).p) === 0, 'and in a comma-decimal locale');

  console.log('Splitting real amounts');
  const split = await p.evaluate(cur => {
    const ids = ['x', 'y', 'z'], bad = [];
    for (const e of live('entries')) for (const w of [{ x: 1, y: 1, z: 1 }, { x: 2, y: 1, z: 1 }, { x: 33.33, y: 33.33, z: 33.34 }]) {
      const s = byWeights(e.amount, w), v = Object.values(s);
      if (v.reduce((a, c) => a + c, 0) !== e.amount || v.some(n => !Number.isInteger(n) || n < 0) || (w.x === 1 && Math.max(...v) - Math.min(...v) > 1)) bad.push(e.id);
    }
    const before = JSON.stringify(S.doc);                      // a throw-away shared book of every expense, paid in turn
    ids.forEach(i => { S.doc.people[i] = { id: i, name: i, updatedAt: 1 }; });
    S.doc.books.tmp = { id: 'tmp', name: 'tmp', currency: cur, memberIds: ids, updatedAt: 1 };
    live('entries').filter(e => e.type === 'expense' && e.bookId === 'my-money').forEach((e, n) => { S.doc.entries['tmp' + n] = { ...e, id: 'tmp' + n, bookId: 'tmp', paidBy: ids[n % 3], split: byWeights(e.amount, { x: 1, y: 1, z: 1 }) }; });
    const net = netBalances('tmp'), zero = Object.values(net).reduce((a, c) => a + c, 0) === 0;
    for (const d of simplify(net)) { net[d.from] += d.amt; net[d.to] -= d.amt; }
    const settled = Object.values(net).every(v => v === 0); S.doc = JSON.parse(before);
    return { bad, zero, settled };
  }, cur);
  none(split.bad, 'equal, share and percent splits never lose or invent a minor unit');
  ok(split.zero && split.settled, 'a shared book built from them balances to zero and settles');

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

  console.log('A real subscription made recurring');
  const rec = await p.evaluate(() => {
    const t = live('entries').filter(e => e.cat === '🔁').sort((a, b) => b.date.localeCompare(a.date))[0]; if (!t) return null;
    const original = JSON.stringify(S.doc), count = () => live('entries').filter(e => e.fromRule === t.id);
    saveEntry({ ...t, repeat: 'monthly' }, t); materializeRecurring();
    const first = count(), early = first.filter(e => e.date <= t.date).length;
    const d = new Date(t.date + 'T00:00'); d.setDate(d.getDate() - 2);
    const tpl = S.doc.entries[t.id]; saveEntry({ ...tpl, date: ymd(d) }, tpl); materializeRecurring();
    const months = [S.doc.entries[t.id], ...count()].map(e => e.date.slice(0, 7)), next = nextDue(S.doc.entries[t.id]) > isoDay(Date.now());
    S.doc = JSON.parse(original); persist(); render();
    return { early, doubled: months.length - new Set(months).size, next };
  });
  if (rec) ok(rec.early === 0 && rec.doubled === 0 && rec.next, 'no back-dated or doubled occurrences, next one in the future');
  await p.waitForTimeout(100);

  console.log('Every screen, six languages, two phone widths');
  const screens = [['home', '', 'entries'], ['my money', 'book/my-money', 'entries'], ['summary', 'book/my-money', 'summary'], ['insights', 'insights', 'entries'],
    ...(fd ? [['deposits', 'book/' + fd, 'entries'], ['deposit balances', 'book/' + fd, 'balances'], ['deposit people', 'book/' + fd, 'members']] : [])];
  const show = (hash, tab) => p.evaluate(([hash, tab]) => { S.ui.tab = tab; S.ui.limit = 40; location.hash = hash; route(); }, [hash, tab]);
  await addIndicFonts(p);
  for (const width of [320, 390]) {
    await p.setViewportSize({ width, height: 844 });
    const bad = [];
    for (const lang of ['en', 'hi', 'bn', 'mr', 'te', 'ta']) {
      await p.evaluate(l => setLang(l), lang);
      for (const [name, hash, tab] of screens) {
        await show(hash, tab); await p.waitForTimeout(20);
        const problems = await p.evaluate(() => {
          const out = [], text = document.querySelector('#app').innerText;
          if (/NaN|undefined|\[object|Infinity|Invalid Date|Something went wrong/.test(text)) out.push('bad text');
          if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page scrolls ${document.documentElement.scrollWidth - innerWidth}px sideways`);
          const first = document.querySelector('.slides .slide');
          for (const el of document.querySelectorAll('.hero-n, .hero-row b, .qt b, .tx-end b, .stat-grid b, .loan-n b, .mrow > span')) {
            const slide = el.closest('.slide'); if (slide && slide !== first) continue;             // the off-screen slide
            const r = el.getBoundingClientRect(); if (!r.width) continue;
            if (r.right > innerWidth + 1 || (el.clientWidth && el.scrollWidth > el.clientWidth + 1)) out.push(`amount does not fit in .${el.closest('[class]').className.split(' ')[0]}`);
          }
          return [...new Set(out)];
        });
        problems.forEach(x => bad.push({ x, at: `${lang}/${name}` }));
      }
    }
    const grouped = [...new Set(bad.map(f => f.x))].map(x => { const at = bad.filter(f => f.x === x).map(f => f.at); return `${x} (${at.length}×, e.g. ${at.slice(0, 3).join(', ')})`; });
    none(grouped, `${width}px: ${screens.length} screens × 6 languages — no bad text, sideways scrolling or clipped amounts`);
  }
  await p.evaluate(() => setLang('en'));
  await show('book/my-money', 'entries');
  const mine = await p.evaluate(() => bookEntries('my-money').length);
  while (await p.locator('[data-act=more]').count()) await p.click('[data-act=more]');
  ok(await p.locator('main .tx').count() === mine, `"Show older" reaches all ${mine} entries`);
  const layout = [];
  const longest = await p.evaluate(() => { const es = live('entries'); const by = f => es.slice().sort((a, b) => f(b) - f(a))[0].id; return [...new Set([by(e => e.amount), by(e => e.desc.length), by(e => e.note.length)])]; });
  for (const id of longest) { await p.evaluate(id => entrySheet(id), id); await p.waitForTimeout(80); layout.push(...await p.evaluate(layoutDetect)); await p.evaluate(() => closeSheet()); }
  none(layout, 'the form holds the largest amount and the longest texts at 390px');

  console.log('Speed');
  const times = await p.evaluate(() => Object.fromEntries([['home', 'home', null], ['all entries', 'book', 'entries'], ['summary', 'book', 'summary'], ['insights', 'insights', null]].map(([n, view, tab]) => {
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
  const C = await dev(); await C.p.evaluate(d => importBackup(d), exported);
  none(differing(doc.entries, (await docOf(C.p)).entries), 'and restores identically on a new device');
  await p.evaluate(() => closeSheet()); await signIn(p);
  const B = await dev(drive); await signIn(B.p);
  none(differing(doc.entries, (await docOf(B.p)).entries), 'a second device receives the same entries through Drive');
  ok(await B.p.evaluate(() => insightsData().netWorth) === closing + principal && await B.p.evaluate(() => live('people').filter(x => x.isMe).length) === 1, 'with the same net worth and one "You"');
  for (const d of [A, B, A, B]) { await d.p.evaluate(() => sync(true)); await d.p.waitForTimeout(500); }
  const [up, down] = [drive.uploads, drive.downloads]; for (const d of [A, B]) await d.p.evaluate(() => sync(true));
  ok(drive.uploads === up && drive.downloads === down, 'once settled, syncing transfers nothing');
  console.log(`   data file ${Math.round(JSON.stringify(drive.doc()).length / 1024)} KB, device storage ${Math.round(await p.evaluate(() => JSON.stringify(localStorage).length) / 1024)} KB`);

  none(devs.flatMap(d => d.p.errors), 'no page errors');
  for (const d of devs) await d.ctx.close();
}

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch();
  for (const code of SETS) await check(code, b, URL);
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nPASS (${pass})`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
