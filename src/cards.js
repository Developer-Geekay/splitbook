/* ───────────────────────── Home: one balance card per currency ─────────────────────────
   Wide screens: a slider that shows as many cards side by side as fit, at most three (CSS container queries).
   Phones: the cards are stacked like a deck; swipe the top one away to see the next.
   Settings → Appearance → Home cards chooses which currency comes first. */

const CARD_MAX = 3;                                      // columns on a wide screen
let cardShift = 0;                                       // how far the deck has been turned since the page was opened

/* The currencies in the order they are shown: the saved order first, then any the saved order does not know. */
function cardOrder() {
  const all = currencies(), saved = Array.isArray(S.meta.cardOrder) ? S.meta.cardOrder.filter(c => all.includes(c)) : [];
  return [...saved, ...all.filter(c => !saved.includes(c))];
}
function setCardOrder(list) { S.meta.cardOrder = list; cardShift = 0; persist(); render(); }

/* What makes up the balance, account by account: banks first, then cards, cash and deposits. Accounts at zero are left out. */
const BANK_ORDER = ['bank', 'card', 'cash', 'deposit'];
function bankRows(cur) {
  const bal = accountBalances(), rank = a => { const i = BANK_ORDER.indexOf(a.type); return i < 0 ? 9 : i; };
  const list = accountList().filter(a => a.currency === cur && bal[a.id] && !isClosed(a)).sort((a, b) => rank(a) - rank(b));
  if (list.length < 2) return '';
  return `<div class="bank-rows">${list.map(a => `<div class="bank-row"><span>${esc(accountName(a))}</span><b class="${bal[a.id] < 0 ? 'neg' : ''}">${money(bal[a.id], cur)}</b></div>`).join('')}</div>`;
}
function balanceCard(cur, pos, many) {
  const ym = isoDay(Date.now()).slice(0, 7), st = monthStats(PERSONAL_ID, ym, cur), bal = balanceOf(cur);
  return `<section class="hero cardc" data-cur="${esc(cur)}" data-pos="${pos}" ${many ? `aria-label="${esc(cur)}"` : ''}>
    <div class="hero-l">${eT('Balance')}${many ? `<span class="hero-cur">${esc(cur)}</span>` : ''}</div>
    <div class="hero-n ${bal < 0 ? 'neg' : ''}">${money(bal, cur)}</div>
    <div class="hero-s">${new Date().toLocaleDateString(LOC(), { month: 'long', year: 'numeric' })}</div>
    ${bankRows(cur)}
    <div class="hero-row"><div><span class="dot pos"></span>${eT('Income')}<b>${fmt(st.inc, cur)}</b></div><div><span class="dot neg"></span>${eT('Spent')}<b>${fmt(st.exp, cur)}</b></div></div></section>`;
}

function homeCards() {
  const order = cardOrder(), n = order.length, many = n > 1, shift = n ? cardShift % n : 0;
  const cards = order.map((c, i) => balanceCard(c, ((i - shift) % n + n) % n, many)).join('');
  if (!many) return `<div class="cardrail one">${cards}</div>`;
  const dots = order.map((c, i) => `<button class="${i === shift ? 'on' : ''}" data-act="card-go" data-v="${i}" aria-label="${esc(c)}" aria-current="${i === shift}"></button>`).join('');
  return `<div class="cardrail" data-n="${n}"><div class="cards" role="group" aria-label="${eT('Home cards')}">${cards}</div>
    <div class="card-nav"><button class="iconbtn card-arrow" data-act="card-prev" aria-label="${eT('Previous')}">${icon('back')}</button><div class="card-dots">${dots}</div><button class="iconbtn card-arrow" data-act="card-next" aria-label="${eT('Next')}">${icon('next')}</button></div></div>`;
}

const deckMode = () => window.matchMedia('(max-width: 639px)').matches;

/* Which card is on top (phone) or first in view (slider), and the dots that show it. */
function paintCards(rail) {
  const cards = [...rail.querySelectorAll('.cardc')], n = cards.length; if (n < 2) return;
  const shift = cardShift % n;
  cards.forEach((c, i) => { c.dataset.pos = ((i - shift) % n + n) % n; c.style.transform = ''; c.style.transition = ''; });
  let on = shift;
  if (!deckMode()) { const box = rail.querySelector('.cards'), w = cards[0].offsetWidth + 14; on = Math.min(n - 1, Math.round(box.scrollLeft / w)); }
  rail.querySelectorAll('.card-dots button').forEach((d, i) => { d.classList.toggle('on', i === on); d.setAttribute('aria-current', String(i === on)); });
}

