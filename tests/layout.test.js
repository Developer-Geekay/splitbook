// Large amounts and long labels on narrow phones: every amount stays whole, inside its card and clear of its neighbours.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice, signIn, addIndicFonts } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };

/* Two sizes: lakhs (everyday for a savings account) and tens of crores (the largest worth designing for). */
const SIZES = [['lakhs', 1234567.89], ['crores', 123456789.5]];
function seed(big) {
  const M = me().id, D = n => isoDay(Date.now() + n * 864e5), v = x => Math.round(x * 100);
  const add = (id, o) => put('entries', { id, bookId: 'trip', type: 'expense', desc: id, amount: v(big), paidBy: M, split: { r: v(big) }, method: 'exact', date: D(0), cat: '🧾', note: '', createdAt: now(), ...o });
  put('people', { id: 'r', name: 'Priyadarshini Venkataraghavan', createdAt: 1 });
  put('books', { id: 'trip', name: 'Family property and savings', emoji: '🏠', currency: 'INR', memberIds: [M, 'r'], createdAt: 1 });
  add('income', { bookId: 'my-money', type: 'income', amount: v(big), split: {} });
  add('spent', { bookId: 'my-money', amount: v(big * .93), split: { [M]: v(big * .93) } });
  add('bill', { bookId: 'my-money', amount: v(big * .5), split: { [M]: v(big * .5) }, repeat: 'monthly', date: D(-20) });
  add('overdue', { desc: 'Fixed deposit renewal', cat: '💸', loan: { rate: 8.75, due: D(-40) }, date: D(-300) });
  add('soon', { desc: 'Loan for the new apartment', cat: '💸', loan: { rate: 12, due: D(3) }, date: D(-100) });
  add('later', { desc: 'Education', cat: '💸', loan: { rate: 0, due: D(200) }, date: D(-10) });
}
const SCREENS = [['home', '', 'entries'], ['transactions', 'transactions', 'entries'], ['accounts', 'accounts', 'entries'], ['insights', 'insights', 'entries'],
  ['book', 'book/trip', 'entries'], ['books', 'books', 'entries'], ['balances', 'book/trip', 'balances'], ['people', 'book/trip', 'members']];
