/* SplitBook – One date picker for every date field, in the app's own look (the native ones differ on every phone).
   A date field stays an <input type="date"> and keeps its value as YYYY-MM-DD, so the forms read it as they always did. Tapping it opens this sheet instead. */
'use strict';

let _dpOpen = false;
const DP_FIELD = 'input[type=date],input[data-date]';
const dpFirstDay = () => { try { const w = new Intl.Locale(LOC()).weekInfo || (new Intl.Locale(LOC()).getWeekInfo && new Intl.Locale(LOC()).getWeekInfo()); return w ? w.firstDay % 7 : 0; } catch { return 0; } };   // 0 = Sunday
const dpDay = (y, m, d) => ymd(new Date(y, m, d));

/* Opens the picker; resolves with the chosen day (YYYY-MM-DD), '' when Clear was pressed, or null when it was closed. */
function pickDate({ value = '', min = '', max = '', title = '', clearable = true } = {}) {
  const t0 = isoDay(Date.now());
  let sel = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
  let cur = sel || (max && t0 > max ? max : min && t0 < min ? min : t0), mode = 'day';
  let [vy, vm] = cur.split('-').map(Number); vm -= 1;
  const L = openLayer(`<div class="sheet picker dp" role="dialog" aria-modal="true" aria-label="${esc(title || T('Pick a date'))}"><div class="grab"></div>
    <div class="sh-head"><h2>${esc(title || T('Pick a date'))}</h2><button class="iconbtn" data-x="no" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <div id="dpbody"></div>
    <div class="btns two">${clearable ? `<button class="btn" data-x="clear">${eT('Clear')}</button>` : ''}<button class="btn" data-x="today">${eT('Today')}</button><button class="btn primary" data-x="ok">${eT('Done')}</button></div></div>`, 'bottom');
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
    else if (x === 'clear') L.close('');
    else if (x === 'ok') L.close(sel && !off(sel) ? sel : null);
    else if (x === 'today') { if (off(t0)) return; sel = cur = t0; [vy, vm] = t0.split('-').map(Number); vm -= 1; mode = 'day'; draw(true); }
    else if (x === 'day') { sel = cur = t.dataset.v; draw(true); }        // chosen, and shown; Done takes it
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
    const v = await pickDate({ value: inp.value, min: inp.min, max: inp.max, title: dpTitle(inp), clearable: !inp.hasAttribute('data-required') });
    if (v !== null && v !== undefined) { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); }
  } finally { _dpOpen = false; }
}
document.addEventListener('click', e => { const i = e.target.closest && e.target.closest(DP_FIELD); if (!i) return; e.preventDefault(); openDateField(i); }, true);
document.addEventListener('keydown', e => { const i = e.target.matches && e.target.matches(DP_FIELD) ? e.target : null; if (i && (e.key === ' ' || e.key === 'Enter' || (e.key === 'ArrowDown' && e.altKey))) { e.preventDefault(); openDateField(i); } }, true);
/* A phone opens its own date wheel for a date field, even a read-only one. So on a touch screen the field is not a date field at all: it is a
   read-only box showing the day in words, whose value still reads and writes as YYYY-MM-DD, as the forms expect. */
if (window.matchMedia && matchMedia('(pointer:coarse)').matches) {
  const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const upgrade = i => {
    let iso = '';
    const show = v => { iso = /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; native.set.call(i, iso ? fullDate(iso) : ''); };
    const first = native.get.call(i);
    i.type = 'text'; i.readOnly = true; i.dataset.date = ''; i.setAttribute('inputmode', 'none'); i.placeholder = T('Pick a date');
    Object.defineProperty(i, 'value', { configurable: true, get: () => iso, set: v => show(String(v)) });
    show(first);
  };
  const mark = n => { if (n.matches('input[type=date]')) upgrade(n); else n.querySelectorAll('input[type=date]').forEach(upgrade); };
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && mark(n)))).observe(document.documentElement, { childList: true, subtree: true });
  mark(document.documentElement);
}
