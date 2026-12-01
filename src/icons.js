/* SplitBook – One line-icon set for the whole interface, so nothing depends on how a device draws emoji. */
'use strict';

const ICON_PATHS = {
  home: '<path d="M4 11.5 12 4l8 7.5"/><path d="M6 10v10h12V10"/>',
  list: '<path d="M9 7h11M9 12h11M9 17h11"/><path d="M4.5 7h.01M4.5 12h.01M4.5 17h.01"/>',
  wallet: '<rect x="3.5" y="6" width="17" height="14" rx="3"/><path d="M3.5 10h17M16 15h1"/>',
  chart: '<path d="M4 20h16"/><path d="M7 16v-5M12 16V6M17 16v-8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/><circle cx="12" cy="12" r="6.6"/>',
  back: '<path d="M14.5 5 8 12l6.5 7"/>',
  next: '<path d="M9.5 5 16 12l-6.5 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="M5 12.5 10 17l9-10"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
  edit: '<path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z"/><path d="m14 6.5 3.5 3.5"/>',
  camera: '<rect x="3.5" y="7" width="17" height="13" rx="3"/><path d="M8.5 7 10 4.5h4L15.5 7"/><circle cx="12" cy="13.5" r="3.2"/>',
  file: '<path d="M6 3.5h8L18.5 8v12.5H6z"/><path d="M14 3.5V8h4.5"/>',
  clip: '<path d="m8 12.5 6-6a3 3 0 0 1 4.2 4.2l-7.5 7.5a4.6 4.6 0 0 1-6.5-6.5l7-7"/>',
  cloud: '<path d="M7 18h10.5a3.8 3.8 0 0 0 .4-7.6A6 6 0 0 0 6.3 9.6 4.3 4.3 0 0 0 7 18z"/>',
  bank: '<path d="M4 9.5 12 4l8 5.5z"/><path d="M6.5 10v7M12 10v7M17.5 10v7M4 20h16"/>',
  cash: '<rect x="3" y="6.5" width="18" height="11" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6.5 12h.01M17.5 12h.01"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h4"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  transfer: '<path d="M4 8.5h14M14.5 5 18 8.5 14.5 12"/><path d="M20 15.5H6M9.5 12 6 15.5 9.5 19"/>',
  receipt: '<path d="M6 3.5h12v17l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5z"/><path d="M9 8h6M9 12h6"/>',
  food: '<path d="M7 3v7a2 2 0 0 0 4 0V3M9 12v9"/><path d="M17 3c-2 1.5-3 4-3 8h3v10"/>',
  cart: '<path d="M3 4h2.5l2.2 11h10.1L20 8H7"/><circle cx="9.5" cy="19.5" r="1.4"/><circle cx="16.5" cy="19.5" r="1.4"/>',
  car: '<path d="M4 16v-4l2-5.5h12L20 12v4z"/><path d="M4 12h16M7 16v2.5M17 16v2.5"/>',
  film: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M8 5v14M16 5v14M3.5 12H8M16 12h4.5"/>',
  plane: '<path d="M12 3c.9 0 1.500.9 1.500 2.300V9.500l7 4.500v2L13.500 13.500v4.500l2.500 2V21l-4-1-4 1v-1l2.500-2v-4.500L3.500 16v-2l7-4.500V5.300C10.500 3.900 11.100 3 12 3z"/>',
  bulb: '<path d="M9 17h6M10 20.500h4"/><path d="M9 14.500a6 6 0 1 1 6 0V17H9z"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1.500"/><path d="M4 13h16M12 9v11"/><path d="M12 9C7 9 7 4 10 4.500c1.500.5 2 2.500 2 4.500zm0 0c5 0 5-5 2-4.500-1.500.5-2 2.500-2 4.500z"/>',
  health: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/>',
  repeat: '<path d="M5 11a6 6 0 0 1 6-6h7M15 2l3 3-3 3"/><path d="M19 13a6 6 0 0 1-6 6H6M9 22l-3-3 3-3"/>',
  loan: '<circle cx="12" cy="12" r="8.500"/><path d="M15 9c-.5-1-1.500-1.500-3-1.500-1.700 0-3 .8-3 2.200 0 3.100 6 1.500 6 4.600 0 1.400-1.300 2.200-3 2.200-1.500 0-2.700-.7-3.100-1.800M12 5.800v1.700M12 16.500v1.700"/>',
  briefcase: '<rect x="3.500" y="8" width="17" height="12" rx="2.500"/><path d="M9 8V5h6v3M3.500 13h17"/>',
  laptop: '<rect x="5" y="5" width="14" height="10" rx="1.500"/><path d="M3 19h18l-2-4H5z"/>',
  trend: '<path d="M3.500 17l5-5.500 4 3.500 7.500-8.500"/><path d="M15 6.500h5v5"/>',
  trenddown: '<path d="M3.500 7l5 5.500 4-3.500 7.500 8.500"/><path d="M15 17.500h5v-5"/>',
  refund: '<path d="M9 6 4.500 10.500 9 15"/><path d="M4.500 10.500H14a5.500 5.500 0 0 1 0 11h-3"/>',
  settle: '<circle cx="12" cy="12" r="8.500"/><path d="m8 12.500 3 3 5-6"/>',
  alert: '<path d="M12 4 21 19.500H3z"/><path d="M12 10v4M12 17h.01"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>',
  bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.600 2H4.400z"/><path d="M10 21a2.200 2.200 0 0 0 4 0"/>',
  trend: '<path d="M4 17l5.500-6 4 3.500L20 7"/><path d="M14.500 7H20v5.500"/>',
  refresh: '<path d="M19.500 9A8 8 0 0 0 5 8M4.500 15A8 8 0 0 0 19 16"/><path d="M5 3.500V8h4.500M19 20.500V16h-4.500"/>',
  book: '<path d="M5 5.500A2.500 2.500 0 0 1 7.500 3H19v15H7.500A2.500 2.500 0 0 0 5 20.500z"/><path d="M5 20.500A2.500 2.500 0 0 0 7.500 21H19v-3"/>',
};
const icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON_PATHS[name] || ICON_PATHS.receipt}</svg>`;

/* Records keep their emoji (older versions and backups use them); on screen the matching icon is drawn instead.
   Anything without a match, such as the symbol someone picked for a book, is shown as it is. */
const EMOJI_ICONS = {
  '🧾': 'receipt', '🍽️': 'food', '🛒': 'cart', '🚗': 'car', '🏠': 'home', '🎬': 'film', '✈️': 'plane', '💡': 'bulb', '🎁': 'gift', '🏥': 'health',
  '🔁': 'repeat', '💸': 'loan', '💼': 'briefcase', '💻': 'laptop', '📈': 'trend', '↩️': 'refund', '➕': 'plus', '🤝': 'settle',
  '✅': 'check', '⚠️': 'alert', '🔴': 'alert', '📉': 'trenddown', '💳': 'card', '🔍': 'search', '📎': 'clip',
};
const glyph = emoji => (EMOJI_ICONS[emoji] ? icon(EMOJI_ICONS[emoji]) : esc(emoji));
