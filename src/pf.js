/* SplitBook – Provident funds and pensions. An EPF account keeps one balance for each member ID (one for each employer you have had), with the
   employee and employer shares, and is updated from the passbook. PPF, NPS, APY and the rest are one value that you type, as before. */
'use strict';

const PF_CUR = 'INR';
const pfKinds = () => [['epf', 'EPF', T('Employees’ Provident Fund'), T('From your EPFO passbook: balance by member ID, employee and employer share')], ['ppf', 'PPF', T('Public Provident Fund'), T('A balance you update, with yearly deposits')],
  ['nps', 'NPS', T('National Pension System'), T('Units and value from your statement')], ['apy', 'APY', T('Atal Pension Yojana'), T('Monthly contribution, pension at 60')], ['other', 'Other', T('Other fund or pension'), T('One value that you type')]];
const pfTotal = pf => pf.members.reduce((s, m) => s + m.balance, 0);
const memberLabel = m => m.id.length > 11 ? m.id.slice(0, 5) + '…' + m.id.slice(-5) : m.id;
function pfKindSheet() {
  const o = openSheet(`${closeHead(eT('Which one?'), true)}<div class="clist more-list">${pfKinds().map(([k, tag, t, s]) => `<button class="cur-row" data-x="${k}"><span class="cur-sym" style="font-size:12px">${esc(tag)}</span><span class="grow"><b>${esc(t)}</b><small>${esc(s)}</small></span>${icon('next')}</button>`).join('')}</div>
    <div class="callout">${icon('alert')}<span>${eT('EPF is an asset, not an account: you cannot spend from it, and it has no transfers. It adds to net worth, like the others under Assets.')}</span></div>`);
  o.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; closeSheet();
    if (x === 'back') addAssetSheet(); else if (x === 'close') return; else if (x === 'epf') epfForm();
    else assetForm(null, 'pf', { name: x === 'ppf' ? 'PPF' : x === 'nps' ? 'NPS' : x === 'apy' ? 'APY' : '' });
  });
}

