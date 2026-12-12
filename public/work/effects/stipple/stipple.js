/**
 * Stipple Echo — a hooded figure drawn with thousands of tiny embossed dots,
 * mirrored and echoed outward in nested diamond frames, on black. Each frame
 * shows a slightly larger copy, and the frames flow outward; the bright edges
 * split into orange and blue fringes like lens dispersion. The folds drift on
 * their own; the light and the mirror centre follow the pointer a little.
 *
 * Usage:
 *   import { create } from './effects/stipple/stipple.js';
 *   const fx = create(document.querySelector('.hero'));
 *
 * Built to stay light:
 *  - one full-screen pass: the figure is a small height field (a few shapes and noise),
 *    shaded, then drawn as a grid of dots sized by brightness (no textures, no geometry)
 *  - the colour fringes shift the dot pattern per channel instead of shading three times
 *  - 30 fps cap, adaptive resolution; stops when offscreen or the tab is hidden
 */
import * as THREE from 'three';

export const defaults = {
  dot: '#f2f2f2',          // dot colour
  background: '#000000',
  warm: '#ff8a3d',         // fringe on one side of bright edges
  cool: '#3d8bff',         // fringe on the other side
  dotSize: 1.0,            // size of the dot grid (in screen pixels, so it stays crisp)
  frames: 1.0,             // how many diamond frames
  echo: 1.0,               // how much each frame grows the copy
  contrast: 1.0,
  chroma: 1.0,             // strength of the colour fringes
  speed: 1.0,              // how fast the frames flow and the folds drift
  follow: 1.0,             // how much the light and centre follow the pointer
  mirror: true,            // left-right symmetry
  fps: 30,
  maxPixelRatio: 1.5,
  minPixelRatio: 0.75,
};

export const controls = [
  { key: 'dotSize', label: 'Dot size', min: 0.6, max: 2.5, step: 0.01 },
  { key: 'frames', label: 'Frames', min: 0, max: 2.5, step: 0.01 },
  { key: 'echo', label: 'Echo', min: 0, max: 2.5, step: 0.01 },
  { key: 'contrast', label: 'Contrast', min: 0.4, max: 2, step: 0.01 },
  { key: 'chroma', label: 'Fringes', min: 0, max: 3, step: 0.01 },
  { key: 'speed', label: 'Speed', min: 0, max: 4, step: 0.05 },
  { key: 'follow', label: 'Follow', min: 0, max: 2, step: 0.05 },
  { key: 'mirror', label: 'Mirror', type: 'toggle' },
];

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 uDot, uBg, uWarm, uCool;
uniform vec2 uRes, uPointer;
uniform float uTime, uDotPx, uFrames, uEcho, uContrast, uChroma, uMirror;
varying vec2 vUv;

float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
float sdEll(vec2 p, vec2 c, vec2 r){ vec2 q = (p - c) / r; return (length(q) - 1.0) * min(r.x, r.y); }
float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }

// Height of the hooded figure at q (0 outside, ~1 on the cloth), with flowing folds and a dark face.
float figure(vec2 q){
  float T = uTime * 0.12;
  q += 0.035 * vec2(fbm(q * 2.2 + vec2(T, 0.0)) - 0.5, fbm(q * 2.2 + vec2(0.0, T) + 5.0) - 0.5);
  float hood = sdEll(q, vec2(0.0, 0.16), vec2(0.27, 0.34));
  float body = sdEll(q, vec2(0.0, -0.66), vec2(0.66, 0.42));
  float d = smin(hood, body, 0.18);
  float inside = smoothstep(0.03, -0.09, d);
  // Folds: stretched noise running down the cloth.
  // Folds: stretched noise running down the cloth, with sharper ridges.
  float folds = fbm(vec2(q.x * 11.0 + sin(q.y * 3.0 + T) * 0.8, q.y * 3.0 - T));
  folds = 1.0 - abs(folds * 2.0 - 1.0);
  float h = inside * (0.55 + 0.6 * folds);
  // The face: a deep opening in the hood.
  float face = sdEll(q, vec2(0.0, 0.1), vec2(0.15, 0.2));
  h *= 1.0 - 0.92 * smoothstep(0.02, -0.1, face);
  return h;
}

