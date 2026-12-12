/**
 * Iris Strands — thousands of fine white strands flowing out from a black
 * pupil, gathering into twisted bundles with a ragged outer edge. They sway
 * slowly like hair under water; the pointer pushes nearby strands aside and
 * the pupil widens when the pointer comes close to it.
 *
 * Usage:
 *   import { create } from './effects/iris/iris.js';
 *   const iris = create(document.querySelector('.hero'));
 *
 * Built to stay light:
 *  - one draw call of thin lines with additive blending
 *  - every strand's shape is computed in the vertex shader from smooth noise:
 *    no work on the CPU per frame, no simulation state
 *  - strand count follows the screen size, capped at 30 fps,
 *    stops when offscreen or the tab is hidden
 */
import * as THREE from 'three';

export const defaults = {
  background: '#000000',
  color: '#ffffff',
  strands: 7500,           // number of strands (lower = cheaper)
  segments: 40,            // points per strand
  size: 1.05,              // overall size of the iris
  pupil: 0.4,             // pupil size, relative to the iris
  length: 0.66,             // length of the front face
  depth: 1.5,              // depth of the cylinder: how far strands wrap around the rim
  tilt: 0.25,               // how much the view tilts with the pointer
  bundles: 19,             // number of ribbons
  bundling: 3,           // how strongly strands gather into ribbons
  curl: 0.63,               // how much strands bend and twist toward their tips
  wave: 3,               // fine waviness along each strand
  brightness: 0.67,
  speed: 0.25,              // sway speed (0 = still)
  push: 0.15,               // how much the pointer pushes strands aside
  dilate: 1.2,             // how much the pupil widens near the pointer
  fps: 30,
  maxPixelRatio: 2,
};

export const controls = [
  { key: 'speed', label: 'Speed', min: 0, max: 4, step: 0.05 },
  { key: 'size', label: 'Size', min: 0.4, max: 1.6, step: 0.01 },
  { key: 'pupil', label: 'Pupil', min: 0.1, max: 0.6, step: 0.01 },
  { key: 'length', label: 'Face', min: 0.4, max: 1.8, step: 0.01 },
  { key: 'depth', label: 'Depth', min: 0, max: 2.5, step: 0.01 },
  { key: 'tilt', label: 'Tilt', min: 0, max: 3, step: 0.05 },
  { key: 'bundles', label: 'Ribbons', min: 6, max: 40, step: 1 },
  { key: 'bundling', label: 'Gather', min: 0, max: 3, step: 0.01 },
  { key: 'curl', label: 'Curl', min: 0, max: 3, step: 0.01 },
  { key: 'wave', label: 'Wave', min: 0, max: 3, step: 0.01 },
  { key: 'brightness', label: 'Brightness', min: 0.2, max: 3, step: 0.01 },
  { key: 'strands', label: 'Strands', min: 1000, max: 20000, step: 500 },
  { key: 'push', label: 'Push', min: 0, max: 3, step: 0.05 },
  { key: 'dilate', label: 'Dilate', min: 0, max: 3, step: 0.05 },
];