/* The form: adding an EPF, or changing one (name, member IDs, shares, monthly contribution). */
function epfForm(id) {
  const ex = id && assetById(id); if (id && (!ex || !ex.pf)) return;
  const F = ex ? { name: ex.name, members: ex.pf.members.map(m => ({ id: m.id, note: m.note, bal: m.balance ? toInput(m.balance, PF_CUR) : '' })), employee: ex.pf.employee ? toInput(ex.pf.employee, PF_CUR) : '', employer: ex.pf.employer ? toInput(ex.pf.employer, PF_CUR) : '',
      asOf: ex.pf.asOf, mEmp: ex.pf.monthly.employee ? toInput(ex.pf.monthly.employee, PF_CUR) : '', mEr: ex.pf.monthly.employer ? toInput(ex.pf.monthly.employer, PF_CUR) : '' }
    : { name: T('EPF'), members: [{ id: '', note: '', bal: '' }], employee: '', employer: '', asOf: isoDay(Date.now()), mEmp: '', mEr: '' };
  const o = openSheet('<div id="epf"></div>'), root = $('#epf', o), q = s => $(s, root);
  const keep = () => {
    if (!q('#e-name')) return; F.name = q('#e-name').value; F.employee = q('#e-emp').value; F.employer = q('#e-er').value; F.asOf = q('#e-asof').value || F.asOf; F.mEmp = q('#e-memp').value; F.mEr = q('#e-mer').value;
    root.querySelectorAll('[data-i]').forEach(r => { const m = F.members[+r.dataset.i]; m.id = r.querySelector('.m-id').value.trim(); m.note = r.querySelector('.m-note').value; m.bal = r.querySelector('.m-bal').value; });
  };
  const draw = () => {
    root.innerHTML = `${closeHead(ex ? eT('Edit EPF') : eT('Add EPF'), !ex)}
      <label class="field"><span>${eT('Name')}</span><input id="e-name" value="${esc(F.name)}" maxlength="80" autocomplete="off"></label>
      <div class="lbl">${eT('Member IDs')} <small class="muted">${eT('one for each employer you have had')}</small></div>
      ${F.members.map((m, i) => `<div class="gcard" style="margin-bottom:10px;padding:12px" data-i="${i}"><label class="field" style="margin-bottom:10px"><span>${eT('Member ID')}</span><input class="m-id" value="${esc(m.id)}" maxlength="30" autocomplete="off" autocapitalize="characters" placeholder="THTHA00380240000022086"></label>
        <div class="row2" style="margin-top:0"><label class="field"><span>${eT('Employer')}</span><input class="m-note" value="${esc(m.note)}" maxlength="60" autocomplete="off" placeholder="${esc(T('Optional'))}"></label><label class="field"><span>${eT('Balance')}</span><input class="m-bal" inputmode="decimal" value="${esc(m.bal)}" placeholder="0"></label></div>
        ${F.members.length > 1 ? `<button class="bt dg sm" data-x="rm" data-v="${i}">${icon('trash')} ${eT('Remove')}</button>` : ''}</div>`).join('')}
      <button class="bt s block" data-x="add">${icon('plus')} ${eT('Add member ID')}</button>
      <div class="row2"><label class="field"><span>${eT('Employee share')}</span><input id="e-emp" inputmode="decimal" value="${esc(F.employee)}" placeholder="0"></label><label class="field"><span>${eT('Employer share')}</span><input id="e-er" inputmode="decimal" value="${esc(F.employer)}" placeholder="0"></label></div>
      <span class="fhint">${eT('From the Contribution Summary on the EPFO site. Optional: if left empty, only the total is kept.')}</span>
      <label class="field" style="margin-top:14px"><span>${eT('Balance as of')}</span><input id="e-asof" type="date" data-required value="${esc(F.asOf)}"></label>
      <div class="lbl">${eT('Monthly contribution')} <small class="muted">${eT('optional')}</small></div><div class="row2" style="margin-top:0"><label class="field"><span>${eT('Employee')}</span><input id="e-memp" inputmode="decimal" value="${esc(F.mEmp)}" placeholder="0"></label><label class="field"><span>${eT('Employer')}</span><input id="e-mer" inputmode="decimal" value="${esc(F.mEr)}" placeholder="0"></label></div>
      <span class="fhint">${eT('Used for an estimate in between passbook updates. Nothing is added to your spending: it never passes through your bank.')}</span>
      <button class="cta" data-x="save" style="margin-top:14px">${eT('Save')}</button>`;
  };
  const save = () => {
    keep(); const name = F.name.trim(); if (!name) { toast(T('Enter a name')); return q('#e-name').focus(); }
    const whole = t => Math.max(0, parseMoney(t, PF_CUR)), members = F.members.map((m, i) => ({ id: m.id || T('Member {n}', { n: i + 1 }), note: m.note.trim(), balance: whole(m.bal) }));
    const pf = { kind: 'epf', members, employee: whole(F.employee), employer: whole(F.employer), asOf: isDay(F.asOf) ? F.asOf : isoDay(Date.now()), monthly: { employee: whole(F.mEmp), employer: whole(F.mEr) }, history: ex ? ex.pf.history : [] };
    const rec = { ...(ex || { price: 0, priceAt: 0, soldOn: '', createdAt: now(), karat: 24, code: '', live: false, qty: 0, cost: 0, note: '' }), id: ex ? ex.id : uid(), name, group: 'pf', currency: PF_CUR, boughtOn: ex ? ex.boughtOn : pf.asOf, pf, value: pfTotal(pf), valueAt: now() };
    put('assets', rec); closeSheet(); assetSheet(rec.id); toast(T('Saved'));
  };
  draw();
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x;
    if (x === 'close') { closeSheet(); if (ex) assetSheet(ex.id); } else if (x === 'back') { closeSheet(); pfKindSheet(); } else if (x === 'save') save();
    else if (x === 'add') { keep(); F.members.push({ id: '', note: '', bal: '' }); draw(); }
    else if (x === 'rm') { keep(); F.members.splice(+t.dataset.v, 1); draw(); }
  });
  setTimeout(() => { const i = !ex && q('.m-id'); i && i.focus(); }, 80);
}

