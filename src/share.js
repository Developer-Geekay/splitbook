/* SplitBook – A message to the person on the other side of a lend or a loan: a reminder, or the closing statement. It is written here, can be
   edited, and goes out by WhatsApp or email from the phone's own apps. Nothing is sent by SplitBook itself. */
'use strict';

const DIAL = { IN: '91', US: '1', GB: '44', AU: '61', CA: '1', JP: '81', SG: '65', AE: '971', CH: '41', CN: '86', BR: '55', ZA: '27', MX: '52', DE: '49', FR: '33', ES: '34', IT: '39', NL: '31',
  IE: '353', PT: '351', BE: '32', AT: '43', FI: '358', GR: '30', PK: '92', BD: '880', LK: '94', NP: '977', ID: '62', MY: '60', TH: '66', PH: '63', VN: '84', KR: '82', SA: '966', QA: '974',
  KW: '965', OM: '968', BH: '973', NZ: '64', SE: '46', NO: '47', DK: '45', PL: '48', TR: '90', NG: '234', KE: '254', EG: '20', IL: '972', RU: '7', UA: '380', CZ: '420', HU: '36', AR: '54', CL: '56', CO: '57' };
/* A number as WhatsApp wants it: digits only, with the country code. One written without it takes the code of the app's region. '' when it cannot be one. */
function waNumber(raw) {
  const s = String(raw || '').trim(); let d = s.replace(/\D/g, '');
  if (s.startsWith('+')) { /* already with a code */ }
  else if (d.startsWith('00')) d = d.slice(2);
  else { d = d.replace(/^0+/, ''); const c = DIAL[(LOC().split('-')[1] || 'IN').toUpperCase()] || ''; if (c && d.length <= 10) d = c + d; }
  return d.length >= 8 && d.length <= 15 ? d : '';
}
const mailOk = s => /^\S+@\S+\.\S+$/.test(String(s || '').trim());
/* The person a lend or loan belongs to: the one in Friends & family whose name it carries. */
const contactOf = r => contacts().find(p => personOwing(p.id).some(a => a.id === r.id)) || null;
const channelsOf = p => [
  ...[[p.phone, T('Primary')], [p.phone2, T('Alternate')]].filter(([n]) => waNumber(n)).map(([n, w]) => ({ kind: 'wa', to: waNumber(n), shown: n, which: w })),
  ...[[p.email, T('Primary')], [p.email2, T('Alternate')]].filter(([n]) => mailOk(n)).map(([n, w]) => ({ kind: 'mail', to: n.trim(), shown: n.trim(), which: w })),
];

/* ───────────────────────── the words ───────────────────────── */
const byDate = (x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : (x.createdAt || 0) - (y.createdAt || 0));
function statementText(r, full) {
  const lent = r.side === 'lent', f = v => fmt(v, r.currency), w = r.a.owing, forgiven = w.forgiven || 0, back = r.moves.filter(e => repays(r.a, e)).sort(byDate), L = [];
  L.push(`${T('Statement')}: ${r.name}`);
  L.push(`${lent ? T('Lent') : T('Borrowed')}: ${f(r.given)}${r.a.openingDate ? ' · ' + fullDate(r.a.openingDate) : ''}`);
  if (full && back.length) {
    L.push('', `${lent ? T('Returned') : T('Paid')}:`);
    const shown = back.slice(-30); if (back.length > shown.length) L.push(Tn(back.length - shown.length, '… and {n} earlier payment', '… and {n} earlier payments'));
    shown.forEach((e, i) => L.push(`${back.length - shown.length + i + 1}. ${fullDate(e.date)} · ${f(owingValue(e))}`));
    L.push('');
  }
  L.push(`${lent ? T('Returned') : T('Paid')}: ${f(Math.max(0, r.returned - forgiven))}`);
  if (forgiven) L.push(T('Forgiven {amt}', { amt: f(forgiven) }));
  L.push(`${T('Outstanding')}: ${f(r.outstanding)}`);
  return L.join('\n');
}
function reminderText(r, name) {
  const f = v => fmt(v, r.currency), L = [T('Hi {name},', { name }), '', T('A friendly reminder: {left} is still pending from the {given} I lent you.', { left: f(r.outstanding), given: f(r.given) })];
  if (r.emi && r.due) L.push(T('The next part of {amt} is due on {date}.', { amt: f(Math.min(r.emi.amount, r.outstanding)), date: fullDate(r.due) }));
  else if (r.due) L.push(T(r.overdue ? 'It was due on {date}.' : 'It is due on {date}.', { date: fullDate(r.due) }));
  L.push(T('Please send it when you can. Thank you!'), '', statementText(r, false));
  return L.join('\n');
}
function closureText(r, name) {
  const lent = r.side === 'lent', f = v => fmt(v, r.currency), L = [T('Hi {name},', { name }), '',
    lent ? T('This is to confirm that the {given} I lent you is fully settled. Thank you!', { given: f(r.given) }) : T('This is to confirm that I have fully repaid the {given} I borrowed from you. Thank you!', { given: f(r.given) })];
  if (r.a.owing.forgiven) L.push(T('The remaining {amt} is written off.', { amt: f(r.a.owing.forgiven) }));
  L.push('', statementText(r, true));
  return L.join('\n');
}