const VERTEX = /* glsl */ `
attribute vec3 aStrand;        // x: start angle, y: random 0-1, z: position along strand 0-1
uniform float uTime, uAspect, uScale, uPupil, uLength, uBundle, uCurl, uWave, uBright, uBundles;
uniform vec2 uPointer;         // in iris units
uniform float uPush, uHover, uDepth;
uniform vec2 uTilt;
varying float vAlpha;

float hash(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise(vec3 p){
  p += 256.0;
  vec3 i = floor(p); vec3 f = p - i; f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y);
  float b = mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y);
  return mix(a, b, f.z);
}
float fbm(vec3 p){ return 0.55 * noise(p) + 0.3 * noise(p * 2.03 + 7.1) + 0.15 * noise(p * 4.1 + 3.3); }

void main(){
  float a0 = aStrand.x, rnd = aStrand.y, t = aStrand.z;
  float T = uTime;
  vec2 dir0 = vec2(cos(a0), sin(a0));

  // Bundles: the circle is split into ribbons. At the pupil they touch (a dense ring);
  // further out each ribbon narrows and twists, so it looks bright where it turns edge-on
  // and leaves dark gaps between ribbons.
  float N = uBundles;
  float sc = a0 / 6.28318 * N;
  float cell = floor(sc);
  float u = fract(sc) - 0.5;
  float h1 = hash(vec3(cell, 1.7, 3.1)), h2 = hash(vec3(cell, 5.3, 0.4)), h3 = hash(vec3(cell, 2.2, 8.8)), h4 = hash(vec3(cell, 9.1, 4.6));
  float cA = (cell + 0.5 + (h1 - 0.5) * 0.35) / N * 6.28318;
  float loose = step(0.9, rnd);                           // a few strands drift on their own
  float twist = cos((0.7 + 1.3 * h3) * 3.14159 * t * uCurl + h4 * 6.28 + T * 0.12 * (h2 - 0.5));
  // Ribbons pinch where they twist, then fan out wide again toward the tip.
  float pinch = mix(1.0, mix(0.18, 1.0, abs(twist)), smoothstep(0.05, 0.35, t) * clamp(uBundle, 0.0, 1.5));
  float fan = 1.0 + 0.9 * smoothstep(0.45, 1.0, t) * h3;
  float spread = 6.28318 / N * (0.85 + 0.4 * h2) * pinch * fan * (1.0 + loose * 0.8);
  vec2 dirC = vec2(cos(cA), sin(cA));
  float sway = (fbm(vec3(dirC * 2.2, t * 1.4 + T * 0.08)) - 0.5) * 0.9 * uCurl * t;
  float a = cA + u * spread + sway + loose * (noise(vec3(dir0 * 4.0, t * 2.0 + T * 0.1)) - 0.5) * 0.6 * t;

  // 3D path: out along the front face of a short, wide cylinder, then wrapping around
  // its rounded rim and heading back away from the viewer (like strands over a drum edge).
  // The rim is uneven: its radius drifts around the circle, and some ribbons stand out past it.
  float rimVar = fbm(vec3(dirC * 1.6 + 2.0, T * 0.03)) - 0.5;
  float R1 = uPupil + uLength * (0.36 + 0.2 * rimVar + 0.07 * h2);   // where the rim starts curving
  float rr = uDepth * (0.13 + 0.09 * h3 + 0.05 * rimVar);                        // rim roundness / cylinder depth
  float wrap = (1.7 + 1.1 * fbm(vec3(dir0 * 3.2 + 11.0, T * 0.04)) + 0.4 * h2) * (0.9 + 0.2 * rnd);   // how far each strand wraps (ragged)
  float L1 = R1 - uPupil, L2 = rr * wrap;
  float sdist = t * (L1 + L2);
  float r, z;
  if (sdist < L1) {
    float f = sdist / L1;
    r = uPupil + sdist;
    z = 0.03 * sin(f * 3.14159) * uDepth;                        // the face bulges slightly toward the viewer
  } else {
    float phi = (sdist - L1) / rr;
    r = R1 + rr * sin(phi);
    z = -rr * (1.0 - cos(phi));
  }
  float onRim = smoothstep(L1 * 0.85, L1 + rr * 0.6, sdist);

  vec2 dir = vec2(cos(a), sin(a));
  vec2 side = vec2(-dir.y, dir.x);
  vec3 pos = vec3(dir * r, z);

  // Fine waves along the strands, and loose curling tips past the rim.
  pos.xy += side * sin(t * 9.0 + a0 * 40.0 + T * 0.6) * 0.01 * uWave * t;
  float tipT = smoothstep(0.8, 1.0, t);
  float curlAmt = (noise(vec3(dir0 * 9.0, t * 4.0 + T * 0.15)) - 0.5) * 0.3 * uCurl * (onRim * 0.55 + tipT);
  // Loose strands and some ribbons flare out past the rim instead of wrapping tightly.
  float flare = (loose * 0.6 + step(0.75, h4) * 0.5) * onRim;
  pos.xy += dir * flare * 0.12 * (0.5 + 0.5 * sin(t * 7.0 + h1 * 9.0)) * onRim;
  pos.xy += side * curlAmt;
  pos.z += abs(curlAmt) * 0.4 * sin(t * 12.0 + h1 * 6.0);

  // View: a slight perspective tilt that follows the pointer (and drifts slowly).
  vec2 tilt = uTilt + vec2(sin(T * 0.07), cos(T * 0.05)) * 0.04;
  float cx = cos(tilt.y), sx = sin(tilt.y), cy = cos(tilt.x), sy = sin(tilt.x);
  pos = vec3(pos.x, pos.y * cx - pos.z * sx, pos.y * sx + pos.z * cx);
  pos = vec3(pos.x * cy + pos.z * sy, pos.y, -pos.x * sy + pos.z * cy);
  float D = 3.2;
  vec2 proj = pos.xy * D / (D - pos.z);

  // The pointer pushes nearby strands aside (on screen).
  vec2 dp = proj - uPointer;
  float near = exp(-dot(dp, dp) / 0.06);
  proj += normalize(dp + 1e-4) * near * 0.1 * uPush * smoothstep(0.0, 0.5, t);

  // Brightness: a bright ring at the pupil, brighter where ribbons twist edge-on and
  // where the sheet turns over the rim (strands bunch up there), dimmer on the far side.
  float tip = 1.0 - smoothstep(0.82, 1.0, t);
  float root = smoothstep(0.0, 0.015, t) * (1.0 + 0.8 * (1.0 - smoothstep(0.0, 0.12, t)));
  float edgeOn = mix(1.0, 1.0 / (0.35 + abs(twist)), smoothstep(0.05, 0.3, t) * (1.0 - onRim * 0.5));
  float fold = 1.0 + 0.9 * onRim * (1.0 - abs(cos(clamp((sdist - L1) / rr, 0.0, 3.14))));   // turning edge-on over the rim
  float back = mix(1.0, 0.55, smoothstep(0.0, 2.0 * rr, -z));
  vAlpha = 0.08 * uBright * tip * root * (0.45 + 0.55 * rnd) * edgeOn * fold * back;
  pos.xy = proj;

  gl_Position = vec4(pos.x * uScale / uAspect, pos.y * uScale, 0.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;
void main(){ gl_FragColor = vec4(uColor * vAlpha, 1.0); }
`;

