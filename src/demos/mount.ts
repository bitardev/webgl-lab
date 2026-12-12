import './library.css';
import './demo.css';
import { createPanel } from './panel.js';

type Control = Record<string, unknown>;
type Instance = { setOptions(v: Record<string, unknown>): void; dispose(): void };
export type EffectModule = {
  defaults: Record<string, unknown>;
  controls: Control[];
  create(container: HTMLElement, options?: Record<string, unknown>): Instance;
};

export type DemoInfo = {
  title: string;
  /** One or two sentences on what the viewer is looking at. */
  blurb: string;
  /** The techniques, shown as small tags. */
  tech: string[];
  /** Path of the effect's source in the repo. */
  source: string;
  credit?: string;
  /** Page colour shown while the effect loads its data. */
  background?: string;
};

export { REPO } from './info';
import { REPO } from './info';

export function mountDemo(mod: EffectModule, info: DemoInfo): void {
  const stage = document.createElement('main');
  stage.className = 'stage';
  if (info.background) stage.style.backgroundColor = info.background;
  document.body.append(stage);
  const fx = mod.create(stage);

  const bar = document.createElement('header');
  bar.className = 'demo-bar';
  const tags = info.tech.map((t) => `<li>${t}</li>`).join('');
  bar.innerHTML = `
    <a class="chip" href="/">← All work</a>
    <div class="demo-info">
      <h1>${info.title}</h1>
      <p>${info.blurb}</p>
      <ul class="tags">${tags}</ul>
      <a class="src" href="${REPO}/blob/main/${info.source}" target="_blank" rel="noopener">View source</a>
      ${info.credit ? `<small>${info.credit}</small>` : ''}
    </div>`;
  document.body.append(bar);

  const values = { ...mod.defaults };
  const panel = createPanel({ controls: mod.controls, values, onChange: (v: Record<string, unknown>) => fx.setOptions(v) });
  document.body.append(panel);
}