// Which echo copy a point belongs to. The diamond (L1) frames are spaced by a constant factor
// (evenly in log distance) and drift outward; each copy of the figure grows with its own frame,
// and a new frame is born at the centre at exactly the central figure's size. So the zoom is
// endless and seamless: nothing ever snaps back.
vec2 echoCoord(vec2 p, out float band, out float edge){
  const float R0 = 0.22;                                  // the central figure, before the first frame
  float d = max(abs(p.x) + abs(p.y), 1e-4);
  float n = 2.7 * uFrames;                                // frames per e-fold of distance
  float t = uTime * 0.18;
  float k = n * log(d / R0) - t;
  float j = floor(k);
  float age = j + t;                                      // how far this copy has grown since it was born
  band = (d > R0 && n > 0.01) ? max(age, 0.0) : 0.0;
  float f = fract(k);
  edge = band > 0.0 ? (1.0 - smoothstep(0.0, 0.04, f)) : 0.0;   // thin line at each frame's inner border
  float s = exp(0.15 * uEcho * band);                     // the copy grows with its frame
  return p / s + vec2(0.0, 0.05 * uEcho * band);
}

void main(){
  vec2 fc = gl_FragCoord.xy;
  vec2 p = (fc - 0.5 * uRes) / uRes.y;
  p -= uPointer * 0.03;
  if (uMirror > 0.5) p.x = abs(p.x);

  float band, edge;
  vec2 q = echoCoord(p, band, edge) * 0.82 + vec2(0.0, -0.1);   // the figure fills the screen height
  // Shading: light from above, following the pointer a little.
  float e = 1.0 / uRes.y;
  float h = figure(q);
  vec2 g = vec2(figure(q + vec2(e, 0.0)) - h, figure(q + vec2(0.0, e)) - h) / e;
  vec3 n = normalize(vec3(-g * 0.11, 1.0));
  vec3 L = normalize(vec3(uPointer.x * 0.6, 0.9 + uPointer.y * 0.3, 0.7));
  float shade = h * (0.15 + 1.25 * pow(max(dot(n, L), 0.0), 1.5));
  shade = pow(clamp(shade, 0.0, 1.0), 1.35 / max(0.2, uContrast));   // deep shadows, bright lit folds
  shade *= 1.0 - 0.08 * min(band, 6.0);           // outer frames fade a little
  float edgeAmt = clamp(length(g) * 0.012, 0.0, 1.0);

  // Dots: one per cell, sized by brightness, with a highlight on the upper side (embossed beads).
  float cell = uDotPx;
  vec2 dir = normalize(g + 1e-5);
  float off = uChroma * 1.4 * edgeAmt;            // per-channel shift on bright edges
  vec3 rgb;
  for (int c = 0; c < 3; c++) {
    float sh = float(c - 1) * off;
    vec2 cp = (fc + dir * sh * cell * 0.4) / cell;
    vec2 id = floor(cp), lc = fract(cp) - 0.5;
    lc += (vec2(h21(id), h21(id + 3.1)) - 0.5) * 0.18;
    float r = 0.5 * sqrt(shade) * (0.75 + 0.35 * h21(id + 9.0));
    float dist = length(lc);
    float m = 1.0 - smoothstep(r - 0.08, r + 0.04, dist);
    m *= 0.75 + 0.35 * smoothstep(0.2, -0.3, lc.y - lc.x * 0.3);   // bead highlight toward the light
    rgb[c] = m;
  }
  // Fringe colours instead of plain RGB split, so they read warm on one side and cool on the other.
  float mid = rgb.g;
  vec3 col = uDot * mid * (0.5 + 1.1 * shade);
  col += uWarm * max(rgb.r - mid, 0.0) * 1.2 + uCool * max(rgb.b - mid, 0.0) * 1.2;
  // Thin glowing frame lines, with the same fringes.
  float line = edge * smoothstep(0.05, 0.4, shade);
  col += (uDot * 0.35 + mix(uCool, uWarm, step(0.0, p.y)) * 0.25 * uChroma) * line * 0.6;
  // Dispersion glow on the bright silhouette edges: warm where the edge faces down, cool where
  // it faces up or sideways, soft so it shows between the dots.
  float rim = smoothstep(0.15, 0.7, edgeAmt) * smoothstep(0.05, 0.5, shade + 0.2 * edgeAmt);
  vec3 tint = mix(uCool, uWarm, smoothstep(-0.4, 0.4, -dir.y));
  col += tint * rim * 0.32 * uChroma;
  // A faint sparkle of the brightest beads.
  col += uDot * pow(shade, 6.0) * 0.25;
  gl_FragColor = vec4(uBg + col, 1.0);
}
`;

export function create(container, options = {}) {
  const o = { ...defaults, ...options };
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (!(() => { const gl = document.createElement('canvas').getContext('webgl2'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return gl; })()) {   // probe, then free the probe's context
    container.style.background = o.background;
    return { dispose() {}, pause() {}, resume() {}, setOptions() {} };
  }

  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'default' });
  const maxPR = Math.min(window.devicePixelRatio || 1, o.maxPixelRatio);
  renderer.setPixelRatio(maxPR);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // colours in the shader are display colours
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', zIndex: '0', pointerEvents: 'none' });
  canvas.setAttribute('aria-hidden', 'true');
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.prepend(canvas);

  const srgb = (hex) => { const c = new THREE.Color(hex).getRGB(new THREE.Color(), THREE.SRGBColorSpace); return new THREE.Vector3(c.r, c.g, c.b); };
  const U = {
    uDot: { value: srgb(o.dot) }, uBg: { value: srgb(o.background) }, uWarm: { value: srgb(o.warm) }, uCool: { value: srgb(o.cool) },
    uRes: { value: new THREE.Vector2(1, 1) }, uPointer: { value: new THREE.Vector2() },
    uTime: { value: 0 }, uDotPx: { value: 5 }, uFrames: { value: o.frames }, uEcho: { value: o.echo },
    uContrast: { value: o.contrast }, uChroma: { value: o.chroma }, uMirror: { value: o.mirror ? 1 : 0 },
  };
  const material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: U, depthTest: false, depthWrite: false });
  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  quad.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  const mesh = new THREE.Mesh(quad, material); mesh.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(mesh);
  const cam = new THREE.Camera();

  function resize() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1, pr = renderer.getPixelRatio();
    renderer.setSize(w, h, false);
    U.uRes.value.set(w * pr, h * pr);
    // About 5.5 CSS pixels per dot on a 900px-tall screen, scaled with the screen height.
    U.uDotPx.value = Math.max(3, 6.5 * o.dotSize * pr * Math.max(0.7, h / 900));
    render();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);

  const pointer = new THREE.Vector2(), smooth = new THREE.Vector2(), ZERO = new THREE.Vector2();
  let pointerIn = false;
  function onPointer(e) {
    const rect = container.getBoundingClientRect();
    pointerIn = !(e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom);
    if (pointerIn) pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
    kick();
  }
  window.addEventListener('pointermove', onPointer, { passive: true });

  function render() {
    U.uPointer.value.copy(smooth).multiplyScalar(o.follow);
    renderer.render(scene, cam);
  }

  let raf = 0, running = false, visible = true, last = 0, slow = 0, fast = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = (now - last) / 1000;
    if (dt < 1 / o.fps - 0.002) return;
    last = now;
    const pr = renderer.getPixelRatio();
    if (dt > 1.5 / o.fps) { fast = 0; if (++slow > 15 && pr > o.minPixelRatio) { renderer.setPixelRatio(Math.max(o.minPixelRatio, pr * 0.85)); resize(); slow = 0; } }
    else { slow = 0; if (++fast > 150 && pr < maxPR) { renderer.setPixelRatio(Math.min(maxPR, pr * 1.1)); resize(); fast = 0; } }
    const step = Math.min(dt, 0.1);
    smooth.lerp(pointerIn ? pointer : ZERO, 1 - Math.exp(-step * 2.5));
    if (!reduceMotion) U.uTime.value += step * o.speed;
    render();
    if ((reduceMotion || o.speed === 0) && smooth.distanceToSquared(pointerIn ? pointer : ZERO) < 1e-6) stop();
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
      for (const [k, u] of [['dot', 'uDot'], ['background', 'uBg'], ['warm', 'uWarm'], ['cool', 'uCool']]) if (k in next) U[u].value.copy(srgb(o[k]));
      for (const [k, u] of [['frames', 'uFrames'], ['echo', 'uEcho'], ['contrast', 'uContrast'], ['chroma', 'uChroma']]) if (k in next) U[u].value = o[k];
      if ('mirror' in next) U.uMirror.value = o.mirror ? 1 : 0;
      if ('dotSize' in next) resize();
      if ('time' in next) U.uTime.value = o.time;
      render();
      kick();
    },
    dispose() {
      stop(); ro.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onPointer);
      quad.dispose(); material.dispose(); renderer.dispose(); canvas.remove();
    },
  };
}
