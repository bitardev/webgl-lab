/**
 * Cart drawer — a slide-in bag for a small store, with stripe transitions.
 *
 *  - Opening: the panel is built from horizontal stripes that slide in from the right one after
 *    another (top to bottom); the contents follow. Closing runs it backwards.
 *  - Moving between steps (bag → delivery → done): a set of dark stripes sweeps across the panel,
 *    the step changes under it, and the stripes sweep off the other side.
 *  - Lines enter and collapse smoothly, quantities roll, totals count, and a bar fills toward
 *    free delivery.
 *
 * It's a front-end demo: nothing is charged and nothing is sent anywhere. The bag is kept in
 * localStorage (when it's available) so it survives a reload and is shared between pages.
 *
 * Usage:
 *   import { createCart } from './cart.js';
 *   const cart = createCart({ onCount: (n) => badge.textContent = n });
 *   cart.add({ id: 'arc-sage-30', name: 'Arc Wall Clock', variant: 'Sage · Ø 30 cm', price: 189,
 *              colour: { case: '#6f8270', dial: '#879a86', hour: '#b5603e', hands: '#1d231e' } });
 *   cart.open();
 */

const CSS = `
.qc-root { position: fixed; inset: 0; z-index: 100; pointer-events: none; font-family: var(--sans, "Inter Tight", system-ui, sans-serif); color: #15191c; --qc-ink: #15191c; --qc-paper: #faf9f6; --qc-rule: rgba(21,25,28,.1); --qc-mute: rgba(21,25,28,.55); }
.qc-root.open { pointer-events: auto; }
.qc-back { position: absolute; inset: 0; background: rgba(16,18,20,.28); opacity: 0; transition: opacity .5s; backdrop-filter: blur(2px); -webkit-backdrop-filter: blur(2px); }
.qc-root.open .qc-back { opacity: 1; }
.qc-panel { position: absolute; top: 0; right: 0; bottom: 0; width: min(440px, 100vw); display: flex; flex-direction: column; visibility: hidden; outline: none; }
.qc-root.shown .qc-panel { visibility: visible; }
.qc-bands, .qc-wipe { position: absolute; inset: 0; display: flex; flex-direction: column; pointer-events: none; }
.qc-bands i { flex: 1; background: var(--qc-paper); transform: translateX(101%); margin-bottom: -1px; }
.qc-bands i:first-child { box-shadow: -30px 0 60px -20px rgba(0,0,0,.18); }
.qc-wipe { z-index: 5; }
.qc-wipe i { flex: 1; background: var(--qc-ink); transform: scaleX(0); transform-origin: 0 50%; margin-bottom: -1px; }
.qc-c { position: relative; z-index: 1; display: flex; flex-direction: column; height: 100%; }
.qc-c > * { opacity: 0; }
.qc-head { display: flex; align-items: center; justify-content: space-between; padding: 26px 28px 20px; border-bottom: 1px solid var(--qc-rule); }
.qc-title { font-family: var(--serif, "Cormorant Garamond", Georgia, serif); font-size: 28px; font-weight: 400; margin: 0; display: flex; align-items: baseline; gap: 10px; }
.qc-title small { font-family: var(--mono, ui-monospace, monospace); font-size: 10.5px; letter-spacing: .16em; color: var(--qc-mute); }
.qc-x, .qc-backbtn { width: 38px; height: 38px; border-radius: 50%; border: 1px solid var(--qc-rule); display: grid; place-items: center; background: none; cursor: pointer; color: inherit; transition: border-color .3s, transform .4s cubic-bezier(.2,.7,.1,1); }
.qc-x:hover { border-color: var(--qc-ink); transform: rotate(90deg); }
.qc-backbtn:hover { border-color: var(--qc-ink); }
.qc-x svg, .qc-backbtn svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }
.qc-body { flex: 1; overflow-y: auto; overscroll-behavior: contain; padding: 0 28px; }
.qc-free { padding: 18px 0 16px; border-bottom: 1px solid var(--qc-rule); font-size: 13px; color: var(--qc-mute); }
.qc-free b { color: var(--qc-ink); font-weight: 500; }
.qc-bar { margin-top: 10px; height: 2px; background: var(--qc-rule); overflow: hidden; }
.qc-bar span { display: block; height: 100%; width: 0; background: var(--qc-ink); transition: width .8s cubic-bezier(.2,.7,.1,1); }
.qc-list { list-style: none; margin: 0; padding: 0; }
.qc-row { display: grid; grid-template-rows: 1fr; transition: grid-template-rows .5s cubic-bezier(.2,.7,.1,1), opacity .4s, transform .5s cubic-bezier(.2,.7,.1,1); }
.qc-row.enter, .qc-row.leave { grid-template-rows: 0fr; opacity: 0; transform: translateX(30px); }
.qc-row > div { min-height: 0; overflow: hidden; }
.qc-line { display: grid; grid-template-columns: 64px 1fr auto; gap: 16px; align-items: center; padding: 18px 0; border-bottom: 1px solid var(--qc-rule); }
.qc-thumb { width: 64px; height: 64px; border-radius: 6px; background: #efede8; display: grid; place-items: center; }
.qc-thumb svg { width: 48px; height: 48px; }
.qc-name { font-size: 14.5px; font-weight: 500; }
.qc-var { font-size: 12.5px; color: var(--qc-mute); margin-top: 3px; }
.qc-qty { margin-top: 10px; display: inline-flex; align-items: center; border: 1px solid var(--qc-rule); border-radius: 999px; height: 30px; }
.qc-qty button { width: 30px; height: 28px; background: none; border: 0; cursor: pointer; font-size: 15px; color: inherit; border-radius: 50%; }
.qc-qty button:hover { background: rgba(21,25,28,.06); }
.qc-n { min-width: 20px; text-align: center; font-size: 13px; font-variant-numeric: tabular-nums; overflow: hidden; height: 18px; line-height: 18px; }
.qc-n span { display: block; }
.qc-side { text-align: right; align-self: stretch; display: flex; flex-direction: column; justify-content: space-between; }
.qc-price { font-size: 14px; font-variant-numeric: tabular-nums; }
.qc-rm { background: none; border: 0; padding: 0; cursor: pointer; font-size: 12px; color: var(--qc-mute); text-decoration: underline; text-underline-offset: 3px; }
.qc-rm:hover { color: var(--qc-ink); }
.qc-empty { padding: 60px 0 30px; text-align: center; color: var(--qc-mute); font-size: 14px; }
.qc-empty b { display: block; font-family: var(--serif, Georgia, serif); font-weight: 400; font-size: 30px; color: var(--qc-ink); margin-bottom: 6px; }
.qc-ups { padding: 22px 0 8px; }
.qc-ups h4 { margin: 0 0 12px; font-family: var(--mono, monospace); font-size: 10.5px; letter-spacing: .16em; font-weight: 400; color: var(--qc-mute); text-transform: uppercase; }
.qc-up { display: grid; grid-template-columns: 44px 1fr auto; gap: 12px; align-items: center; padding: 8px 0; font-size: 13.5px; }
.qc-up .qc-thumb { width: 44px; height: 44px; }
.qc-up .qc-thumb svg { width: 30px; height: 30px; }
.qc-up span small { display: block; color: var(--qc-mute); font-size: 12px; }
.qc-add { height: 30px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--qc-rule); background: none; cursor: pointer; font-size: 12.5px; color: inherit; transition: border-color .3s, background .3s, color .3s; }
.qc-add:hover { border-color: var(--qc-ink); }
.qc-add[disabled] { background: var(--qc-ink); color: var(--qc-paper); border-color: var(--qc-ink); cursor: default; }
.qc-foot { padding: 20px 28px 26px; border-top: 1px solid var(--qc-rule); }
.qc-sum { display: flex; justify-content: space-between; font-size: 13.5px; color: var(--qc-mute); margin-bottom: 8px; font-variant-numeric: tabular-nums; }
.qc-sum.total { color: var(--qc-ink); font-size: 16px; font-weight: 500; margin: 14px 0 18px; }
.qc-go { width: 100%; height: 54px; border-radius: 4px; border: 0; background: var(--qc-ink); color: var(--qc-paper); font-size: 15px; font-weight: 500; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 12px; position: relative; overflow: hidden; }
.qc-go[disabled] { opacity: .35; cursor: default; }
.qc-go svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; transition: transform .4s cubic-bezier(.2,.7,.1,1); }
.qc-go:not([disabled]):hover svg { transform: translateX(4px); }
.qc-go.busy span, .qc-go.busy svg { opacity: 0; }
.qc-go.busy::after { content: ""; position: absolute; width: 18px; height: 18px; border-radius: 50%; border: 1.5px solid rgba(255,255,255,.3); border-top-color: #fff; animation: qc-spin .8s linear infinite; }
@keyframes qc-spin { to { transform: rotate(360deg); } }
.qc-note { margin-top: 12px; text-align: center; font-size: 11.5px; color: var(--qc-mute); }
.qc-form { padding: 22px 0; display: grid; gap: 14px; }
.qc-form label, .qc-form .qc-lab { display: grid; gap: 6px; font-family: var(--mono, monospace); font-size: 10.5px; letter-spacing: .14em; text-transform: uppercase; color: var(--qc-mute); }
.qc-form input[type=text], .qc-form input[type=email] { height: 46px; border: 1px solid var(--qc-rule); border-radius: 4px; padding: 0 14px; font: 14.5px var(--sans, system-ui, sans-serif); color: var(--qc-ink); background: #fff; outline: none; width: 100%; min-width: 0; transition: border-color .3s; letter-spacing: 0; text-transform: none; }
.qc-form input:focus { border-color: var(--qc-ink); }
.qc-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
.qc-form > * { min-width: 0; }
.qc-ship { display: grid; gap: 8px; margin-top: 4px; }
.qc-opt { position: relative; display: flex !important; justify-content: space-between; align-items: center; height: 54px; padding: 0 16px 0 44px; border: 1px solid var(--qc-rule); border-radius: 4px; cursor: pointer; font-family: var(--sans, system-ui) !important; font-size: 14px !important; letter-spacing: 0 !important; text-transform: none !important; color: var(--qc-ink) !important; transition: border-color .3s; }
.qc-opt input { position: absolute; opacity: 0; }
.qc-opt::before { content: ""; position: absolute; left: 16px; top: 50%; width: 14px; height: 14px; margin-top: -8px; border-radius: 50%; border: 1px solid var(--qc-mute); transition: box-shadow .3s, border-color .3s; }
.qc-opt:has(input:checked) { border-color: var(--qc-ink); }
.qc-opt:has(input:checked)::before { border-color: var(--qc-ink); box-shadow: inset 0 0 0 4px var(--qc-paper), inset 0 0 0 8px var(--qc-ink); }
.qc-opt:has(input:focus-visible) { outline: 1px solid var(--qc-ink); outline-offset: 3px; }
.qc-opt small { color: var(--qc-mute); font-size: 12.5px; }
.qc-done { padding: 70px 0 20px; text-align: center; }
.qc-done svg { width: 74px; height: 74px; fill: none; stroke: var(--qc-ink); stroke-width: 1.2; stroke-linecap: round; stroke-linejoin: round; }
.qc-done circle { stroke-dasharray: 220; stroke-dashoffset: 220; }
.qc-done path { stroke-dasharray: 40; stroke-dashoffset: 40; }
.qc-done.play circle { transition: stroke-dashoffset 1s cubic-bezier(.6,0,.2,1); stroke-dashoffset: 0; }
.qc-done.play path { transition: stroke-dashoffset .5s .75s cubic-bezier(.4,0,.2,1); stroke-dashoffset: 0; }
.qc-done h3 { margin: 26px 0 8px; font-family: var(--serif, Georgia, serif); font-weight: 400; font-size: 34px; }
.qc-done p { margin: 0 auto; max-width: 30ch; color: var(--qc-mute); font-size: 14px; line-height: 1.6; }
.qc-done .qc-order { margin-top: 22px; font-family: var(--mono, monospace); font-size: 11px; letter-spacing: .16em; color: var(--qc-ink); }
.qc-root :focus-visible { outline: 1px solid var(--qc-ink); outline-offset: 3px; }
@media (max-width: 480px) { .qc-head, .qc-foot { padding-left: 20px; padding-right: 20px; } .qc-body { padding: 0 20px; } }
`;

