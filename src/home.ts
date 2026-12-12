import './home.css';

// The hero runs one live effect; every card below is a still image, so the page
// never holds more than one WebGL context. The effect loads after first paint.
const hero = document.getElementById('hero');
if (hero) {
  const layout = () => {
    const narrow = window.matchMedia('(max-width: 820px)').matches;
    // Ball to the right of the copy on wide screens; above it on phones.
    return narrow ? { x: 0.5, y: 0.3, size: 0.11 } : { x: 0.7, y: 0.44, size: 0.15 };
  };
  const start = async () => {
    const { create } = await import('./effects/ripple/ripple.js');
    const fx = create(hero, layout());
    window.matchMedia('(max-width: 820px)').addEventListener('change', () => fx.setOptions(layout()));
  };
  if ('requestIdleCallback' in window) requestIdleCallback(() => void start(), { timeout: 800 });
  else setTimeout(() => void start(), 200);
}
