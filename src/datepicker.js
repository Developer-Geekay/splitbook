/* SplitBook – One date picker for every date field, in the app's own look (the native ones differ on every phone).
   A date field stays an <input type="date"> and keeps its value as YYYY-MM-DD, so the forms read it as they always did. Tapping it opens this sheet instead. */
'use strict';

let _dpOpen = false;
const dpFirstDay = () => { try { const w = new Intl.Locale(LOC()).weekInfo || (new Intl.Locale(LOC()).getWeekInfo && new Intl.Locale(LOC()).getWeekInfo()); return w ? w.firstDay % 7 : 0; } catch { return 0; } };   // 0 = Sunday
const dpDay = (y, m, d) => ymd(new Date(y, m, d));

/* Opens the picker; resolves with the chosen day (YYYY-MM-DD) or null. */
function pickDate({ value = '', min = '', max = '', title = '' } = {}) {
  const t0 = isoDay(Date.now()), sel = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
  let cur = sel || (max && t0 > max ? max : min && t0 < min ? min : t0), mode = 'day';
  let [vy, vm] = cur.split('-').map(Number); vm -= 1;
  const L = openLayer(`<div class="sheet picker dp" role="dialog" aria-modal="true" aria-label="${esc(title || T('Pick a date'))}"><div class="grab"></div>
    <div class="sh-head"><h2>${esc(title || T('Pick a date'))}</h2><button class="iconbtn" data-x="no" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <div id="dpbody"></div>
    <div class="btns two"><button class="btn" data-x="today">${eT('Today')}</button><button class="btn" data-x="no">${eT('Cancel')}</button></div></div>`, 'bottom');
  const body = $('#dpbody', L.el), off = d => (min && d < min) || (max && d > max);
  const monthName = (y, m, o) => new Date(y, m, 1).toLocaleDateString(LOC(), o);
  const draw = focus => {
    const nav = (label, prev, next) => `<div class="dp-nav"><button class="iconbtn" data-x="${prev}" aria-label="${eT('Previous')}">${icon('back')}</button><button class="dp-lbl" data-x="mode" aria-live="polite">${esc(label)}</button><button class="iconbtn" data-x="${next}" aria-label="${eT('Next')}">${icon('next')}</button></div>`;
    if (mode === 'day') {
      const first = dpFirstDay(), lead = (new Date(vy, vm, 1).getDay() - first + 7) % 7, days = new Date(vy, vm + 1, 0).getDate();
      const heads = Array.from({ length: 7 }, (_, i) => new Date(2023, 0, 1 + ((first + i) % 7)).toLocaleDateString(LOC(), { weekday: 'narrow' }));
      const cells = Array.from({ length: lead }, () => '<span></span>');
      for (let d = 1; d <= days; d++) {
        const iso = dpDay(vy, vm, d), on = iso === sel, dis = off(iso);
        cells.push(`<button class="dp-d${on ? ' on' : ''}${iso === t0 ? ' today' : ''}" data-x="day" data-v="${iso}" ${dis ? 'disabled' : ''} ${on ? 'aria-pressed="true"' : ''} aria-label="${esc(fullDate(iso))}" tabindex="${iso === cur ? 0 : -1}">${d}</button>`);
      }
      body.innerHTML = nav(monthName(vy, vm, { month: 'long', year: 'numeric' }), 'prev', 'next') + `<div class="dp-grid" role="grid"><div class="dp-wk" aria-hidden="true">${heads.map(h => `<span>${esc(h)}</span>`).join('')}</div><div class="dp-days">${cells.join('')}</div></div>`;
      if (focus) { const b = body.querySelector(`[data-v="${cur}"]`); b && !b.disabled && b.focus(); }
    } else if (mode === 'month') {
      body.innerHTML = nav(String(vy), 'prev', 'next') + `<div class="dp-pick">${Array.from({ length: 12 }, (_, m) => `<button class="${m === vm && vy === +cur.slice(0, 4) ? 'on' : ''}" data-x="m" data-v="${m}">${esc(monthName(vy, m, { month: 'short' }))}</button>`).join('')}</div>`;
    } else {
      const from = vy - (vy % 12);
      body.innerHTML = nav(`${from} – ${from + 11}`, 'prev', 'next') + `<div class="dp-pick">${Array.from({ length: 12 }, (_, i) => `<button class="${from + i === vy ? 'on' : ''}" data-x="y" data-v="${from + i}">${from + i}</button>`).join('')}</div>`;
    }
  };
  const shift = n => { if (mode === 'day') { vm += n; if (vm < 0) { vm = 11; vy--; } if (vm > 11) { vm = 0; vy++; } } else if (mode === 'month') vy += n; else vy += 12 * n; draw(); };
  draw(true);
  L.el.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t || t.disabled) return; const x = t.dataset.x;
    if (x === 'no') L.close(null);
    else if (x === 'today') L.close(off(t0) ? null : t0);
    else if (x === 'day') L.close(t.dataset.v);
    else if (x === 'prev') shift(-1); else if (x === 'next') shift(1);
    else if (x === 'mode') { mode = mode === 'day' ? 'month' : mode === 'month' ? 'year' : 'day'; draw(); }
    else if (x === 'm') { vm = +t.dataset.v; mode = 'day'; draw(); }
    else if (x === 'y') { vy = +t.dataset.v; mode = 'month'; draw(); }
  });
  L.el.addEventListener('keydown', e => {                            // arrow keys move through the days
    if (mode !== 'day' || !e.target.matches('.dp-d')) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]; if (!step) return;
    e.preventDefault(); const d = new Date(cur + 'T00:00'); d.setDate(d.getDate() + step); cur = ymd(d); vy = d.getFullYear(); vm = d.getMonth(); draw(true);
  });
  return L.done;
}

/* A date field asks for the picker instead of the device's own. */
function dpTitle(inp) {
  const lab = inp.closest('label'); if (!lab) return '';
  const c = lab.cloneNode(true); c.querySelectorAll('input,svg,.g').forEach(n => n.remove());
  const s = (c.textContent || '').replace(/\s+/g, ' ').trim(); return s.length <= 32 ? s : '';
}
async function openDateField(inp) {
  if (_dpOpen || inp.disabled) return; _dpOpen = true;
  try {
    const v = await pickDate({ value: inp.value, min: inp.min, max: inp.max, title: dpTitle(inp) });
    if (v) { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); }
  } finally { _dpOpen = false; }
}
document.addEventListener('click', e => { const i = e.target.closest && e.target.closest('input[type=date]'); if (!i) return; e.preventDefault(); openDateField(i); }, true);
document.addEventListener('keydown', e => { const i = e.target.matches && e.target.matches('input[type=date]') ? e.target : null; if (i && (e.key === ' ' || e.key === 'Enter' || (e.key === 'ArrowDown' && e.altKey))) { e.preventDefault(); openDateField(i); } }, true);
/* On a phone the device's own wheel opens on focus, so the field is read-only there and only this picker changes it. */
if (window.matchMedia && matchMedia('(pointer:coarse)').matches) {
  const mark = root => root.querySelectorAll && root.querySelectorAll('input[type=date]').forEach(i => { i.readOnly = true; });
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && (n.matches('input[type=date]') ? (n.readOnly = true) : mark(n))))).observe(document.documentElement, { childList: true, subtree: true });
  mark(document);
}