const STRIPES = 7;
const EASE = 'cubic-bezier(.7, 0, .2, 1)';
const icon = {
  x: '<svg viewBox="0 0 14 14"><path d="M2 2l10 10M12 2L2 12"/></svg>',
  back: '<svg viewBox="0 0 14 14"><path d="M9 2L4 7l5 5"/></svg>',
  arrow: '<svg viewBox="0 0 16 16"><path d="M3 8h10M9 4l4 4-4 4"/></svg>',
};

/** A tiny clock in the item's colours (hands at 10:08, as in every catalogue). */
export function clockThumb(c) {
  return `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="${c.dial}" stroke="${c.case}" stroke-width="3"/>
    <line x1="24" y1="24" x2="14.5" y2="17.5" stroke="${c.hour}" stroke-width="1.6" stroke-linecap="round"/>
    <line x1="24" y1="24" x2="34" y2="13" stroke="${c.hands}" stroke-width="1.3" stroke-linecap="round"/>
    <circle cx="24" cy="24" r="2" fill="${c.hands}"/></svg>`;
}

export function createCart(options = {}) {
  const o = {
    currency: '€', freeOver: 150, standard: 6, express: 14, storageKey: 'qh-bag',
    upsells: [], onCount() {}, onPaid() {}, ...options,
  };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const money = (v) => o.currency + (Math.round(v * 100) / 100).toLocaleString('en', { minimumFractionDigits: v % 1 ? 2 : 0 });

  if (!document.getElementById('qc-style')) {
    const st = document.createElement('style'); st.id = 'qc-style'; st.textContent = CSS; document.head.appendChild(st);
  }

  // ---------- state ----------
  let items = [];
  try { items = JSON.parse(localStorage.getItem(o.storageKey) || '[]'); } catch { items = []; }
  const save = () => { try { localStorage.setItem(o.storageKey, JSON.stringify(items)); } catch { /* private mode */ } };
  const count = () => items.reduce((n, it) => n + it.qty, 0);
  const subtotal = () => items.reduce((n, it) => n + it.qty * it.price, 0);
  let step = 'bag', ship = 'standard', isOpen = false, busy = false, opener = null;

  // ---------- DOM ----------
  const root = document.createElement('div');
  root.className = 'qc-root';
  const bands = `<div class="qc-bands">${'<i></i>'.repeat(STRIPES)}</div>`;
  const wipe = `<div class="qc-wipe">${'<i></i>'.repeat(STRIPES)}</div>`;
  root.innerHTML = `<div class="qc-back"></div>
    <div class="qc-panel" role="dialog" aria-modal="true" aria-labelledby="qc-title" tabindex="-1">${bands}${wipe}<div class="qc-c"></div></div>`;
  document.body.appendChild(root);
  const panel = root.querySelector('.qc-panel'), content = root.querySelector('.qc-c');
  const bandEls = [...root.querySelectorAll('.qc-bands i')], wipeEls = [...root.querySelectorAll('.qc-wipe i')];
  root.querySelector('.qc-back').addEventListener('click', () => close());

  // ---------- views ----------
  function view() {
    const n = count();
    if (step === 'bag') {
      return `<div class="qc-head"><h2 class="qc-title" id="qc-title">Your bag <small data-count>${n} ${n === 1 ? 'ITEM' : 'ITEMS'}</small></h2><button class="qc-x" data-close aria-label="Close bag">${icon.x}</button></div>
        <div class="qc-body">
          <div class="qc-free" data-free></div>
          <ul class="qc-list" data-list></ul>
          <div class="qc-empty" data-empty hidden><b>Your bag is empty.</b>A good place to start: the Arc.</div>
          ${o.upsells.length ? `<div class="qc-ups"><h4>Goes well with</h4>${o.upsells.map((u) => `<div class="qc-up"><div class="qc-thumb">${u.thumb}</div><span>${u.name}<small>${u.note || ''}</small></span><button class="qc-add" data-up="${u.id}">Add · ${money(u.price)}</button></div>`).join('')}</div>` : ''}
        </div>
        <div class="qc-foot">
          <div class="qc-sum"><span>Subtotal</span><span data-sub>${money(subtotal())}</span></div>
          <div class="qc-sum"><span>Delivery</span><span data-del></span></div>
          <div class="qc-sum total"><span>Total</span><span data-tot></span></div>
          <button class="qc-go" data-next><span>Check out</span>${icon.arrow}</button>
          <div class="qc-note">Demo checkout: nothing is charged.</div>
        </div>`;
    }
    if (step === 'details') {
      return `<div class="qc-head"><button class="qc-backbtn" data-back aria-label="Back to bag">${icon.back}</button><h2 class="qc-title" id="qc-title">Delivery</h2><button class="qc-x" data-close aria-label="Close bag">${icon.x}</button></div>
        <div class="qc-body"><form class="qc-form" data-form novalidate>
          <label>Email<input type="email" name="email" autocomplete="email" placeholder="you@example.com"></label>
          <div class="qc-two"><label>First name<input type="text" name="first" autocomplete="given-name"></label><label>Last name<input type="text" name="last" autocomplete="family-name"></label></div>
          <label>Address<input type="text" name="addr" autocomplete="street-address" placeholder="Street, city, postcode"></label>
          <div class="qc-lab" role="group" aria-label="Delivery">Delivery<div class="qc-ship">
            <label class="qc-opt"><input type="radio" name="ship" value="standard" ${ship === 'standard' ? 'checked' : ''}><span>Standard <small>· 2–4 days</small></span><span data-std></span></label>
            <label class="qc-opt"><input type="radio" name="ship" value="express" ${ship === 'express' ? 'checked' : ''}><span>Express <small>· next day</small></span><span>${money(o.express)}</span></label>
          </div></div>
        </form></div>
        <div class="qc-foot">
          <div class="qc-sum"><span>Subtotal · ${n} ${n === 1 ? 'item' : 'items'}</span><span data-sub>${money(subtotal())}</span></div>
          <div class="qc-sum"><span>Delivery</span><span data-del></span></div>
          <div class="qc-sum total"><span>Total</span><span data-tot></span></div>
          <button class="qc-go" data-pay><span data-paylabel>Pay</span>${icon.arrow}</button>
          <div class="qc-note">Demo checkout: nothing is charged.</div>
        </div>`;
    }
    return `<div class="qc-head"><h2 class="qc-title" id="qc-title">Thank you</h2><button class="qc-x" data-close aria-label="Close">${icon.x}</button></div>
      <div class="qc-body"><div class="qc-done" data-done><svg viewBox="0 0 74 74"><circle cx="37" cy="37" r="34"/><path d="M24 38l9 9 17-19"/></svg>
        <h3>It's on its way.</h3><p>We'll pack it this afternoon and send tracking to your inbox.</p><div class="qc-order">ORDER ${orderNo}</div></div></div>
      <div class="qc-foot"><button class="qc-go" data-close><span>Continue shopping</span>${icon.arrow}</button></div>`;
  }
  let orderNo = '';

  const $ = (s) => content.querySelector(s);
  function mount() {
    content.innerHTML = view();
    content.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => close()));
    if (step === 'bag') {
      rows.clear();
      for (const it of items) $('[data-list]').appendChild(makeRow(it));
      content.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => {
        const u = o.upsells.find((x) => x.id === b.dataset.up); add({ ...u, qty: 1 }, { open: false });
      }));
      $('[data-next]').addEventListener('click', () => { if (items.length) go('details'); });
    }
    if (step === 'details') {
      $('[data-back]').addEventListener('click', () => go('bag'));
      content.querySelectorAll('input[name=ship]').forEach((r) => r.addEventListener('change', () => { ship = r.value; totals(); }));
      $('[data-pay]').addEventListener('click', pay);
    }
    if (step === 'done') requestAnimationFrame(() => requestAnimationFrame(() => $('[data-done]')?.classList.add('play')));
    totals(true);
  }

  // ---------- lines ----------
  const rows = new Map();
  function makeRow(it) {
    const li = document.createElement('li');
    li.className = 'qc-row';
    li.innerHTML = `<div><div class="qc-line">
      <div class="qc-thumb">${it.thumb || (it.colour ? clockThumb(it.colour) : '')}</div>
      <div><div class="qc-name">${it.name}</div><div class="qc-var">${it.variant || ''}</div>
        <div class="qc-qty"><button data-d="-1" aria-label="One fewer">−</button><div class="qc-n" aria-live="polite"><span>${it.qty}</span></div><button data-d="1" aria-label="One more">+</button></div></div>
      <div class="qc-side"><span class="qc-price">${money(it.price * it.qty)}</span><button class="qc-rm">Remove</button></div>
    </div></div>`;
    li.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => setQty(it.id, it.qty + +b.dataset.d)));
    li.querySelector('.qc-rm').addEventListener('click', () => setQty(it.id, 0));
    rows.set(it.id, li);
    return li;
  }
  function roll(el, value, dir) {
    const old = el.firstElementChild, nu = document.createElement('span');
    nu.textContent = value;
    if (reduce || !old) { el.replaceChildren(nu); return; }
    el.replaceChildren(nu);
    nu.animate([{ transform: `translateY(${dir > 0 ? 100 : -100}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.7,.1,1)' });
  }
  function setQty(id, q) {
    const it = items.find((x) => x.id === id); if (!it) return;
    const dir = Math.sign(q - it.qty);
    const li = rows.get(id);
    if (q <= 0) {
      items = items.filter((x) => x !== it); rows.delete(id);
      if (li) { li.classList.add('leave'); setTimeout(() => li.remove(), reduce ? 0 : 520); }
      syncUps();
    } else {
      it.qty = Math.min(q, 9);
      if (li) { roll(li.querySelector('.qc-n'), it.qty, dir); li.querySelector('.qc-price').textContent = money(it.price * it.qty); }
    }
    changed();
  }
  function syncUps() {
    content.querySelectorAll('[data-up]').forEach((b) => {
      const inBag = items.some((x) => x.id === b.dataset.up);
      b.disabled = inBag;
      const u = o.upsells.find((x) => x.id === b.dataset.up);
      b.textContent = inBag ? 'Added' : `Add · ${money(u.price)}`;
    });
  }

  // ---------- totals (they count to the new value) ----------
  const shown = { sub: 0, del: 0, tot: 0 };
  let countRaf = 0;
  function delivery() {
    if (!items.length) return 0;
    if (ship === 'express') return o.express;
    return subtotal() >= o.freeOver ? 0 : o.standard;
  }
  function totals(instant) {
    const sub = subtotal(), del = delivery(), goal = { sub, del, tot: sub + del };
    const free = $('[data-free]');
    if (free) {
      const left = o.freeOver - sub;
      free.innerHTML = (left > 0 ? `You're <b>${money(left)}</b> away from free delivery.` : '<b>Delivery is on us.</b> Free on orders over ' + money(o.freeOver) + '.')
        + `<div class="qc-bar"><span style="width:${Math.min(100, (sub / o.freeOver) * 100)}%"></span></div>`;
    }
    const std = $('[data-std]'); if (std) std.textContent = sub >= o.freeOver ? 'Free' : money(o.standard);
    const empty = $('[data-empty]'); if (empty) empty.hidden = items.length > 0;
    const next = $('[data-next]'); if (next) next.disabled = !items.length;
    const c = $('[data-count]'); if (c) { const n = count(); c.textContent = `${n} ${n === 1 ? 'ITEM' : 'ITEMS'}`; }
    syncUps();
    const from = { ...shown }, t0 = performance.now();
    cancelAnimationFrame(countRaf);
    const paint = () => {
      const k = instant || reduce ? 1 : Math.min(1, (performance.now() - t0) / 600), e = 1 - Math.pow(1 - k, 3);
      for (const key of ['sub', 'del', 'tot']) {
        shown[key] = from[key] + (goal[key] - from[key]) * e;
        const el = $(`[data-${key}]`);
        if (el) el.textContent = key === 'del' && goal.del === 0 && items.length ? 'Free' : money(Math.round(shown[key]));
      }
      const pl = $('[data-paylabel]'); if (pl) pl.textContent = `Pay ${money(Math.round(shown.tot))}`;
      if (k < 1) countRaf = requestAnimationFrame(paint);
    };
    paint();
  }
  function changed() { save(); totals(); o.onCount(count()); }

  // ---------- stripe animations ----------
  const stagger = (els, kf, opt, reverse) => Promise.all(els.map((el, i) => el.animate(kf, { duration: 560, easing: EASE, fill: 'forwards', ...opt, delay: (reverse ? els.length - 1 - i : i) * 42 }).finished));
  const contentIn = () => [...content.children].forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateX(26px)' }, { opacity: 1, transform: 'none' }], { duration: reduce ? 1 : 520, delay: reduce ? 0 : 60 * i, easing: 'cubic-bezier(.2,.7,.1,1)', fill: 'forwards' }));
  const contentOut = () => Promise.all([...content.children].map((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduce ? 1 : 180, fill: 'forwards' }).finished));

  let anim = Promise.resolve();
  function open(from) {
    if (isOpen) return;
    isOpen = true; opener = from || document.activeElement;
    step = step === 'done' ? 'bag' : step;
    mount();
    root.classList.add('shown', 'open');
    document.documentElement.style.overflow = 'hidden';
    anim = anim.then(async () => {
      if (reduce) bandEls.forEach((b) => b.animate([{ transform: 'none' }], { duration: 1, fill: 'forwards' }));
      else { setTimeout(contentIn, 400); await stagger(bandEls, [{ transform: 'translateX(101%)' }, { transform: 'translateX(0)' }]); }
      if (reduce) contentIn();
      (content.querySelector('.qc-x') || panel).focus({ preventScroll: true });
    });
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    root.classList.remove('open');
    anim = anim.then(async () => {
      await contentOut();
      if (!reduce) await stagger(bandEls, [{ transform: 'translateX(0)' }, { transform: 'translateX(101%)' }], { duration: 460 }, true);
      else bandEls.forEach((b) => b.animate([{ transform: 'translateX(101%)' }], { duration: 1, fill: 'forwards' }));
      root.classList.remove('shown');
      document.documentElement.style.overflow = '';
      if (step === 'done') step = 'bag';
      opener?.focus?.({ preventScroll: true });
    });
  }
  // Step change: dark stripes sweep in from the left, the view changes under them, they sweep off to the right.
  function go(next) {
    anim = anim.then(async () => {
      if (!reduce) {
        wipeEls.forEach((w) => { w.style.transformOrigin = '0 50%'; });
        await stagger(wipeEls, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 420 });
      }
      step = next; mount();
      [...content.children].forEach((el) => el.animate([{ opacity: 1 }], { duration: 1, fill: 'forwards' }));
      if (!reduce) {
        wipeEls.forEach((w) => { w.style.transformOrigin = '100% 50%'; });
        await stagger(wipeEls, [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: 460 });
      }
      (content.querySelector('input, .qc-x') || panel).focus({ preventScroll: true });
    });
  }
  function pay() {
    if (busy) return;
    const b = $('[data-pay]'); busy = true; b.classList.add('busy');
    setTimeout(() => {
      busy = false;
      orderNo = 'QH-' + Math.floor(10000 + Math.random() * 89999);
      const paid = items; items = []; save(); o.onCount(0); ship = 'standard';
      go('done'); o.onPaid(paid);
    }, reduce ? 300 : 1300);
  }

  // keyboard: Escape closes; Tab stays inside the drawer
  document.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...panel.querySelectorAll('button, input, a[href]')].filter((el) => !el.disabled && el.offsetParent);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  });

  function add(item, { open: doOpen = true } = {}) {
    const ex = items.find((x) => x.id === item.id);
    if (ex) {
      ex.qty = Math.min(9, ex.qty + (item.qty || 1));
      const li = rows.get(ex.id);
      if (li && isOpen && step === 'bag') { roll(li.querySelector('.qc-n'), ex.qty, 1); li.querySelector('.qc-price').textContent = money(ex.price * ex.qty); }
    } else {
      const it = { qty: 1, ...item };
      items.push(it);
      const list = isOpen && step === 'bag' && $('[data-list]');
      if (list) {
        const li = makeRow(it); li.classList.add('enter'); list.appendChild(li);
        requestAnimationFrame(() => requestAnimationFrame(() => li.classList.remove('enter')));
      }
    }
    changed();
    if (doOpen) open();
  }

  o.onCount(count());
  return { add, open, close, get count() { return count(); }, get items() { return items.map((x) => ({ ...x })); } };
}
