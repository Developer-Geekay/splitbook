// Shared test harness: a fake Google (sign-in + Drive appDataFolder incl. binary multipart uploads) and device factory.
const DOC = 'splitbook-data.json';
function makeDrive() {
  const files = new Map(); let n = 1;
  return { files, downloads: 0, uploads: 0, nextId: () => 'F' + n++, byName: name => [...files.values()].find(f => f.name === name), count: prefix => [...files.values()].filter(f => f.name.startsWith(prefix)).length,
    doc() { const f = [...files.values()].find(x => x.name.startsWith('splitbook-backup-')) || this.byName(DOC); if (!f) return null; const d = JSON.parse(f.body.toString('utf8')); return d.format === 'splitbook-backup' ? d.doc : d; } };
}
function parseMultipart(req) {
  const ct = req.headers()['content-type'] || '', m = ct.match(/boundary=(.+)$/); if (!m) return null;
  const buf = req.postDataBuffer(), s = buf.toString('latin1'), parts = s.split('--' + m[1]).slice(1, -1).map(p => p.replace(/^\r\n/, '').replace(/\r\n$/, ''));
  const [metaPart, dataPart] = parts, meta = JSON.parse(Buffer.from(metaPart.slice(metaPart.indexOf('\r\n\r\n') + 4), 'latin1').toString('utf8'));
  const mime = (dataPart.match(/^Content-Type:\s*([^\r\n]+)/i) || [])[1] || 'application/octet-stream';
  return { meta, mime, body: Buffer.from(dataPart.slice(dataPart.indexOf('\r\n\r\n') + 4), 'latin1') };
}
/* Brand-new browsers see the first-run setup page; most tests want to go straight to the app. */
async function skipSetup(ctx) { await ctx.addInitScript(() => { try { if (!localStorage.getItem('sb.meta')) localStorage.setItem('sb.meta', JSON.stringify({ setup: true })); } catch {} }); }
async function newDevice(browser, appUrl, drive, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: opts.width || 390, height: opts.height || 844 }, serviceWorkers: 'block', locale: opts.locale || 'en-IN', deviceScaleFactor: 1, ...(opts.ctx || {}) });
  if (!opts.firstRun) await skipSetup(ctx);
  if (opts.riyal !== 'device') await ctx.addInitScript(v => { window.SB_RIYAL = v; }, !!opts.riyal);
  if (opts.voiceUi) await ctx.addInitScript(() => { window.SB_VOICE_BUTTON = true; });
  await ctx.addInitScript(o => {
    window.google = { accounts: { oauth2: { initTokenClient: c => ({ requestAccessToken: () => setTimeout(() => c.callback({ access_token: 't', expires_in: 3600 }), 5) }), revoke() {} } } };
    if (o.standalone) { const mm = window.matchMedia.bind(window); window.matchMedia = q => /display-mode:\s*standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : mm(q); }
  }, { standalone: !!opts.standalone });
  await ctx.route('https://accounts.google.com/**', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
  await ctx.route('**/config.js', r => r.fulfill({ body: 'window.SPLITBOOK_CONFIG={GOOGLE_CLIENT_ID:"x"}', contentType: 'text/javascript' }));
  await ctx.route('https://www.googleapis.com/**', async r => {
    const req = r.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname.endsWith('/userinfo')) return r.fulfill({ json: { email: 'a@b.c', name: 'Asha K', given_name: 'Asha' } });
    if (m === 'GET' && u.pathname === '/drive/v3/files') { const q = decodeURIComponent(u.searchParams.get('q') || ''), name = (q.match(/name='([^']+)'/) || [])[1], part = (q.match(/name contains '([^']+)'/) || [])[1]; return r.fulfill({ json: { files: [...drive.files.values()].filter(f => (name === undefined || f.name === name) && (part === undefined || f.name.includes(part))).map(f => ({ id: f.id, name: f.name, size: String(f.body.length), modifiedTime: new Date(f.modified || Date.now()).toISOString(), appProperties: f.props || {} })) } }); }
    if (m === 'DELETE' && /^\/drive\/v3\/files\/[^/]+$/.test(u.pathname)) { if (drive.failDelete) return r.fulfill({ status: 500, body: '' }); return drive.files.delete(u.pathname.split('/').pop()) ? r.fulfill({ status: 204, body: '' }) : r.fulfill({ status: 404, body: '' }); }
    if (m === 'GET' && /^\/drive\/v3\/files\/[^/]+$/.test(u.pathname)) {      // content (alt=media) or metadata
      const f = drive.files.get(u.pathname.split('/').pop()); if (!f) return r.fulfill({ status: 404, body: '' });
      if (u.searchParams.get('alt') !== 'media') return r.fulfill({ json: { version: String(f.version), size: String(f.body.length) } });
      drive.downloads++; return r.fulfill({ status: 200, contentType: f.mime, body: f.body });
    }
    if (m === 'POST' && u.pathname === '/upload/drive/v3/files') { const p = parseMultipart(req), id = drive.nextId(); drive.uploads++; drive.files.set(id, { id, name: p.meta.name, mime: p.mime, body: p.body, version: 1, props: p.meta.appProperties, modified: Date.now() }); return r.fulfill({ json: { id, version: '1' } }); }
    if (m === 'PATCH' && u.pathname.startsWith('/upload/drive/v3/files/')) { const f = drive.files.get(u.pathname.split('/').pop()); if (f) { drive.uploads++; if (u.searchParams.get('uploadType') === 'multipart') { const p = parseMultipart(req); f.body = p.body; if (p.meta.appProperties) f.props = p.meta.appProperties; } else f.body = req.postDataBuffer(); f.version++; f.modified = Date.now(); } return r.fulfill({ json: { id: f && f.id, version: f && String(f.version) } }); }
    return r.fulfill({ status: 404, body: '' });
  });
  /* the price services are faked: `drive.prices` holds what they answer; without it they are unreachable */
  await ctx.route(/https:\/\/(api\.(gold-api\.com|mfapi\.in)|www\.alphavantage\.co)\//, r => {
    const u = new URL(r.request().url()), P = drive.prices; drive.asked = [...(drive.asked || []), u.pathname + u.search];
    if (!P) return r.abort();
    const json = body => r.fulfill({ json: body, headers: { 'Access-Control-Allow-Origin': '*' } });
    if (u.hostname === 'www.alphavantage.co') {                     // share prices: need the right key, answer with what drive.prices.stocks holds
      const S = P.stocks || {}, fn = u.searchParams.get('function'), sym = u.searchParams.get('symbol');
      if (u.searchParams.get('apikey') !== S.key) return json({ Information: 'Please use a valid API key.' });
      if (fn === 'SYMBOL_SEARCH') return json({ bestMatches: (S.search || []).map(m => ({ '1. symbol': m.symbol, '2. name': m.name, '4. region': m.region, '8. currency': m.currency })) });
      const q = (S.quote || {})[sym]; return json(q ? { 'Global Quote': { '01. symbol': sym, '05. price': String(q.price), '07. latest trading day': q.day || '2026-12-04', '10. change percent': (q.change || 0) + '%' } } : { 'Global Quote': {} });
    }
    if (u.hostname === 'api.gold-api.com') { const cur = u.pathname.split('/')[3] || 'USD'; return P.gold[cur] ? json({ price: P.gold[cur], currency: cur }) : r.fulfill({ status: 404, body: '' }); }
    if (u.pathname === '/mf/search') { const words = (u.searchParams.get('q') || '').toLowerCase().split(/\s+/).filter(Boolean); return json((P.search || []).filter(f => words.every(w => f.schemeName.toLowerCase().includes(w)))); }      // like the real one: every word must be in the name
    const code = u.pathname.split('/')[2];
    if (P.history && P.history[code]) {                                                                                  // every day's price, newest first; a window of days when asked for
      const from = u.searchParams.get('startDate'), to = u.searchParams.get('endDate'), iso = x => x.date.split('-').reverse().join('-');
      return json({ data: P.history[code].filter(x => (!from || iso(x) >= from) && (!to || iso(x) <= to)) });
    }
    return P.nav[code] ? json({ data: [{ date: '27-11-2026', nav: String(P.nav[code]) }] }) : r.fulfill({ status: 404, body: '' });
  });
  const p = await ctx.newPage(); p.errors = []; p.dialogs = [];
  p.on('pageerror', e => p.errors.push(e.message)); p.on('dialog', d => { p.dialogs.push(d.message()); d.dismiss(); });
  if (opts.init) await ctx.addInitScript(opts.init);
  await p.goto(appUrl); return { ctx, p };
}
/* Signing in changes no data. `backup` and `restore` are the Backup and Restore buttons: a device saves its own file, and another device restores from it. */
async function signIn(p) { await p.evaluate(() => { S.meta.wasSignedIn = true; S.meta.user = { given_name: 'Asha', email: 'a@b.c' }; persist(); }); }
async function backup(p) { const r = await p.evaluate(() => backupNow()); if (!r.ok) throw new Error('backup failed: ' + JSON.stringify(r)); return r; }
/* What an Import does: `from`'s data merged into `to`, record by record, the newest edit winning. Two devices exchanging data both ways converge. */
async function exchange(from, to) { const doc = await from.evaluate(() => JSON.parse(JSON.stringify(S.doc))); await to.evaluate(d => importBackup(d), doc); }
/* Restores the newest backup that did not come from this device (or the one named). */
async function restore(p, deviceName) { await p.evaluate(async n => { const all = await listBackups(), f = all.find(b => n ? b.name === n : !b.mine); if (!f) throw new Error('no backup to restore'); await restoreBackup(f); }, deviceName || null); }
/* Noto Indic fonts (devDependencies) so Hindi/Bengali/Telugu/Tamil text is measured with real glyph widths, even on a bare CI runner. */
const fs = require('fs'), path = require('path');
const FONTS = [['Noto Sans Devanagari', 'devanagari'], ['Noto Sans Bengali', 'bengali'], ['Noto Sans Telugu', 'telugu'], ['Noto Sans Tamil', 'tamil']];
function indicFontCss() {
  return FONTS.map(([fam, k]) => [400, 700].map(w => { const f = path.join(__dirname, '..', 'node_modules', '@fontsource', 'noto-sans-' + k, 'files', `noto-sans-${k}-${k}-${w}-normal.woff2`);
    return `@font-face{font-family:"${fam}";font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(f).toString('base64')}) format("woff2")}`; }).join('')).join('');
}
async function addIndicFonts(page) { await page.addStyleTag({ content: indicFontCss() }); }
/* Run in the page: reports overlaps / sideways overflow inside the open sheet, picker or dialog. */
const layoutDetect = () => {
  const root = document.querySelector('.layer .sheet, .layer .dlg, .overlay .sheet, .setup'); if (!root) return ['no sheet'];
  const out = [], sr = root.getBoundingClientRect(), scroller = e => { for (let n = e.parentElement; n && n !== root; n = n.parentElement) { const o = getComputedStyle(n).overflowX; if (o === 'auto' || o === 'scroll') return true; } return false; };
  const els = [...root.querySelectorAll('input:not([type=checkbox]):not([type=file]),button,select,textarea,label.rc,.cur-row,.pc,.who label')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; });
  const stuck = e => { for (let n = e; n && n !== root; n = n.parentElement) if (getComputedStyle(n).position === 'sticky') return true; return false; };      // a sticky bar sits over what scrolls beneath it, on purpose
  const nm = e => (e.id || e.dataset.x || e.className || e.tagName).toString().slice(0, 24);
  for (const e of els) { if (scroller(e)) continue; const r = e.getBoundingClientRect(); if (r.right > sr.right + 1 || r.left < sr.left - 1) out.push('OVERFLOW ' + nm(e) + ' ' + Math.round(r.left) + '..' + Math.round(r.right)); }
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const a = els[i], c = els[j]; if (a.contains(c) || c.contains(a) || stuck(a) !== stuck(c) || a.classList.contains('rc-x') || c.classList.contains('rc-x')) continue; const x = a.getBoundingClientRect(), y = c.getBoundingClientRect();
    if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 2 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 2) out.push('OVERLAP ' + nm(a) + ' × ' + nm(c)); }
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push('PAGE scrolls sideways');
  const a = document.querySelector('#ea'); if (a && a.scrollWidth > a.clientWidth + 1) out.push('AMOUNT clipped');
  return out;
};
/* The app's own source, joined in the order the page loads it (for the checks that read the code). */
function appSource() {
  const root = path.join(__dirname, '..'), html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  return [...html.matchAll(/<script src="(src\/[^"]+)"/g)].map(m => fs.readFileSync(path.join(root, m[1]), 'utf8')).join('\n');
}
/* The made-up books some tests work on; the app itself ships no demo data. */
const addDemoData = page => page.addScriptTag({ path: path.join(__dirname, 'demo-data.js') });
/* The Add form keeps its quiet extras behind “More details”, and picks category / account from a list. */
async function more(p) { if (!(await p.$('#form .more')) && (await p.$('#form [data-x=more]'))) await p.click('[data-x=more]'); }
/* Receipts live in a small sheet opened from the paperclip. */
async function attach(p) { if (!(await p.$('.layer #rfile')) && (await p.$('#form [data-x=attach]'))) await p.click('#form [data-x=attach]'); }
async function closeAttach(p) { if (await p.$('.layer #rcsheet')) { await p.click('.layer #rcsheet [data-x=x]'); await p.waitForSelector('.layer #rcsheet', { state: 'detached' }); } }
async function pick(p, row, value) { await p.click('[data-x=' + row + ']'); await p.click('.layer .picker [data-v="' + value + '"]'); }
/* The Settings page, with one section open (account, appearance, notifications or common). */
async function openSettings(p, fold = 'common') { await p.evaluate(f => { location.hash = 'settings/' + f; route(); }, fold); await p.waitForSelector('.fold.open .fold-b'); }
/* A lend or loan's sheet keeps the rare actions in its ⋯ menu: open it and choose one (more, link, forgive, edit, del). */
const ownMenu = async (p, v) => { await p.click('#oview [data-x=menu]'); await p.click('.picker [data-v="' + v + '"]'); };
/* Type who a lend or loan is with: through "Add a new person" when the form shows the person picker. */
const ownWho = async (p, name) => { if (!await p.$('#o-name')) { await p.click('.overlay [data-x=person]'); await p.click('.picker [data-v=__new]'); } await p.fill('#o-name', name); };
module.exports = { ownWho, ownMenu, exchange, backup, restore, openSettings, more, pick, attach, closeAttach, makeDrive, newDevice, signIn, addIndicFonts, layoutDetect, skipSetup, appSource, addDemoData };
