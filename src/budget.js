/* SplitBook – Budget planner: a monthly limit for each spending category, and how much of it is used. Limits are kept as settings
   (one record each, id "budget:<currency>:<category>"), so they follow the person like the other settings do. */
'use strict';

const BUDGET = 'budget:';
const budgetId = (cur, cat) => BUDGET + cur + ':' + cat;
/* The limits for one currency: category → amount (smallest unit). */
function budgetLimits(cur) {
  const out = new Map(), pre = BUDGET + cur + ':';
  for (const r of Object.values(S.doc.prefs || {})) if (!r.deleted && r.id.startsWith(pre)) { const v = Math.round(+r.value); if (v > 0) out.set(r.id.slice(pre.length), v); }
  return out;
}
function setBudget(cur, cat, minor) {
  const id = budgetId(cur, cat);
  if (minor > 0) put('prefs', { id, value: String(Math.round(minor)), createdAt: now() }); else if (S.doc.prefs[id]) del('prefs', id);
}
/* What was spent in a month on each category. Money lent, put into assets or sent to people is not spending, so it is not in a category. */
function budgetSpent(cur, ym) {
  const o = new Map();
  for (const r of costRows(cur)) {
    if (!r.cost || !r.date.startsWith(ym) || !r.cat) continue;
    if (r.b.personal && (owingOf(r.e) || assetOf(r.e))) continue;
    o.set(r.cat, (o.get(r.cat) || 0) + r.cost);
  }
  return o;
}
/* A round figure to start from: the last three full months' average, rounded up to a tidy step. */
function suggestedLimit(cur, cat, ym) {
  const months = [1, 2, 3].map(i => budgetSpent(cur, addMonths(ym, -i)).get(cat) || 0), used = months.filter(Boolean);
  if (!used.length) return 0;
  const avg = used.reduce((s, x) => s + x, 0) / used.length / factor(cur), step = avg >= 10000 ? 1000 : avg >= 1000 ? 500 : avg >= 100 ? 50 : 10;
  return Math.ceil(avg / step) * step * factor(cur);
}
/* The month's position: every limit with what is spent, what is left, and how many days remain. */
function budgetData(asOf = isoDay(Date.now()), ym = asOf.slice(0, 7)) {
  const cur = primaryCurrency(), limits = budgetLimits(cur), spent = budgetSpent(cur, ym), now_ = asOf.slice(0, 7) === ym, dim = daysInMonth(ym);
  const rows = [...limits].map(([cat, limit]) => { const s = spent.get(cat) || 0; return { cat, name: catName(cat) || cat, limit, spent: s, left: limit - s, pct: s / limit }; }).sort((a, b) => b.pct - a.pct);
  const total = sumBy(rows, r => r.limit), used = sumBy(rows, r => r.spent), other = sumBy([...spent].filter(([c]) => !limits.has(c)), x => x[1]);
  const daysLeft = now_ ? dim - +asOf.slice(8, 10) + 1 : 0;
  return { cur, ym, rows, total, used, left: total - used, other, daysLeft, perDay: daysLeft && total > used ? Math.floor((total - used) / daysLeft) : 0, current: now_, over: rows.filter(r => r.spent > r.limit), near: rows.filter(r => r.spent <= r.limit && r.pct >= .8) };
}
const budgetTone = pct => pct > 1 ? 'neg' : pct >= .8 ? 'warn' : 'pos';

function budgetView() {
  const latest = isoDay(Date.now()).slice(0, 7), ym = S.ui.bmonth && S.ui.bmonth <= latest ? S.ui.bmonth : latest, D = budgetData(isoDay(Date.now()), ym), cur = D.cur;
  const title = new Date(ym + '-01T00:00').toLocaleDateString(LOC(), { month: 'long', year: 'numeric' });
  const nav = `<div class="mb-nav"><button class="iconbtn" data-act="bmonth" data-v="-1" data-m="${ym}" aria-label="${eT('Previous month')}">${icon('back')}</button><b>${esc(title)}</b><button class="iconbtn flip" data-act="bmonth" data-v="1" data-m="${ym}" aria-label="${eT('Next month')}" ${ym >= latest ? 'disabled' : ''}>${icon('back')}</button></div>`;
  const hdr = topBar(eT('Budget'), false, toolBtn('add-budget', 'plus', T('Add budget')));
  if (!D.rows.length) {
    const can = [...budgetSpent(cur, addMonths(ym, -1)).keys()].length > 0 || [...budgetSpent(cur, addMonths(ym, -2)).keys()].length > 0;
    return hdr + `<main>${curSwitch()}<div class="flow">${blk(`<div class="card pad budget-empty"><span class="ci">${icon('percent')}</span><b>${eT('Plan your month')}</b><p class="note">${eT('Set a monthly limit for the things you spend on. SplitBook shows how much of each is used and what is left each day.')}</p>
      <div class="btns">${can ? `<button class="cta" data-act="budget-suggest">${eT('Start from my spending')}</button>` : ''}<button class="${can ? 'btn' : 'cta'}" data-act="add-budget">${eT('Add a budget')}</button></div></div>`)}</div></main>${navBar('insights')}`;
  }
  const pct = D.total ? D.used / D.total : 0, tone = budgetTone(pct);
  const head = `<div class="card pad budget-sum">${nav}<div class="budget-big"><small>${D.left >= 0 ? eT('Left to spend') : eT('Over budget by')}</small><b class="${D.left < 0 ? 'neg' : ''}">${fmt(Math.abs(D.left), cur)}</b></div>
    <div class="bar"><i class="${tone}" style="width:${Math.min(100, pct * 100)}%"></i></div>
    <div class="bal-top budget-line"><small>${eT('{spent} of {limit} used', { spent: fmt(D.used, cur), limit: fmt(D.total, cur) })}</small><small>${Math.round(pct * 100)}%</small></div>
    ${D.current && D.daysLeft ? `<p class="note">${D.perDay ? eT('About {amt} a day for the {n} days left', { amt: fmt(D.perDay, cur), n: D.daysLeft }) : eT('No budget left for the {n} days to go', { n: D.daysLeft })}</p>` : ''}</div>`;
  const row = r => { const t = budgetTone(r.pct);
    return `<button class="mrow cat link-row budget-row" data-act="edit-budget" data-v="${esc(r.cat)}"><span class="ci">${glyph(r.cat)}</span><div class="grow"><div class="bal-top"><b>${esc(r.name)}</b><span>${fmt(r.spent, cur)} <small class="muted">/ ${fmt(r.limit, cur)}</small></span></div>
      <div class="bar"><i class="${t}" style="width:${Math.min(100, r.pct * 100)}%"></i></div>
      <small class="${t === 'pos' ? 'muted' : t}">${r.left >= 0 ? eT('{amt} left', { amt: fmt(r.left, cur) }) : eT('{amt} over', { amt: fmt(-r.left, cur) })}</small></div></button>`; };
  const other = D.other ? `<p class="note budget-other">${eT('{amt} spent on things with no budget', { amt: fmt(D.other, cur) })}</p>` : '';
  return hdr + `<main>${curSwitch()}<div class="flow">${blk(head)}${blk(`<div class="card pad">${D.rows.map(row).join('')}${other}</div>`)}</div></main>${navBar('insights')}`;
}

