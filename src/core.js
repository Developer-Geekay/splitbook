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
const LOC = () => LANG === 'en' ? (navigator.language || 'en-IN') : langInfo()[3] + '-u-nu-latn';   // Latin digits, Indian digit grouping
const LOCN = () => LANG === 'mr' ? 'hi-IN-u-nu-latn' : LOC();                                       // numbers: Marathi's own data lacks lakh grouping
const COLL = ['people', 'books', 'accounts', 'entries'];
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'JPY', 'SGD', 'AED', 'CHF', 'CNY', 'BRL', 'ZAR', 'MXN'];
const SCOPE = 'openid email profile https://www.googleapis.com/auth/drive.appdata';
const FILE_NAME = 'splitbook-data.json';

/* money: stored as integer minor units, decimals depend on currency */
const digits = cur => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits; } catch { return 2; } };
const factor = cur => 10 ** digits(cur);
const fmt = (c, cur) => { try { return new Intl.NumberFormat(LOCN(), { style: 'currency', currency: cur }).format(c / factor(cur)); } catch { return (c / 100).toFixed(2) + ' ' + cur; } };
const decSep = () => { try { return new Intl.NumberFormat(LOCN()).formatToParts(1.5).find(p => p.type === 'decimal').value === ',' ? ',' : '.'; } catch { return '.'; } };
/* "1,000", "1,25,000", "1,250.50", "1.250,50" and "12,5" all mean what the typist meant. With both marks, the last one is the decimal mark;
   a repeated mark is grouping; a single mark followed by exactly three digits is grouping unless it is this locale's decimal mark. */
function toNumber(str) {
  let s = String(str ?? '').replace(/[\p{L}\p{M}]+\./gu, '').replace(/[^\d.,\-]/g, '');      // drop "Rs." / "रु." before looking at dots
  const dot = s.lastIndexOf('.'), comma = s.lastIndexOf(','); let dec = '';
  if (dot >= 0 && comma >= 0) dec = dot > comma ? '.' : ',';
  else if (dot >= 0 || comma >= 0) {
    const c = dot >= 0 ? '.' : ',', parts = s.split(c);
    if (parts.length === 2 && !(c !== decSep() && /^-?[1-9]\d{0,2}$/.test(parts[0]) && parts[1].length === 3)) dec = c;
  }
  if (dec) { const i = s.lastIndexOf(dec); s = s.slice(0, i).replace(/[.,]/g, '') + '.' + s.slice(i + 1); } else s = s.replace(/[.,]/g, '');
  const n = parseFloat(s); return isFinite(n) ? n : NaN;
}
const parseMoney = (str, cur) => { const n = toNumber(str); return isFinite(n) ? Math.round(n * factor(cur)) : 0; };
const toInput = (c, cur) => (c / factor(cur)).toFixed(digits(cur)).replace('.', decSep());   // must read back through parseMoney unchanged