/* Update from the passbook: type what the EPFO site shows now. The old balance stays in Updates. */
function epfUpdateSheet(id) {
  const a = assetById(id); if (!a || !a.pf) return;
  const o = openSheet('<div id="epfu"></div>'), root = $('#epfu', o), q = s => $(s, root), whole = t => Math.max(0, parseMoney(t, PF_CUR));
  const total = () => [...root.querySelectorAll('.u-bal')].reduce((s, i) => s + whole(i.value), 0);
  const sum = () => { const t = total(), d = t - pfTotal(a.pf); q('#u-sum').innerHTML = `<div><span>${eT('Total')}</span><span>${esc(fmt(t, PF_CUR))}</span></div><div><span>${eT('Change')}</span><span class="${d >= 0 ? 'pos' : 'neg'}">${d >= 0 ? '+' : '−'}${esc(fmt(Math.abs(d), PF_CUR))}</span></div>`; };
  root.innerHTML = `${closeHead(eT('Update from passbook'), true)}<p class="note">${eT('Type what the EPFO site shows now. The old balance is kept in Updates.')}</p>
    ${a.pf.members.map((m, i) => `<label class="field"><span>${esc(memberLabel(m))}${m.note ? ' · ' + esc(m.note) : ''}</span><input class="u-bal" data-i="${i}" inputmode="decimal" value="${m.balance ? toInput(m.balance, PF_CUR) : ''}" placeholder="0"></label>`).join('')}
    <div class="row2" style="margin-top:6px"><label class="field"><span>${eT('Employee share')}</span><input id="u-emp" inputmode="decimal" value="${a.pf.employee ? toInput(a.pf.employee, PF_CUR) : ''}" placeholder="0"></label><label class="field"><span>${eT('Employer share')}</span><input id="u-er" inputmode="decimal" value="${a.pf.employer ? toInput(a.pf.employer, PF_CUR) : ''}" placeholder="0"></label></div>
    <label class="field" style="margin-top:14px"><span>${eT('As of')}</span><input id="u-asof" type="date" data-required value="${isoDay(Date.now())}"></label>
    <div class="sum" id="u-sum"></div><button class="cta" data-x="save">${eT('Save')}</button>`;
  sum(); root.addEventListener('input', sum);
  root.addEventListener('click', e => {
    const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return;
    if (x === 'close' || x === 'back') { closeSheet(); assetSheet(id); }
    else if (x === 'save') {
      const members = a.pf.members.map((m, i) => ({ ...m, balance: whole(root.querySelectorAll('.u-bal')[i].value) })), on = q('#u-asof').value;
      if (!isDay(on)) return toast(T('Pick a date'));
      const pf = { ...a.pf, members, employee: whole(q('#u-emp').value), employer: whole(q('#u-er').value), asOf: on, history: [...a.pf.history, { on: a.pf.asOf, total: pfTotal(a.pf), employee: a.pf.employee, employer: a.pf.employer }].slice(-200) };
      put('assets', { ...a, pf, value: pfTotal(pf), valueAt: now() }); closeSheet(); assetSheet(id); toast(T('Updated'));
    }
  });
}

