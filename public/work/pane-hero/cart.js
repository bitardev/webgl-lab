/**
 * Nocta bag — a dark slide-in cart drawer for the Nocta pages.
 *
 *  - Lines with quantity steppers and remove, a subtotal, a "pay monthly" figure (0% over 24
 *    months) and a three-step flow: Bag → Delivery → Done.
 *  - It's a front-end demo: nothing is charged and nothing is sent. The bag is kept in
 *    localStorage when it's available, so it survives a reload and is shared by the Nocta pages.
 *
 * Usage:
 *   import { createCart } from './cart.js';
 *   const cart = createCart({ onCount: (n) => (badge.textContent = n) });
 *   cart.add({ id: 'one-65-graphite', name: 'Nocta One', variant: '65" · Graphite', price: 3490, swatch: '#3d4266' });
 *   cart.open();
 */

const CSS = `
.nb-root { position: fixed; inset: 0; z-index: 200; pointer-events: none; font-family: var(--text, "Inter", system-ui, sans-serif); color: #eceaf6; }
.nb-root.open { pointer-events: auto; }
.nb-back { position: absolute; inset: 0; background: rgba(4,4,10,.55); opacity: 0; transition: opacity .45s; backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); }
.nb-root.open .nb-back { opacity: 1; }
.nb-panel { position: absolute; top: 0; right: 0; bottom: 0; width: min(430px, 100vw); display: flex; flex-direction: column; background: #0b0b14; border-left: 1px solid rgba(190,185,255,.14);
  transform: translateX(102%); visibility: hidden; transition: transform .6s cubic-bezier(.2,.75,.1,1), visibility 0s .6s; box-shadow: -40px 0 80px -30px rgba(91,79,208,.35); outline: none; }
.nb-root.open .nb-panel { transform: none; visibility: visible; transition: transform .6s cubic-bezier(.2,.75,.1,1); }
.nb-panel::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 1px; background: linear-gradient(90deg, transparent, rgba(220,215,255,.7), transparent); }
.nb-head { display: flex; align-items: center; justify-content: space-between; padding: 24px 26px 18px; border-bottom: 1px solid rgba(255,255,255,.08); }
.nb-title { font-family: var(--head, "Sora", system-ui, sans-serif); font-size: 20px; font-weight: 500; margin: 0; letter-spacing: -.01em; }
.nb-steps { display: flex; gap: 6px; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: rgba(236,234,246,.4); margin-top: 6px; }
.nb-steps b { font-weight: 500; color: #fff; }
.nb-x { width: 36px; height: 36px; border-radius: 50%; border: 1px solid rgba(255,255,255,.14); background: none; color: inherit; cursor: pointer; display: grid; place-items: center; transition: border-color .3s, transform .4s; }
.nb-x:hover { border-color: #fff; transform: rotate(90deg); }
.nb-x svg { width: 13px; height: 13px; stroke: currentColor; stroke-width: 1.5; fill: none; stroke-linecap: round; }
.nb-body { flex: 1; overflow-y: auto; overscroll-behavior: contain; padding: 0 26px; }
.nb-empty { padding: 60px 0; text-align: center; color: rgba(236,234,246,.55); font-size: 14px; line-height: 1.6; }
.nb-empty strong { display: block; font-family: var(--head, "Sora", sans-serif); font-weight: 400; color: #fff; font-size: 18px; margin-bottom: 6px; }
.nb-line { display: grid; grid-template-columns: 70px 1fr auto; gap: 16px; align-items: center; padding: 20px 0; border-bottom: 1px solid rgba(255,255,255,.07); animation: nbIn .5s cubic-bezier(.2,.75,.1,1); }
@keyframes nbIn { from { opacity: 0; transform: translateX(24px); } }
.nb-thumb { width: 70px; height: 52px; border-radius: 6px; background: radial-gradient(ellipse 70% 40% at 50% 92%, rgba(205,200,255,.7), rgba(91,79,208,.25) 50%, transparent 75%), #05050b; position: relative; overflow: hidden; }
.nb-thumb::before { content: ""; position: absolute; left: 14px; right: 14px; top: 8px; bottom: 13px; border: 1px solid rgba(200,200,230,.55); border-radius: 1px; }
.nb-thumb::after { content: ""; position: absolute; left: 50%; bottom: 6px; width: 18px; height: 7px; margin-left: -9px; border-radius: 2px 2px 9px 9px; background: var(--sw, #3d4266); }
.nb-name { font-size: 14.5px; font-weight: 500; color: #fff; }
.nb-var { font-size: 12.5px; color: rgba(236,234,246,.55); margin-top: 3px; }
.nb-qty { margin-top: 10px; display: inline-flex; align-items: center; border: 1px solid rgba(255,255,255,.14); border-radius: 999px; height: 28px; }
.nb-qty button { width: 28px; height: 26px; border: 0; background: none; color: inherit; cursor: pointer; font-size: 15px; border-radius: 50%; }
.nb-qty button:hover { background: rgba(255,255,255,.08); }
.nb-qty span { min-width: 20px; text-align: center; font-size: 13px; font-variant-numeric: tabular-nums; }
.nb-price { text-align: right; font-size: 14px; font-variant-numeric: tabular-nums; }
.nb-rm { display: block; margin: 8px 0 0 auto; background: none; border: 0; color: rgba(236,234,246,.45); font-size: 12px; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; padding: 0; }
.nb-rm:hover { color: #fff; }
.nb-foot { padding: 20px 26px 26px; border-top: 1px solid rgba(255,255,255,.08); }
.nb-row { display: flex; justify-content: space-between; font-size: 13.5px; color: rgba(236,234,246,.6); margin-bottom: 8px; font-variant-numeric: tabular-nums; }
.nb-row.total { color: #fff; font-size: 16px; margin: 12px 0 4px; }
.nb-mo { font-size: 12.5px; color: rgba(205,200,255,.8); margin-bottom: 16px; }
.nb-go { width: 100%; height: 50px; border-radius: 999px; border: 0; cursor: pointer; font: 500 15px/1 var(--text, "Inter", sans-serif); color: #0b0b14; background: #f3f1ff; box-shadow: 0 0 0 1px rgba(255,255,255,.2), 0 10px 40px -10px rgba(140,128,255,.8); transition: transform .3s, background .3s; }
.nb-go:hover { background: #fff; transform: translateY(-1px); }
.nb-go:disabled { opacity: .35; cursor: default; transform: none; }
.nb-note { margin-top: 12px; font-size: 11.5px; color: rgba(236,234,246,.4); text-align: center; }
.nb-form { padding: 22px 0; display: grid; gap: 14px; }
.nb-form label { display: grid; gap: 6px; font-size: 12px; color: rgba(236,234,246,.6); }
.nb-form input, .nb-form select { height: 44px; border-radius: 10px; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.03); color: #fff; font: 14px var(--text, "Inter", sans-serif); padding: 0 14px; }
.nb-form input:focus, .nb-form select:focus { outline: none; border-color: rgba(200,195,255,.8); }
.nb-form input.bad { border-color: #e2788c; }
.nb-form .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.nb-form .two > * { min-width: 0; }
.nb-opt { display: flex; gap: 10px; align-items: flex-start; padding: 14px; border: 1px solid rgba(255,255,255,.12); border-radius: 12px; cursor: pointer; font-size: 13px; color: rgba(236,234,246,.75); line-height: 1.45; }
.nb-opt input { height: auto; margin-top: 3px; accent-color: #b9b2ff; }
.nb-opt b { color: #fff; font-weight: 500; display: block; }
.nb-done { padding: 70px 0 30px; text-align: center; }
.nb-done .orb { width: 120px; height: 60px; margin: 0 auto 26px; border-radius: 0 0 4px 4px; background: radial-gradient(ellipse 60% 70% at 50% 100%, #fff, #8d82ff 35%, rgba(91,79,208,.2) 65%, transparent 80%); border-bottom: 1px solid #fff; }
.nb-done h3 { font-family: var(--head, "Sora", sans-serif); font-weight: 400; font-size: 24px; margin: 0 0 10px; color: #fff; }
.nb-done p { color: rgba(236,234,246,.6); font-size: 14px; line-height: 1.6; margin: 0; }
@media (prefers-reduced-motion: reduce) { .nb-panel, .nb-back { transition: none; } .nb-line { animation: none; } }
`;

