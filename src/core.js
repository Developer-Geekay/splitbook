/* SplitBook – Small helpers, languages and money formatting/parsing. */
'use strict';

/* ───────────────────────── helpers ───────────────────────── */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const now = () => Date.now();
const jget = (k, d) => {
  let raw = null;
  try { raw = localStorage.getItem(k); return JSON.parse(raw) ?? d; }
  catch { if (raw !== null) try { localStorage.setItem(k + '.corrupt', raw); } catch {} return d; }   // keep a copy before it is overwritten
};
const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { console.warn('storage', e); return false; } };
/* ───────────────────────── languages ─────────────────────────
   Strings are keyed by their English text. i18n.js holds the translations; a missing key simply shows English.
   T = plain text · eT = HTML-escaped text · hT = HTML (caller escapes every value passed in) · Tn = singular/plural. */
const LANGS = [['en', 'English', 'English', 'en-IN'], ['hi', 'हिन्दी', 'Hindi', 'hi-IN'], ['bn', 'বাংলা', 'Bengali', 'bn-IN'], ['mr', 'मराठी', 'Marathi', 'mr-IN'], ['te', 'తెలుగు', 'Telugu', 'te-IN'], ['ta', 'தமிழ்', 'Tamil', 'ta-IN']];
let LANG = 'en';
const langInfo = () => LANGS.find(l => l[0] === LANG) || LANGS[0];
const detectLang = () => { const w = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']).map(x => String(x).slice(0, 2).toLowerCase()); return w.find(x => LANGS.some(l => l[0] === x)) || 'en'; };
function T(k, v) { const d = LANG !== 'en' && window.I18N && window.I18N[LANG]; const s = (d && d[k]) || k; return v ? s.replace(/\{(\w+)\}/g, (m, n) => (n in v ? v[n] : m)) : s; }
const eT = (k, v) => esc(T(k, v)), hT = T, Tn = (n, one, many, v) => T(n === 1 ? one : many, { ...v, n });
const LOC = () => LANG === 'en' ? 'en-IN' : langInfo()[3] + '-u-nu-latn';   // dates: the app's language, never the device's
const COLL = ['people', 'books', 'accounts', 'entries', 'subs', 'policies', 'assets', 'prefs', 'reminders'];          // prefs: settings that follow you (the price key), one record each, newest wins
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'JPY', 'SGD', 'AED', 'CHF', 'CNY', 'BRL', 'ZAR', 'MXN'];
const SCOPE = 'openid email profile https://www.googleapis.com/auth/drive.appdata';
const FILE_NAME = 'splitbook-data.json';

let erasing = false;                       // set while everything is being erased: nothing may be saved or synced then

/* Accent colour, chosen per device. */
const ACCENTS = ['indigo', 'blue', 'teal', 'green', 'orange', 'pink', 'graphite'];
const ACCENT_BAR = { indigo: '#4f46e5', blue: '#1d4ed8', teal: '#0f766e', green: '#15803d', orange: '#c2410c', pink: '#be185d', graphite: '#374151' };     // the browser's own bar

/* money: stored as integer minor units, decimals depend on currency */
const digits = cur => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits; } catch { return 2; } };
const factor = cur => 10 ** digits(cur);
/* Money reads the same on every device and in every language: Latin digits, "." before the decimals, lakh grouping for
   rupee-style currencies and thousands for the rest. Only a few get a symbol; devices disagree about the others (some draw
   a new or missing sign), so those show their code. */
const SYMBOLS = { INR: '₹', USD: '$', EUR: '€', GBP: '£', JPY: '¥' };
const LAKH = ['INR', 'PKR', 'BDT', 'NPR'];
/* The Saudi riyal has its own sign since 2025 (U+20C1). Fonts are still catching up, so it is used where the device can
   draw it, and the code is shown where it would be an empty box. */
const RIYAL = '\u20c1';
let riyalSeen = null;
function riyalDrawn() {
  if (window.SB_RIYAL !== undefined) return !!window.SB_RIYAL;          // set by tests
  if (riyalSeen !== null) return riyalSeen;
  try {
    const picture = ch => { const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d'); x.font = '32px ' + getComputedStyle(document.body).fontFamily; x.textBaseline = 'top'; x.fillText(ch, 4, 4); return c.toDataURL(); };
    const sign = picture(RIYAL);
    riyalSeen = sign !== picture('\u20cf') && sign !== picture(' ');       // U+20CF is unassigned: that is what "missing" looks like
  } catch { riyalSeen = false; }
  return riyalSeen;
}
const symbol = cur => cur === 'SAR' ? (riyalDrawn() ? RIYAL : cur) : SYMBOLS[cur] || cur;
const curTitle = cur => symbol(cur) === cur ? cur : symbol(cur) + ' ' + cur;
const fmt = (c, cur) => {
  const d = digits(cur), n = new Intl.NumberFormat(LAKH.includes(cur) ? 'en-IN' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Math.abs(c) / factor(cur));
  return (c < 0 ? '-' : '') + symbol(cur) + (SYMBOLS[cur] ? '' : '\u00a0') + n;      // the riyal sign and codes stand apart from the number
};
/* "1,000", "1,25,000", "1,250.50", "1.250,50" and "12,5" all mean what the typist meant, on any device. With both marks, the last one
   is the decimal mark; a repeated mark is grouping; a single mark before exactly three digits groups thousands — always for ",",
   and for "." in a currency that cannot have three decimals. */
function toNumber(str, places) {
  let s = String(str ?? '').replace(/[\p{L}\p{M}]+\./gu, '').replace(/[^\d.,\-]/g, '');      // drop "Rs." / "रु." before looking at dots
  const dot = s.lastIndexOf('.'), comma = s.lastIndexOf(','); let dec = '';
  if (dot >= 0 && comma >= 0) dec = dot > comma ? '.' : ',';
  else if (dot >= 0 || comma >= 0) {
    const c = dot >= 0 ? '.' : ',', parts = s.split(c);
    if (parts.length === 2 && !(/^-?[1-9]\d{0,2}$/.test(parts[0]) && parts[1].length === 3 && (c === ',' || places < 3))) dec = c;
  }
  if (dec) { const i = s.lastIndexOf(dec); s = s.slice(0, i).replace(/[.,]/g, '') + '.' + s.slice(i + 1); } else s = s.replace(/[.,]/g, '');
  const n = parseFloat(s); return isFinite(n) ? n : NaN;
}
const parseMoney = (str, cur) => { const n = toNumber(str, digits(cur)); return isFinite(n) ? Math.round(n * factor(cur)) : 0; };
const toInput = (c, cur) => (c / factor(cur)).toFixed(digits(cur));   // must read back through parseMoney unchanged