/* On the asset's own page. */
const pfLine = r => { const p = r.a.pf; return [T('Provident fund'), Tn(p.members.length, '{n} member ID', '{n} member IDs'), T('updated {date}', { date: fullDate(p.asOf) })].join(' · '); };
function pfEstimate(a) {                                                 // the monthly contribution since the last update, counted by month
  const m = a.pf.monthly, per = m.employee + m.employer; if (!per) return 0;
  const [ay, am] = a.pf.asOf.split('-').map(Number), [ty, tm] = isoDay(Date.now()).split('-').map(Number);
  return Math.max(0, (ty - ay) * 12 + (tm - am)) * per;
}
function pfExtras(r) {
  const a = r.a, p = a.pf, total = pfTotal(p), shares = p.employee + p.employer, pct = shares ? Math.round(p.employee / shares * 1000) / 10 : 0, est = pfEstimate(a);
  const last = p.history[p.history.length - 1], diff = last ? total - last.total : 0;
  return `<div class="loan"><div class="loan-n" style="margin-top:0;padding-top:0;border-top:0"><div><small>${eT('Balance')}</small><b>${esc(fmt(total, PF_CUR))}</b></div>${last ? `<div><small>${eT('Since last update')}</small><b class="${diff >= 0 ? 'pos' : 'neg'}">${diff >= 0 ? '+' : '−'}${esc(fmt(Math.abs(diff), PF_CUR))}</b></div>` : ''}</div>
      ${shares ? `<div style="display:flex;gap:16px;align-items:center;margin-top:14px"><div class="donut" style="--p:${pct}%"></div><div class="legend"><div><i style="background:var(--brand)"></i>${eT('Employee share')}<br><b>${esc(fmt(p.employee, PF_CUR))}</b></div><div><i style="background:var(--pos)"></i>${eT('Employer share')}<br><b>${esc(fmt(p.employer, PF_CUR))}</b></div></div></div>` : ''}
      ${est ? `<p class="note" style="margin:12px 0 0">${esc(T('About {amt} now, counting the monthly contribution', { amt: fmt(total + est, PF_CUR) }))}</p>` : ''}</div>
    <div class="lbl">${eT('Member IDs')}</div><div class="gcard">${p.members.map(m => `<div class="ir"><span class="tile">${icon('lock')}</span><span class="t"><b style="letter-spacing:.02em">${esc(memberLabel(m))}</b>${m.note ? `<small>${esc(m.note)}</small>` : ''}</span><span class="end"><b>${esc(fmt(m.balance, PF_CUR))}</b></span></div>`).join('')}</div>`;
}
const pfActions = () => `<button class="bt p block" data-x="pf-update" style="margin-top:12px">${eT('Update from passbook')}</button><div class="br"><button class="bt i" data-x="pf-remind">${icon('bell')} ${eT('Remind me monthly')}</button><button class="bt s" data-x="pf-edit">${icon('edit')} ${eT('Edit')}</button></div>`;
function pfHistory(a) {
  const list = [...a.pf.history].reverse(); if (!list.length) return '';
  return `<div class="lbl">${eT('Updates')}</div><div class="gcard">${list.slice(0, 12).map((h, i, l) => { const prev = l[i + 1], d = prev ? h.total - prev.total : 0;
    return `<div class="ir"><span class="t"><b>${esc(fullDate(h.on))}</b><small>${eT('From the passbook')}</small></span><span class="end"><b>${esc(fmt(h.total, PF_CUR))}</b>${prev ? `<span class="itag ${d >= 0 ? 'ok' : 'late'}">${d >= 0 ? '+' : '−'}${esc(fmt(Math.abs(d), PF_CUR))}</span>` : ''}</span></div>`; }).join('')}</div>`;
}
function pfClick(id, x) {
  const a = assetById(id); if (!a || !a.pf) return;
  if (x === 'pf-update') { closeSheet(); epfUpdateSheet(id); }
  else if (x === 'pf-edit') { closeSheet(); epfForm(id); }
  else if (x === 'pf-remind') {
    const title = T('Update {name} from the passbook', { name: a.name });
    if (remList().some(r => r.title === title)) return toast(T('Already set'));
    const today = isoDay(Date.now()), [y, m] = today.split('-').map(Number), start = ymd(new Date(y, m, 1));
    put('reminders', { id: uid(), title, amount: 0, currency: PF_CUR, accountId: '', kind: 'rec', every: 1, unit: 'month', start, ends: 'never', endDate: '', count: 12, time: '09:00', lead: 0, push: true, note: '', pausedOn: '', done: [], createdAt: now() });
    toast(T('A reminder on the 1st of each month'));
  }
}