/* ───────────────────────── the sheet ───────────────────────── */
function sendSheet(id, kind) {
  const r = owingReport().find(x => x.id === id); if (!r) return;
  const closure = kind === 'closure', p = contactOf(r), name = p ? p.name : personName(r.name), text = closure ? closureText(r, name) : reminderText(r, name);
  const subject = closure ? T('All settled: statement for {name}', { name: r.name }) : T('Reminder: {amt} pending', { amt: fmt(r.outstanding, r.currency) }), title = closure ? T('Send closure statement') : T('Send reminder');
  const ch = p ? channelsOf(p) : [], row = (x, ico, t, s, v = '') => `<button class="cur-row" data-x="${x}" data-v="${esc(v)}"><span class="cur-sym">${icon(ico)}</span><span class="grow"><b>${esc(t)}</b>${s ? `<small>${esc(s)}</small>` : ''}</span>${icon('next')}</button>`;
  const rows = ch.map(c => c.kind === 'wa' ? row('wa', 'chat', T('WhatsApp'), c.shown + ' · ' + c.which, c.to) : row('mail', 'mail', T('Email'), c.shown + ' · ' + c.which, c.to)).join('')
    + (ch.length ? '' : row('contact', 'user', T('Add contact details'), T('WhatsApp number or email for {name}', { name })))
    + (navigator.share ? row('share', 'share', T('Share'), T('Choose an app')) : '') + row('copy', 'copy', T('Copy message'), '');
  const L = openLayer(`<div class="sheet picker" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="grab"></div>
    <div class="sh-head"><h2>${esc(title)}</h2><button class="iconbtn" data-x="x" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <label class="field"><span>${eT('Message')}</span><textarea id="sm-text" rows="6" maxlength="3000">${esc(text)}</textarea></label>
    <p class="note">${eT('You can change the message before it goes out.')}</p>
    <div class="lbl">${esc(T('Send to {name}', { name }))}</div><div class="clist sendlist">${rows}</div></div>`, 'bottom');
  const msg = () => $('#sm-text', L.el).value.trim(), open = (href, tab) => { const a = document.createElement('a'); a.href = href; if (tab) { a.target = '_blank'; a.rel = 'noopener'; } document.body.appendChild(a); a.click(); a.remove(); };
  L.el.addEventListener('click', async e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x, body = msg();
    if (x === 'x') L.close();
    else if (x === 'wa') open(`https://wa.me/${t.dataset.v}?text=${encodeURIComponent(body)}`, true);
    else if (x === 'mail') {
      let b = body; if (encodeURIComponent(b).length > 1800) { try { await navigator.clipboard.writeText(body); toast(T('The full statement is copied. Paste it into the email.')); } catch {} b = b.slice(0, 500).replace(/\n[^\n]*$/, '') + '\n…'; }
      open(`mailto:${encodeURIComponent(t.dataset.v)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(b)}`, false);
    }
    else if (x === 'share') { try { await navigator.share({ title: subject, text: body }); } catch {} }
    else if (x === 'copy') { try { await navigator.clipboard.writeText(body); toast(T('Message copied')); } catch { toast(T('Could not copy')); } }
    else if (x === 'contact') { L.close(); closeSheet(); personSheet(p ? p.id : null, { name: personName(r.name) }); }
  });
}
