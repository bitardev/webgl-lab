import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import '../demos/demo.css';
import { REPO } from '../demos/info';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <header className="demo-bar r3f" hidden={new URLSearchParams(window.location.search).has('capture')}>
      <a className="chip" href="/">← All work</a>
      <div className="demo-info">
        <h1>Glass Knot · React Three Fiber</h1>
        <p>The same effect rebuilt as typed React components: a volumetric core material with a compile-time step count, memoised knot geometry, an HDR studio hook, and a 30 fps demand-driven frame budget with adaptive DPR.</p>
        <ul className="tags">
          <li>React Three Fiber</li><li>TypeScript</li><li>custom ShaderMaterial</li><li>@react-three/postprocessing</li><li>PerformanceMonitor</li><li>leva</li>
        </ul>
        <a className="src" href={`${REPO}/tree/main/src/r3f`} target="_blank" rel="noopener">View source</a>
        <small>HDRI: Royal Esplanade, Poly Haven (CC0).</small>
      </div>
    </header>
  </StrictMode>,
);