/* Turn the deck, or slide the rail, to show card i (or the next / previous one). */
function cardGo(rail, i, step) {
  const n = +rail.dataset.n, cards = rail.querySelector('.cards');
  if (deckMode()) { cardShift = i !== null ? i : cardShift + step; cardShift = ((cardShift % n) + n) % n; paintCards(rail); return; }
  const w = cards.querySelector('.cardc').offsetWidth + 14;
  if (i !== null) cards.scrollTo({ left: i * w, behavior: 'smooth' });
  else cards.scrollBy({ left: step * w, behavior: 'smooth' });
}

/* Swiping the top card of the deck: it follows the finger, and flies off to the back when let go far enough. */
(function swipeDeck() {
  let g = null;
  document.addEventListener('pointerdown', e => {
    const card = e.target.closest && e.target.closest('.cardc[data-pos="0"]'), rail = card && card.closest('.cardrail');
    if (!card || !rail || !rail.dataset.n || !deckMode() || e.pointerType === 'mouse' && e.button !== 0) return;
    g = { card, rail, x: e.clientX, y: e.clientY, dx: 0, live: false, id: e.pointerId, t: Date.now() };
  });
  document.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.live) { if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { g = null; return; } if (Math.abs(dx) < 8) return; g.live = true; try { g.card.setPointerCapture(e.pointerId); } catch {} }
    g.dx = dx; g.card.style.transition = 'none'; g.card.style.transform = `translateX(${dx}px) rotate(${dx / 28}deg)`;
  });
  const end = e => {
    if (!g || e.pointerId !== g.id) return;
    const { card, rail, dx, t } = g; g = null; if (!card.style.transform) return;
    const fast = Math.abs(dx) / Math.max(1, Date.now() - t) > .5;
    if (Math.abs(dx) < 70 && !fast) { card.style.transition = 'transform .18s ease'; card.style.transform = ''; return; }
    const out = (dx > 0 ? 1 : -1) * (card.offsetWidth + 40);
    card.style.transition = 'transform .2s ease, opacity .2s ease'; card.style.transform = `translateX(${out}px) rotate(${out / 28}deg)`; card.style.opacity = '0';
    setTimeout(() => { card.style.opacity = ''; cardShift += dx < 0 ? 1 : -1; const n = +rail.dataset.n; cardShift = ((cardShift % n) + n) % n; paintCards(rail); }, 200);
  };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
})();

/* The dots follow the slider when it is scrolled by hand. */
document.addEventListener('scroll', e => { const box = e.target.classList && e.target.classList.contains('cards') ? e.target : null; if (box && !deckMode()) paintCards(box.closest('.cardrail')); }, true);

/* Settings → Appearance → Home cards: put the currencies in the order the cards should appear; the first is on top. */
function cardsSheet() {
  const o = openSheet('<div id="cview"></div>'), root = $('#cview', o); let list = cardOrder();
  const draw = () => {
    root.innerHTML = `<div class="sh-head"><h2>${eT('Home cards')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <p class="note">${eT('The first card is the one on top on a phone, and the first one in view on a wide screen.')}</p>
      <div class="il">${list.map((c, i) => `<div class="ir"><span class="t"><b>${esc(c)}</b><small>${money(balanceOf(c), c)}${i === 0 ? ' · ' + eT('On top') : ''}</small></span>
        <button class="bt sq mv-up" data-x="up" data-v="${i}" ${i === 0 ? 'disabled' : ''} aria-label="${esc(T('Move up'))}: ${esc(c)}">${icon('back')}</button>
        <button class="bt sq mv-down" data-x="down" data-v="${i}" ${i === list.length - 1 ? 'disabled' : ''} aria-label="${esc(T('Move down'))}: ${esc(c)}">${icon('next')}</button></div>`).join('')}</div>`;
  };
  draw();
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x, i = +t.dataset.v;
    if (x === 'close') return closeSheet();
    if ((x === 'up' && i > 0) || (x === 'down' && i < list.length - 1)) { const j = x === 'up' ? i - 1 : i + 1; [list[i], list[j]] = [list[j], list[i]]; setCardOrder([...list]); draw(); }
  });
}
