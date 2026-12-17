/* Guessing a category from what was typed. Words you have already sorted come first (kept with your settings, so they follow you
   through Drive); after that a built-in list of common names and words. Nothing here leaves the device. */
const CAT_WORDS = [                                   // first match wins, so the specific ones come before the general ones
  ['🏦', 'emi|instalment|installment'],
  ['🔁', 'netflix|spotify|hotstar|prime video|amazon prime|youtube premium|icloud|google one|apple music|sonyliv|zee5|jiocinema|subscription|membership'],
  ['⛽', 'petrol|diesel|fuel|cng|bpcl|hpcl|iocl|indian oil|bharat petroleum|hindustan petroleum'],
  ['📱', 'airtel|jio|vodafone|vi prepaid|bsnl|recharge|prepaid|postpaid|broadband|wifi|wi-fi|internet|fibernet|act fibernet'],
  ['🔌', 'electricity|bescom|tneb|msedcl|tata power|water bill|lpg|gas cylinder|cylinder|piped gas|igl|mgl|power bill'],
  ['🔑', 'rent|landlord|nobroker|society maintenance|house maintenance'],
  ['🛡️', 'insurance|premium|lic|policy|star health|term plan'],
  ['💊', 'pharmacy|medicine|medicines|medical store|chemist|1mg|pharmeasy|netmeds|tablets'],
  ['🏥', 'doctor|hospital|clinic|consultation|diagnostic|lab test|dentist|dental|apollo|checkup|check-up|surgery'],
  ['🏋️', 'gym|fitness|cult\\.fit|cultfit|yoga|trainer|zumba'],
  ['🎓', 'school|college|tuition|course|udemy|coursera|books|stationery|exam|coaching|byju|unacademy|university|admission'],
  ['👶', 'baby|kids|diaper|toys|daycare|creche|crèche'],
  ['🐾', 'pet|vet|dog food|cat food|petfood|grooming dog'],
  ['💇', 'salon|haircut|spa|parlour|parlor|grooming|beauty|cosmetics|barber|makeup'],
  ['👕', 'clothes|clothing|shirt|jeans|tshirt|t-shirt|shoes|footwear|fashion|tailor|garment|saree|kurta'],
  ['☕', 'coffee|starbucks|chai|tea|cafe|café|ccd|barista|snack|snacks|bakery|ice cream'],
  ['🍺', 'beer|wine|whisky|whiskey|liquor|brewery|pub|bar tab|cocktail'],
  ['🍽️', 'swiggy|zomato|restaurant|dining|dinner|lunch|breakfast|biryani|pizza|burger|kfc|mcdonald|mcdonalds|dominos|domino|subway|meal|thali|eatery|tiffin|canteen|food|eat out|dineout'],
  ['🛒', 'grocery|groceries|bigbasket|blinkit|zepto|instamart|dmart|d-mart|vegetables|veggies|milk|fruits|kirana|supermarket|reliance fresh|nature basket|provisions'],
  ['🚗', 'uber|ola|rapido|metro|bus|cab|taxi|auto|rickshaw|parking|toll|fastag|namma yatri|redbus'],
  ['✈️', 'flight|airline|indigo|vistara|air india|makemytrip|goibibo|irctc|train ticket|hotel|airbnb|oyo|resort|holiday|trip|visa|cleartrip|booking\\.com'],
  ['🎬', 'movie|cinema|pvr|inox|bookmyshow|concert|gaming|steam|playstation|xbox|party|club|event|tickets'],
  ['🛍️', 'amazon|flipkart|myntra|ajio|meesho|nykaa|shopping|mall|croma|decathlon|order'],
  ['🔧', 'repair|repairs|mechanic|garage|plumber|electrician|servicing|service centre|service center|carpenter'],
  ['🏛️', 'tax|gst|itr|tds|challan|property tax|fine|penalty|stamp duty'],
  ['💝', 'donation|donate|charity|temple|church|mosque|ngo|hundi'],
  ['🎁', 'gift|present|birthday|wedding|anniversary'],
  ['🏠', 'furniture|household|cleaning|maid|cook|ikea|pepperfry|urban company|decor|curtain|mattress'],
  ['💳', 'bank charges|annual fee|atm fee|sms charges|convenience fee|processing fee|late fee|card fee'],
  ['💡', 'bill|bills|dth|tata play|tatasky|municipal'],
];
const INCOME_WORDS = [
  ['💼', 'salary|payroll|stipend|wages'],
  ['🎉', 'bonus|incentive|award'],
  ['💻', 'freelance|client|invoice|consulting|project payment'],
  ['🏘️', 'rent received|tenant|rental income'],
  ['🪙', 'interest|int\\.pd|fd interest|savings interest'],
  ['📈', 'dividend|mutual fund|redemption|returns|profit|capital gain'],
  ['🏷️', 'cashback|reward points|rewards'],
  ['↩️', 'refund|reversal|returned|chargeback'],
  ['👛', 'allowance|pocket money|pension'],
  ['🎁', 'gift'],
];
const catPatterns = rows => rows.map(([c, w]) => [c, new RegExp('(?:^|[^\\p{L}\\p{N}])(?:' + w + ')(?![\\p{L}\\p{N}])', 'iu')]);
const CAT_RE = catPatterns(CAT_WORDS), INCOME_RE = catPatterns(INCOME_WORDS);
/* The first two words of a description, without numbers or punctuation: "Sri Balaji Tiffin 450" and "sri balaji, tiffin" are one place. */
function merchantKey(desc) {
  const w = String(desc || '').toLowerCase().replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(x => x.length >= 3).slice(0, 2).join(' ');
  if (!w) return '';
  let h = 5381; for (const ch of w) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0;
  return 'cat:' + h.toString(36) + w.length;
}
function rememberedCat(desc) {
  const k = merchantKey(desc), r = k && S.doc.prefs && S.doc.prefs[k];
  return r && !r.deleted ? r.value : '';
}
function rememberCat(desc, cat) { const k = merchantKey(desc); if (k && cat) put('prefs', { id: k, value: cat, createdAt: now() }); }
/* → { cat, learned } or null */
function guessCat(desc, type) {
  const text = String(desc || '').trim(); if (text.length < 3) return null;
  const list = type === 'income' ? INCOME_CATS : CATS, mem = rememberedCat(text);
  if (mem && list.some(([c]) => c === mem)) return { cat: mem, learned: true };
  for (const [c, re] of type === 'income' ? INCOME_RE : CAT_RE) if (re.test(text)) return { cat: c, learned: false };
  return null;
}
/* Entries left as Other (typed before, or imported from a statement) that a guess can name. Returns what would change. */
function uncategorised() {
  const out = [];
  for (const e of bookEntries(PERSONAL_ID)) {
    if (e.deleted || e.type === 'transfer' || e.with || e.owe || e.sub) continue;
    if (e.type === 'expense' ? e.cat !== '🧾' : e.type === 'income' ? e.cat !== '➕' && e.cat !== '💼' : true) continue;
    const g = guessCat(e.desc, e.type);
    if (g && g.cat !== e.cat) out.push({ e, cat: g.cat });
  }
  return out;
}
function sortUncategorised() {
  const list = uncategorised(); if (!list.length) return toast(T('Nothing to sort'));
  const before = list.map(x => ({ ...x.e }));
  batchPuts(() => list.forEach(x => put('entries', { ...x.e, cat: x.cat })));
  toast(Tn(list.length, '{n} entry sorted', '{n} entries sorted'), () => { batchPuts(() => before.forEach(e => put('entries', e))); toast(T('Restored')); });
}