const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const X = '<svg viewBox="0 0 14 14"><path d="M2 2l10 10M12 2L2 12"/></svg>';

export function createCart({ onCount = () => {}, key = 'nocta-bag' } = {}) {
  if (!document.getElementById('nb-css')) { const s = document.createElement('style'); s.id = 'nb-css'; s.textContent = CSS; document.head.append(s); }
  let items = [];
  try { items = JSON.parse(localStorage.getItem(key) || '[]'); } catch { items = []; }
  let step = 'bag';
  const root = document.createElement('div');
  root.className = 'nb-root';
  root.innerHTML = `<div class="nb-back"></div><aside class="nb-panel" role="dialog" aria-modal="true" aria-label="Your bag" tabindex="-1">
    <div class="nb-head"><div><h2 class="nb-title">Your bag</h2><div class="nb-steps"></div></div><button class="nb-x" aria-label="Close bag">${X}</button></div>
    <div class="nb-body"></div><div class="nb-foot"></div></aside>`;
  document.body.append(root);
  const panel = root.querySelector('.nb-panel'), body = root.querySelector('.nb-body'), foot = root.querySelector('.nb-foot'), steps = root.querySelector('.nb-steps');
  let lastFocus = null;

  const save = () => { try { localStorage.setItem(key, JSON.stringify(items)); } catch {} };
  const count = () => items.reduce((a, i) => a + i.qty, 0);
  const sub = () => items.reduce((a, i) => a + i.qty * i.price, 0);
  function changed() { save(); onCount(count()); render(); }

  function render() {
    steps.innerHTML = ['bag', 'delivery', 'done'].map((s) => (s === step ? `<b>${s}</b>` : s)).join(' · ');
    if (step === 'done') {
      body.innerHTML = `<div class="nb-done"><div class="orb"></div><h3>It's on its way.</h3><p>Order NOC-${String(Math.floor(Math.random() * 90000) + 10000)}. Our installers will call within two working days to book your visit.<br><br>This is a demo: nothing was charged or sent.</p></div>`;
      foot.innerHTML = `<button class="nb-go" data-a="close">Back to the store</button>`;
      return;
    }
    if (!items.length) {
      body.innerHTML = `<div class="nb-empty"><strong>Nothing here yet.</strong>Pick a size and a finish,<br>then add it to your bag.</div>`;
      foot.innerHTML = `<button class="nb-go" data-a="close">Keep looking</button>`;
      return;
    }
    if (step === 'delivery') {
      body.innerHTML = `<form class="nb-form" novalidate>
        <label>Full name<input name="name" autocomplete="name" required></label>
        <label>Email<input name="email" type="email" autocomplete="email" required></label>
        <div class="two"><label>Postcode<input name="zip" autocomplete="postal-code" required></label>
        <label>Floor<select name="floor"><option>Ground</option><option>1st–3rd</option><option>4th or higher</option></select></label></div>
        <label class="nb-opt"><input type="radio" name="ship" value="0" checked><span><b>White-glove install · included</b>Two installers, wall or stand, calibrated to your room. 5–9 days.</span></label>
        <label class="nb-opt"><input type="radio" name="ship" value="190"><span><b>Express install · ${money(190)}</b>Within 72 hours in most cities.</span></label>
      </form>`;
      body.querySelectorAll('input[name=ship]').forEach((r) => r.addEventListener('change', totals));
    } else {
      body.innerHTML = items.map((i, n) => `<div class="nb-line" data-n="${n}">
        <div class="nb-thumb" style="--sw:${i.swatch || '#3d4266'}"></div>
        <div><div class="nb-name">${i.name}</div><div class="nb-var">${i.variant}</div>
          <div class="nb-qty"><button data-a="dec" aria-label="One fewer">−</button><span>${i.qty}</span><button data-a="inc" aria-label="One more">+</button></div></div>
        <div class="nb-price">${money(i.price * i.qty)}<button class="nb-rm" data-a="rm">Remove</button></div></div>`).join('');
    }
    totals();
  }
  function totals() {
    const ship = +(body.querySelector('input[name=ship]:checked')?.value || 0), t = sub() + ship;
    foot.innerHTML = `<div class="nb-row"><span>Subtotal</span><span>${money(sub())}</span></div>
      <div class="nb-row"><span>Delivery &amp; install</span><span>${ship ? money(ship) : 'Included'}</span></div>
      <div class="nb-row total"><span>Total</span><span>${money(t)}</span></div>
      <div class="nb-mo">or ${money(t / 24)}/mo for 24 months at 0% APR (placeholder terms)</div>
      <button class="nb-go" data-a="${step === 'bag' ? 'next' : 'pay'}">${step === 'bag' ? 'Checkout' : 'Place order'}</button>
      <div class="nb-note">Demo store · nothing is charged or sent</div>`;
  }

  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (e.target.classList.contains('nb-back')) return close();
    if (e.target.closest('.nb-x')) return close();
    if (!b) return;
    const a = b.dataset.a, n = +b.closest('.nb-line')?.dataset.n;
    if (a === 'inc') { items[n].qty = Math.min(9, items[n].qty + 1); changed(); }
    if (a === 'dec') { items[n].qty -= 1; if (items[n].qty < 1) items.splice(n, 1); changed(); }
    if (a === 'rm') { items.splice(n, 1); changed(); }
    if (a === 'close') { if (step === 'done') step = 'bag'; close(); }
    if (a === 'next') { step = 'delivery'; render(); body.querySelector('input')?.focus(); }
    if (a === 'pay') {
      const f = body.querySelector('form'); let ok = true;
      f.querySelectorAll('input[required]').forEach((i) => { const bad = !i.value.trim() || (i.type === 'email' && !/^\S+@\S+\.\S+$/.test(i.value)); i.classList.toggle('bad', bad); if (bad && ok) { i.focus(); ok = false; } });
      if (!ok) return;
      items = []; step = 'done'; save(); onCount(0); render();
    }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('open')) close(); });

  function open() { lastFocus = document.activeElement; if (step === 'done') step = 'bag'; render(); root.classList.add('open'); setTimeout(() => panel.focus(), 50); }
  function close() { root.classList.remove('open'); if (step !== 'done') step = 'bag'; lastFocus?.focus?.(); }
  function add(item) {
    const hit = items.find((i) => i.id === item.id);
    if (hit) hit.qty = Math.min(9, hit.qty + (item.qty || 1)); else items.push({ ...item, qty: item.qty || 1 });
    step = 'bag'; changed();
  }
  onCount(count());
  return { add, open, close, get count() { return count(); } };
}