function inspect() {
  const out = [], vw = innerWidth;
  if (document.documentElement.scrollWidth > vw + 1) out.push(`page scrolls sideways`);
  const AMOUNTS = '.hero-n, .hero-row b, .owes b, .loan-n b, .stat-grid b, .tx-end b, .chip-b, .bal-top span, .mrow > span:not(.ci):not(.tx-ico)';
  const rects = [];
  for (const el of document.querySelectorAll(AMOUNTS)) {
    if (!el.getBoundingClientRect().width || !el.textContent.trim()) continue;
    const range = document.createRange(); range.selectNodeContents(el);
    const r = range.getBoundingClientRect(), card = el.closest('.owes, .loan, .tx, .bk, .stat-grid, .hero, .card, .settle');
    const name = el.closest('[class]').className.split(' ')[0];
    if (el.clientWidth && el.scrollWidth > el.clientWidth + 1) out.push(`cut off in .${name}`);
    if (card) { const c = card.getBoundingClientRect(); if (r.left < c.left - 1 || r.right > c.right + 1) out.push(`outside its card in .${name}`); }
    if (parseFloat(getComputedStyle(el).fontSize) < 10) out.push(`unreadably small in .${name}`);
    for (const o of rects) if (Math.min(r.right, o.r.right) - Math.max(r.left, o.r.left) > 1 && Math.min(r.bottom, o.r.bottom) - Math.max(r.top, o.r.top) > 3) out.push(`overlapping amounts in .${name}`);
    rects.push({ r });
  }
  for (const title of document.querySelectorAll('.loan-h .grow')) if (title.getBoundingClientRect().width < 110) out.push('loan title squeezed');
  return [...new Set(out)];
}

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), errors = [];
  for (const [size, big] of SIZES) {
    console.log(`Amounts in ${size}`);
    const { p, ctx } = await newDevice(b, URL, makeDrive(), { width: 320 });
    await addIndicFonts(p); await p.evaluate(seed, big);
    for (const width of [320, 360, 390]) {
      await p.setViewportSize({ width, height: 844 });
      const bad = new Map();
      for (const lang of ['en', 'hi', 'bn', 'mr', 'te', 'ta']) {
        await p.evaluate(l => setLang(l), lang);
        for (const [name, hash, tab] of SCREENS) {
          await p.evaluate(([hash, tab]) => { S.ui.tab = tab; location.hash = hash; route(); }, [hash, tab]);
          await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(40);
          for (const x of await p.evaluate(inspect)) bad.set(x, [...(bad.get(x) || []), `${lang}/${name}`]);
        }
      }
      ok(!bad.size, `${width}px: ${SCREENS.length} screens × 6 languages` + [...bad].map(([x, at]) => `\n      ${x} (${at.length}×, e.g. ${at.slice(0, 3).join(', ')})`).join(''));
    }
    errors.push(...p.errors); await ctx.close();
  }

  console.log('Dates say their year');
  const d = (await newDevice(b, URL, makeDrive(), { width: 320 })).p; await d.evaluate(seed, 250);
  const year = new Date().getFullYear();
  for (const hash of ['transactions', 'book/trip']) {
    await d.evaluate(h => { location.hash = h; route(); }, hash); await d.waitForTimeout(60);
    const heads = await d.$$eval('.day', e => e.map(x => x.textContent));
    const dated = heads.filter(t => !/Today|Yesterday/.test(t));
    ok(dated.length > 0 && dated.every(t => /\d{4}/.test(t)), `${hash}: day headings carry the year (${dated[0]})`);
  }
  ok(await d.evaluate(y => shortDate(y + '-03-05').includes(String(y)) && dayLabel(y + '-03-05').includes(String(y)), year), 'this year’s dates included');

  console.log('Screen titles when signed in');
  const s = await newDevice(b, URL, makeDrive(), { width: 390 }), t = s.p;
  await addIndicFonts(t); await signIn(t); await t.evaluate(seed, 250);
  for (const width of [320, 360, 390, 430]) {
    await t.setViewportSize({ width, height: 800 }); const bad = [];
    for (const lang of ['en', 'hi', 'bn', 'mr', 'te', 'ta']) {
      await t.evaluate(l => setLang(l), lang);
      for (const [name, hash] of [['home', ''], ['transactions', 'transactions'], ['accounts', 'accounts'], ['insights', 'insights'], ['books', 'books']]) {
        await t.evaluate(h => { location.hash = h; route(); }, hash); await t.evaluate(() => document.fonts.ready); await t.waitForTimeout(60);
        if (await t.evaluate(() => { const h = document.querySelector('.top h1'); return h.scrollWidth > h.clientWidth || h.scrollHeight - h.clientHeight > 8 || document.documentElement.scrollWidth > innerWidth + 1; })) bad.push(lang + '/' + name);
      }
    }
    ok(!bad.length, `${width}px: no title is cut off and the header fits${bad.length ? ' — ' + bad.join(', ') : ''}`);
  }
  await t.setViewportSize({ width: 700, height: 800 }); await t.evaluate(() => { setLang('en'); location.hash = 'accounts'; route(); }); await t.waitForTimeout(150);
  ok(await t.isVisible('.top .tool-btn span') && !(await t.$('#status')), 'with room to spare the button keeps its words, and there is no status badge');
  errors.push(...t.errors);

  console.log('Turning the phone, and ordinary amounts');
  const { p } = await newDevice(b, URL, makeDrive(), { width: 390 });
  await p.evaluate(seed, 123456789.5); await p.evaluate(() => { location.hash = 'insights'; route(); });
  const size = () => p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.hero-n')).fontSize));
  const narrow = async w => { await p.setViewportSize({ width: w, height: 844 }); await p.waitForTimeout(150); return size(); };
  const wide = await narrow(700), small = await narrow(320), again = await narrow(700);
  ok(small < wide && again === wide, `a large total shrinks and grows back with the width (${wide} → ${small} → ${again}px)`);
  const q = (await newDevice(b, URL, makeDrive(), { width: 390 })).p;
  await q.evaluate(seed, 250);
  const usual = await q.evaluate(() => ({ hero: parseFloat(getComputedStyle(document.querySelector('.hero-n')).fontSize), rows: new Set([...document.querySelector('.hero-row').children].map(e => Math.round(e.getBoundingClientRect().top))).size }));
  ok(usual.hero === 36 && usual.rows === 1, 'ordinary amounts keep the usual size and one summary row');
  errors.push(...p.errors, ...q.errors);
  ok(!errors.length, 'no page errors ' + errors.join(', '));
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nPASS (${pass})`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