function buildGeometry(strands, segments) {
  const n = strands * segments;
  const data = new Float32Array(n * 3);
  let s = 12345;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < strands; i++) {
    const a = (i / strands) * Math.PI * 2 + (rand() - 0.5) * 0.004;
    const r = rand();
    for (let j = 0; j < segments; j++) {
      const k = (i * segments + j) * 3;
      data[k] = a; data[k + 1] = r; data[k + 2] = j / (segments - 1);
    }
  }
  const index = new Uint32Array(strands * (segments - 1) * 2);
  let w = 0;
  for (let i = 0; i < strands; i++) for (let j = 0; j < segments - 1; j++) {
    index[w++] = i * segments + j; index[w++] = i * segments + j + 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('aStrand', new THREE.BufferAttribute(data, 3));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));   // required by three.js, unused
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

export function create(container, options = {}) {
  const o = { ...defaults, ...options };
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (!(() => { const gl = document.createElement('canvas').getContext('webgl2'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return gl; })()) {   // probe, then free the probe's context
    container.style.backgroundColor = o.background;
    return { dispose() {}, pause() {}, resume() {}, setOptions() {} };
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, o.maxPixelRatio));
  renderer.setClearColor(o.background);
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', zIndex: '0', pointerEvents: 'none' });
  canvas.setAttribute('aria-hidden', 'true');
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.prepend(canvas);

  const uniforms = {
    uTime: { value: 0 }, uAspect: { value: 1 }, uScale: { value: 1 },
    uPupil: { value: 0.3 }, uLength: { value: 0.7 }, uBundle: { value: o.bundling }, uCurl: { value: o.curl },
    uWave: { value: o.wave }, uBundles: { value: o.bundles }, uBright: { value: o.brightness }, uPointer: { value: new THREE.Vector2(9, 9) },
    uPush: { value: o.push }, uDepth: { value: o.depth }, uTilt: { value: new THREE.Vector2() }, uHover: { value: 0 }, uColor: { value: new THREE.Color(o.color) },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const scene = new THREE.Scene();
  const cam = new THREE.Camera();
  let mesh = null;

  function strandCount() {
    // Fewer strands on small screens: the density looks the same and it costs less.
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    const k = Math.min(1, Math.max(0.35, Math.min(w, h) / 900));
    return Math.round(o.strands * k);
  }
  function buildMesh() {
    if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); }
    mesh = new THREE.LineSegments(buildGeometry(strandCount(), o.segments), material);
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  // Size the iris so its outer edge fits inside the shorter side of the screen.
  function layout() {
    const pupil = o.pupil;
    uniforms.uPupil.value = pupil * (1 + 0.18 * hover * o.dilate);
    uniforms.uLength.value = o.length;
  }

  let lastCount = 0;
  function resize() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    uniforms.uAspect.value = w / h;
    uniforms.uScale.value = 0.74 * o.size * Math.min(1, h / w > 1 ? w / h : 1);
    const count = strandCount();
    if (!mesh || Math.abs(count / lastCount - 1) > 0.2) { buildMesh(); lastCount = count; }
    render();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);

  // ---- pointer --------------------------------------------------------------------
  const tiltV = new THREE.Vector2();
  const pointer = new THREE.Vector2(9, 9), pointerSmooth = new THREE.Vector2(9, 9);
  let hover = 0, hoverTarget = 0;
  function onPointer(e) {
    const rect = container.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) { pointer.set(9, 9); hoverTarget = 0; kick(); return; }
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1, ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    const s = uniforms.uScale.value;
    pointer.set((nx * uniforms.uAspect.value) / s, ny / s);   // into iris units
    if (pointerSmooth.x > 8) pointerSmooth.copy(pointer);
    hoverTarget = Math.max(0, 1 - pointer.length() / 0.9);
    kick();
  }
  window.addEventListener('pointermove', onPointer, { passive: true });

  function render() {
    layout();
    uniforms.uPointer.value.copy(pointerSmooth);
    const tp = pointerSmooth.x > 8 ? [0, 0] : [Math.max(-1, Math.min(1, pointerSmooth.x)), Math.max(-1, Math.min(1, pointerSmooth.y))];
    tiltV.lerp(new THREE.Vector2(tp[0] * 0.35 * o.tilt, -tp[1] * 0.3 * o.tilt), 1);
    uniforms.uTilt.value.copy(tiltV);
    renderer.render(scene, cam);
  }

  // ---- loop ---------------------------------------------------------------------
  let raf = 0, running = false, visible = true, last = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = (now - last) / 1000;
    if (dt < 1 / o.fps - 0.002) return;
    last = now;
    const step = Math.min(dt, 0.1);
    if (!reduceMotion) uniforms.uTime.value += step * o.speed;
    pointerSmooth.lerp(pointer, 1 - Math.exp(-step * 5));
    hover += (hoverTarget - hover) * (1 - Math.exp(-step * 3));
    render();
    const settling = pointerSmooth.distanceToSquared(pointer) > 1e-5 || Math.abs(hover - hoverTarget) > 1e-3;
    if ((reduceMotion || o.speed === 0) && !settling) stop();
  }
  function kick() {
    if (running || !visible || document.hidden) return;
    running = true; last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() { cancelAnimationFrame(raf); running = false; }
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? kick() : stop(); });
  io.observe(container);
  const onVis = () => { document.hidden ? stop() : kick(); };
  document.addEventListener('visibilitychange', onVis);

  resize();
  kick();

  return {
    pause: stop,
    resume: kick,
    setOptions(next) {
      Object.assign(o, next);
      const map = { depth: 'uDepth', bundles: 'uBundles', bundling: 'uBundle', curl: 'uCurl', wave: 'uWave', brightness: 'uBright', push: 'uPush' };
      for (const [k, u] of Object.entries(map)) if (k in next) uniforms[u].value = o[k];
      if ('color' in next) uniforms.uColor.value.set(o.color);
      if ('background' in next) renderer.setClearColor(o.background);
      if ('size' in next) { resize(); }
      if ('strands' in next || 'segments' in next) { buildMesh(); lastCount = strandCount(); }
      render();
      kick();
    },
    dispose() {
      stop(); ro.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onPointer);
      mesh?.geometry.dispose(); material.dispose(); renderer.dispose(); canvas.remove();
    },
  };
}
