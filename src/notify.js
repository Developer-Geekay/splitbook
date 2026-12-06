/* SplitBook – Local notifications. */
'use strict';

/* ───────────────────────── notifications (local: no server) ───────────────────────── */
const notifSupported = () => 'Notification' in window;
const notifGranted = () => notifSupported() && Notification.permission === 'granted';
const leadDays = () => { const l = (S.meta.notif || {}).lead; return [0, 1, 3].includes(l) ? l : 1; };      // how early: on the day, 1 or 3 days before
const nPref = k => { const n = S.meta.notif; return !!(n && n.on && n[k] !== false) && notifGranted(); };
async function showNote(it) {
  const opt = { body: it.body, tag: it.key, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', lang: LANG, data: { url: './' } };
  try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (reg && reg.showNotification) return await reg.showNotification(it.title, opt); } catch {}
  try { new Notification(it.title, opt); } catch {}
}
function deliver(items) {
  const done = S.meta.notified = S.meta.notified || {}, t = now(); let any = false;
  for (const it of items) { if (done[it.key]) continue; done[it.key] = t; any = true; showNote(it); }
  for (const k of Object.keys(done)) if (t - done[k] > 60 * 864e5) delete done[k];
  if (any) persist();
}
function alertCandidates() {
  const m = me(), out = []; if (!m) return out;
  const today = isoDay(Date.now()), yest = isoDay(Date.now() - 864e5), lead = leadDays(), edge = addDays(today, lead);
  if (nPref('bills')) for (const e of live('entries')) {
    if (!e.repeat || !PERIOD[e.repeat] || e.type === 'income' || e.type === 'transfer') continue;
    const b = S.doc.books[e.bookId]; if (!b || b.deleted) continue;
    const mine = b.personal ? e.amount : (e.split[m.id] || 0); if (!mine) continue;
    const d = nextDue(e, yest); if (!d || d > edge) continue;
    out.push({ key: 'bill:' + e.id + ':' + d, title: d === today ? T('{desc} due today', { desc: e.desc }) : T('{desc} due tomorrow', { desc: e.desc }), body: fmt(mine, entryCur(e)) + ' · ' + (b.personal ? T('My money') : b.name) });
  }
  if (nPref('loans')) for (const b of live('books')) for (const r of loanReport(b.id)) {
    if (r.settled || !r.due || (r.lender !== m.id && r.borrower !== m.id) || r.daysLeft > lead + 1) continue;
    out.push({ key: 'loan:' + b.id + ':' + r.lender + ':' + r.borrower + ':' + r.due + ':' + (r.overdue ? today : 'soon'), title: loanTitle(r, m), body: fmt(r.out + r.intDebt, b.currency) + ' · ' + b.name });
  }
  if (nPref('bills')) out.push(...subAlerts());
  if (nPref('invest')) for (const x of investDue()) {                      // a SIP instalment to match, or bond interest, due around now
    if (x.date < yest || x.date > edge) continue;
    out.push({ key: 'inv:' + x.a.id + ':' + x.kind + ':' + x.date, title: x.kind === 'sip' ? T('SIP due {date}', { date: fullDate(x.date) }) : T('Interest due {date}', { date: fullDate(x.date) }), body: x.a.name + ' · ' + fmt(x.amount, x.a.currency) });
  }
  if (nPref('loans')) for (const r of owingReport()) {
    if (!r.due || r.daysLeft > lead + 1) continue;
    out.push({ key: 'owe:' + r.id + ':' + r.due + ':' + (r.overdue ? today : 'soon'), title: owingTitle(r), body: fmt(r.emi ? Math.min(r.emi.amount, r.outstanding) : r.outstanding, r.currency) });
  }
  if (nPref('reminders')) out.push(...remAlerts());
  return out;
}
let lastAlertCheck = 0;
function checkAlerts(force) {
  if (!force && now() - lastAlertCheck < 5 * 60e3) return; lastAlertCheck = now();
  if (!notifGranted() || !(S.meta.notif && S.meta.notif.on)) return;
  const at = S.meta.notif.at, t = new Date(); if (at && String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0') < at) return;      // not before the time you chose
  try { deliver(cached(alertCandidates)); } catch (e) { console.warn('alerts', e); }
}
function activityAlerts(before) {          // shared-book entries paid by someone else that arrived from another of your devices
  const m = me(); if (!m || !nPref('activity') || !before) return;
  const items = [];
  for (const e of live('entries')) {
    if (before.has(e.id) || e.fromRule || e.paidBy === m.id) continue;
    const b = S.doc.books[e.bookId]; if (!b || b.deleted || b.personal) continue;
    const cur = b.currency;
    if (e.type === 'settle') { if (e.split[m.id] === undefined) continue; items.push({ key: 'act:' + e.id, title: T('{who} paid you {amt}', { who: pname(e.paidBy), amt: fmt(e.amount, cur) }), body: b.name }); }
    else { const mine = e.split[m.id] || 0; if (!mine) continue; items.push({ key: 'act:' + e.id, title: T('{who} paid for “{desc}”', { who: pname(e.paidBy), desc: e.desc || T('Expense') }), body: T('You owe {amt}', { amt: fmt(mine, cur) }) + ' · ' + b.name }); }
  }
  if (items.length > 3) deliver([{ key: 'actn:' + items.map(i => i.key).join().slice(-40), title: Tn(items.length, '{n} new update in shared books', '{n} new updates in shared books'), body: items.slice(0, 3).map(i => i.title).join(' · ') }]);
  else deliver(items);
}
async function setNotif(on) {
  if (on) {
    if (!notifSupported()) { toast(T("This browser doesn't support notifications.")); return false; }
    let perm = Notification.permission; if (perm === 'default') { try { perm = await Notification.requestPermission(); } catch {} }
    if (perm !== 'granted') { toast(T('Notifications are blocked. Allow them in your browser’s site settings.')); return false; }
    S.meta.notif = { bills: true, loans: true, invest: true, activity: true, reminders: true, ...(S.meta.notif || {}), on: true }; persist();
    showNote({ key: 'test:' + now(), title: T('Notifications are on'), body: T('You will be reminded about bills, dues and payments.') }); checkAlerts(true); return true;
  }
  S.meta.notif = { ...(S.meta.notif || {}), on: false }; persist(); return true;
}