/* Set, change or remove one limit. */
function budgetSheet(cat) {
  const cur = primaryCurrency(), have = budgetLimits(cur).get(cat), ym = isoDay(Date.now()).slice(0, 7), hint = suggestedLimit(cur, cat, ym), spent = budgetSpent(cur, ym).get(cat) || 0;
  const o = openSheet(`<div class="sh-head"><h2>${glyph(cat)} ${esc(catName(cat) || T('Budget'))}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <label class="field"><span>${eT('Monthly limit')} (${esc(cur)})</span><input id="bg-amt" inputmode="decimal" autocomplete="off" value="${have ? toInput(have, cur) : ''}" placeholder="0"></label>
    ${hint ? `<p class="note">${eT('Your last 3 months average {amt}.', { amt: fmt(hint, cur) })} <button class="link" data-x="usehint">${eT('Use it')}</button></p>` : ''}
    ${spent ? `<p class="note">${eT('{amt} spent this month', { amt: fmt(spent, cur) })}</p>` : ''}
    <div class="btns"><button class="cta" data-x="save">${eT('Save')}</button>${have ? `<button class="btn" data-x="see">${eT('See entries')}</button><button class="btn danger" data-x="remove" aria-label="${eT('Remove')}">${icon('trash')}</button>` : ''}</div>`);
  const save = () => {
    const n = toNumber($('#bg-amt', o).value); if (!(n > 0)) { toast(T('Enter an amount')); return $('#bg-amt', o).focus(); }
    setBudget(cur, cat, Math.round(n * factor(cur))); closeSheet(); toast(T('Saved'));
  };
  o.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x;
    if (x === 'close') closeSheet();
    else if (x === 'save') save();
    else if (x === 'usehint') { $('#bg-amt', o).value = toInput(hint, cur); }
    else if (x === 'remove') { setBudget(cur, cat, 0); closeSheet(); toast(T('Removed')); }
    else if (x === 'see') { closeSheet(); seeCategory(cat, S.ui.bmonth || ym); }
  });
  o.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'bg-amt') { e.preventDefault(); save(); } });
  setTimeout(() => { const i = $('#bg-amt', o); i && !have && i.focus(); }, 80);
}
/* Open Transactions narrowed to one category in one month. */
function seeCategory(cat, ym) {
  S.ui.acc = null; S.ui.with = null; S.ui.q = ''; S.ui.min = S.ui.max = null; S.ui.cats = [cat]; S.ui.range = { kind: 'custom', from: ym + '-01', to: ym + '-31' }; S.ui.limit = 40; go('transactions');
}
/* Pick a category that has no limit yet, then set it. */
async function addBudget() {
  const cur = primaryCurrency(), have = budgetLimits(cur), ym = isoDay(Date.now()).slice(0, 7), spent = budgetSpent(cur, ym);
  const list = CATS.filter(([c]) => !have.has(c) && !['💸', '🏦'].includes(c)).sort((a, b) => (spent.get(b[0]) || 0) - (spent.get(a[0]) || 0));
  if (!list.length) return toast(T('Every category already has a budget'));
  const v = await pickOption({ title: T('Category'), rows: list.map(([c, l]) => ({ v: c, g: glyph(c), label: T(l), sub: spent.get(c) ? T('{amt} spent this month', { amt: fmt(spent.get(c), cur) }) : '' })) });
  if (v) budgetSheet(v);
}
/* One limit for each category spent on in the last three months. */
function suggestBudgets() {
  const cur = primaryCurrency(), ym = isoDay(Date.now()).slice(0, 7), cats = new Set();
  for (let i = 1; i <= 3; i++) for (const c of budgetSpent(cur, addMonths(ym, -i)).keys()) cats.add(c);
  let n = 0; for (const c of cats) { const v = suggestedLimit(cur, c, ym); if (v && !budgetLimits(cur).has(c)) { setBudget(cur, c, v); n++; } }
  toast(n ? T('Budgets set from your last 3 months. Tap one to change it.') : T('Not enough spending to suggest budgets yet'));
}
