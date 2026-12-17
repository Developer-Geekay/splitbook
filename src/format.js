/* SplitBook – Categories, avatars and date helpers. */
'use strict';

/* ───────────────────────── UI: helpers ───────────────────────── */
const HUES = [252, 199, 152, 24, 340, 45, 175, 290];
const hueOf = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return HUES[h % HUES.length]; };
const initials = n => (String(n).trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2) || '?').toUpperCase();
const avatar = (id, cls = '') => { const p = person(id); return `<span class="av ${cls}" style="--h:${hueOf(id)}">${esc(initials(p ? p.name : '?'))}</span>`; };
const avStack = ids => `<span class="avs">${ids.slice(0, 4).map(i => avatar(i, 'xs')).join('')}${ids.length > 4 ? `<span class="av xs more">+${ids.length - 4}</span>` : ''}</span>`;
const CATS = [['🧾', 'Other'], ['🍽️', 'Food'], ['🛒', 'Groceries'], ['🚗', 'Transport'], ['🏠', 'Home'], ['🎬', 'Fun'], ['✈️', 'Travel'], ['💡', 'Bills'], ['🎁', 'Gift'], ['🏥', 'Health'], ['🔁', 'Subscription'], ['💸', 'Loan'], ['🏦', 'EMI'], ['🔑', 'Rent'], ['🔌', 'Utilities'], ['📱', 'Phone & internet'], ['⛽', 'Fuel'], ['☕', 'Coffee & snacks'], ['🍺', 'Drinks'], ['🛍️', 'Shopping'], ['👕', 'Clothing'], ['💇', 'Personal care'], ['💊', 'Medicine'], ['🏋️', 'Fitness'], ['🎓', 'Education'], ['👶', 'Kids'], ['🐾', 'Pets'], ['🛡️', 'Insurance'], ['🏛️', 'Tax'], ['🔧', 'Repairs'], ['💝', 'Donation'], ['💳', 'Bank charges']];
const INCOME_CATS = [['💼', 'Salary'], ['💻', 'Freelance'], ['📈', 'Investing'], ['🎁', 'Gift'], ['↩️', 'Refund'], ['🪙', 'Interest'], ['🎉', 'Bonus'], ['🏘️', 'Rent received'], ['🏷️', 'Cashback'], ['👛', 'Allowance'], ['➕', 'Other']];
const catName = c => { const r = CATS.concat(INCOME_CATS).find(([k]) => k === c); return r ? T(r[1]) : ''; };
const ymd = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
const isoDay = d => ymd(new Date(d));
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00') - new Date(a + 'T00:00')) / 864e5);
const fullDate = d => new Date(d + 'T00:00').toLocaleDateString(LOC(), { day: 'numeric', month: 'short', year: 'numeric' });
const shortDate = fullDate;                             // every date says its year, so one year's entry is never taken for another's
const dayLabel = d => {
  if (d === isoDay(Date.now())) return T('Today');
  if (d === isoDay(Date.now() - 864e5)) return T('Yesterday');
  return new Date(d + 'T00:00').toLocaleDateString(LOC(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};
