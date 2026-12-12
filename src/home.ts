import './home.css';

// The hero runs one live effect; the cards are still images, so the page never
// holds more than one WebGL context. The effect loads after first paint.
const hero = document.getElementById('hero-fx');
if (hero) {
  const start = () => import('./effects/iris/iris.js').then(({ create }) => create(hero, { size: 1.1 }));
  if ('requestIdleCallback' in window) requestIdleCallback(() => void start(), { timeout: 1200 });
  else setTimeout(() => void start(), 300);
}
