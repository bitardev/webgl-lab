// Small badge on the full-page pieces: back to the portfolio, plus what the page is.
(() => {
  const note = document.currentScript?.dataset.note || 'Concept page';
  const src = document.currentScript?.dataset.src;
  const el = document.createElement('div');
  el.setAttribute('role', 'note');
  el.style.cssText = 'position:fixed;left:50%;bottom:6px;transform:translateX(-50%);z-index:2147483000;display:flex;gap:12px;align-items:center;padding:6px 12px;border-radius:999px;background:rgba(14,14,16,.88);color:#e8e8ea;font:11px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.02em;box-shadow:0 6px 24px rgba(0,0,0,.25);backdrop-filter:blur(8px);white-space:nowrap;max-width:calc(100vw - 24px);overflow:hidden;text-overflow:ellipsis';
  const a = (href, text, ext) => `<a href="${href}" ${ext ? 'target="_blank" rel="noopener"' : ''} style="color:#7fd8ff;text-decoration:none">${text}</a>`;
  el.innerHTML = `${a('/', '← Youssef Bitar · WebGL work')}<span class="pb-more" style="opacity:.65">${note}</span>${src ? `<span class="pb-more">${a(src, 'Source', true)}</span>` : ''}`;
  document.body.append(el);
  // After a few seconds shrink to the back link only, so it never sits on the page's own UI; hover brings it back.
  const more = el.querySelectorAll('.pb-more');
  const show = (on) => more.forEach((m) => { m.style.display = on ? '' : 'none'; });
  let t = setTimeout(() => show(false), 5000);
  el.addEventListener('mouseenter', () => { clearTimeout(t); show(true); });
  el.addEventListener('mouseleave', () => { t = setTimeout(() => show(false), 1200); });
})();
