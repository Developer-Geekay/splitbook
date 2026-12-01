/* SplitBook – Pull down to refresh in the installed app. */
'use strict';

/* An installed app has no reload button (and iPhone no pull gesture at all). In a browser tab the browser's own
   gesture is left alone. A pull syncs, looks for a new version and redraws; it does not reload the page. */
const PULL_AT = 64, PULL_MAX = 96;                  // how far the spinner must travel to refresh, and where it stops
const PULL_PATIENCE = 20e3, PULL_SHOWN = 500;       // the longest the spinner waits on the network, and the shortest it shows
let pull = null, refreshing = false;
const pause = ms => new Promise(r => setTimeout(r, ms));
const canPull = at => isStandalone() && !refreshing && window.scrollY <= 0 && !needsSetup()
  && !$('.overlay') && !$('.layer') && !at.closest('.nav, .fabs, #upd, #storewarn');

function paintPull(distance, state) {
  let el = $('#ptr');
  if (!el) {
    if (!state) return;
    el = document.createElement('div'); el.id = 'ptr'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = icon('refresh'); document.body.appendChild(el);
    el.getBoundingClientRect();
  }
  el.style.setProperty('--pull', distance + 'px'); el.style.setProperty('--turn', distance * 3 + 'deg'); el.className = state;
}
const dropPull = () => { if (pull && pull.on) paintPull(0, ''); pull = null; };

async function syncNow() {
  await sync(false);                                 // never opens a Google popup: reconnecting stays a tap on the status
  while (syncing) await pause(100);                  // one was already running
}
function refreshResult(update) {
  if (!navigator.onLine) return T(S.meta.wasSignedIn ? 'Offline — changes will sync later' : 'You are offline');
  if (!S.meta.wasSignedIn) return update === 'found' ? '' : T('Refreshed');       // the update popup speaks for itself
  if (syncing) return T('Syncing…');
  if (!haveToken() && (silentFailed || S.sync.state !== 'err')) return T('Sign-in expired — tap to reconnect');
  return S.sync.state === 'err' ? T('Sync failed: {e}', { e: S.sync.error }) : T('Synced ✓');
}
async function refreshApp() {
  if (refreshing) return;
  refreshing = true; paintPull(PULL_AT, 'busy'); buzz();
  let update = null;
  try {
    materializeRecurring(); checkAlerts();
    const work = Promise.all([checkForUpdate().then(r => { update = r; }), navigator.onLine ? syncNow() : null, refreshPrices(true)]);
    await Promise.all([Promise.race([work, pause(PULL_PATIENCE)]), pause(PULL_SHOWN)]);
    render();
    const said = refreshResult(update); if (said) toast(said);
  } finally { refreshing = false; paintPull(0, ''); }
}

document.addEventListener('touchstart', e => {
  const t = e.touches[0];
  if (e.touches.length !== 1 || !canPull(e.target)) return dropPull();
  pull = { x: t.clientX, y: t.clientY, d: 0, on: false };
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (!pull) return;
  if (e.touches.length !== 1 || window.scrollY > 0) return dropPull();
  const dx = e.touches[0].clientX - pull.x, dy = e.touches[0].clientY - pull.y;
  if (!pull.on) {
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
    if (dy <= Math.abs(dx)) return dropPull();       // sideways or upwards: an ordinary swipe or scroll
    pull.on = true;
  }
  pull.d = Math.min(PULL_MAX, Math.max(0, dy) / 2);
  paintPull(pull.d, pull.d >= PULL_AT ? 'drag ready' : 'drag');
}, { passive: true });
document.addEventListener('touchend', () => {
  if (pull && pull.on && pull.d >= PULL_AT) { pull = null; refreshApp(); } else dropPull();
}, { passive: true });
document.addEventListener('touchcancel', dropPull, { passive: true });
