/**
 * Pane — a pane of clear glass, just a hairline frame catching the light, stands on a fabric-covered base in front of a planet
 * horizon at sunrise: a white-violet glow pours over the curved edge and fades out along it
 *
 * Drawn in one full-screen shader (three.js). Colours are display values. The pointer moves the sunrise along the horizon.
 *
 * Usage:
 *   import { create } from './effects/pane/pane.js';
 *   const fx = create(document.querySelector('.hero'));
 *
 * This copy (Nocta pages) adds a `led` colour for the dot on the base, a `shift` (moves the scene down, in frame units), setOptions(next, { quiet }),
 * fx.toScreen(x, y) and fx.paneRect().
 *
 * Light: one pass, 30 fps cap, capped pixel ratio, stops off screen and in hidden tabs; with
 * prefers-reduced-motion it holds still.
 */
import * as THREE from 'three';

export const defaults = {
  'bg': '#000000',
  'glow': '#5b4fd0',
  'pane': '#9a9ab4',
  'puck': '#3d4266',
  'led': '#999eb3',
  'horizon': 293.0,
  'curve': 1550.0,
  'spread': 1.0,
  'intensity': 1.0,
  'frame': true,
  'base': true,
  'zoom': 1.0,
  'shift': 0.0,
  'speed': 1,
  'fps': 30,
  'maxPixelRatio': 1.5
};

export const controls = [
  {
    'key': 'intensity',
    'label': 'Light',
    'min': 0,
    'max': 2,
    'step': 0.01
  },
  {
    'key': 'spread',
    'label': 'Glow width',
    'min': 0.4,
    'max': 2.5,
    'step': 0.01
  },
  {
    'key': 'horizon',
    'label': 'Horizon height',
    'min': 150,
    'max': 450,
    'step': 1
  },
  {
    'key': 'curve',
    'label': 'Planet radius',
    'min': 600,
    'max': 4000,
    'step': 10
  },
  {
    'key': 'frame',
    'label': 'Glass frame',
    'type': 'toggle'
  },
  {
    'key': 'base',
    'label': 'Base',
    'type': 'toggle'
  },
  {
    'key': 'zoom',
    'label': 'Zoom',
    'min': 0.5,
    'max': 2,
    'step': 0.01
  },
  {
    'key': 'speed',
    'label': 'Drift',
    'min': 0,
    'max': 3,
    'step': 0.05
  },
  {
    'key': 'glow',
    'label': 'Glow',
    'type': 'color'
  },
  {
    'key': 'pane',
    'label': 'Frame',
    'type': 'color'
  },
  {
    'key': 'puck',
    'label': 'Base',
    'type': 'color'
  }
];

let webgl2;
function hasWebGL2() {
  if (webgl2 === undefined) {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2'); webgl2 = !!gl; gl?.getExtension('WEBGL_lose_context')?.loseContext();
    if (!gl) console.warn('[webgl] The browser refused a WebGL 2 context. Check chrome://gpu; if WebGL shows as blocked, fully quit and reopen the browser.');
  }
  return webgl2;
}

const FRAGMENT = /* glsl */ `
precision highp float;
uniform vec2 uRes, uMouse;
uniform float uTime, uPtr;
uniform vec3 u_bg;
uniform vec3 u_glow;
uniform vec3 u_pane;
uniform vec3 u_puck;
uniform vec3 u_led;
uniform float u_horizon;
uniform float u_curve;
uniform float u_spread;
uniform float u_intensity;
uniform float u_frame;
uniform float u_base;
uniform float u_zoom;
uniform float u_shift;
uniform float u_speed;
uniform float u_fps;
uniform float u_maxPixelRatio;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
float sq(float x) { return x * x; }
// the reference's 1200 x 600 frame, contained and centred; y down
vec2 P; float SC;
float sdBox(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
void main() {
  vec2 uv = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  SC = min(uRes.x / 1200.0, uRes.y / 600.0) * u_zoom;
  P = (uv - 0.5 * uRes) / SC + vec2(600.0, 300.0 - u_shift);
  float px = 1.0 / SC;                                   // one screen pixel, in frame units
  float t = uTime;
  // the planet: a great circle whose top is at y = horizon; the light sits behind it at x = sun
  float sun = 600.0 + (uMouse.x - 0.5) * 420.0 * uPtr + 30.0 * sin(t * 0.07);
  float R = u_curve, top = u_horizon + 6.0 * sin(t * 0.21);
  float dx = P.x - 600.0;
  float k = clamp(dx / R, -1.0, 1.0), arcY = top + R * (1.0 - sqrt(1.0 - k * k));
  float e = arcY - P.y;                                  // > 0 above the planet's edge
  float sx = P.x - sun;
  float breathe = 1.0 + 0.06 * sin(t * 0.5);
  float A = exp(-pow(abs(sx) / 423.0, 4.0)) * breathe;               // the edge line, brightest under the light
  float G = exp(-sq(sx / (330.0 * u_spread))) * breathe;        // the glow above it
  vec3 white = vec3(1.0), violet = u_glow;
  vec3 col = u_bg;
  if (e > 0.0) {
    // a glow behind the planet: an ellipse round the light that falls off faster sideways than upward
    float dd = length(vec2(sx * 1.35 / u_spread, (P.y - top) * 1.9));
    float dc = length(vec2(sx * 0.55 / u_spread, (P.y - top) * 2.6));     // the white core, stretched along the horizon
    float g = 0.6 * exp(-e / 22.0) * G + (0.8 * exp(-dc / 75.0) + 0.8 * exp(-dd / 290.0)) * breathe;
    col += mix(violet, white, exp(-dc / 110.0)) * g * u_intensity;
  }
  // the lit rim of the planet: a hairline, white at the light, violet out at the sides
  float line = exp(-sq(e / max(1.3, 0.9 * px)));
  col += mix(violet * 1.2, white, A) * line * (A + 0.05 * exp(-sq(sx / 520.0))) * u_intensity;
  col += violet * 0.25 * exp(min(e, 0.0) / 3.0) * step(e, 0.0) * A;   // a whisper of light just under the rim
  // the glass pane: a hairline frame catching the light, a faint haze within
  if (u_frame > 0.5) {
    vec2 fc = vec2(600.0, 261.0), fh = vec2(305.0, 186.0);
    float d = sdBox(P - fc, fh);
    float lit = 0.55 + 0.6 * G * exp(-max(P.y - top, 0.0) / 60.0) * exp(-abs(P.y - arcY) / 90.0);
    col += u_pane * exp(-sq(d / max(0.75, 0.75 * px))) * lit;
    col += u_pane * 0.035 * step(d, 0.0) * (0.4 + G) * smoothstep(-2.0, 2.0, e);
  }
  // the base: a fabric-covered puck in front of the pane
  if (u_base > 0.5) {
    float bx = abs(P.x - 600.0) / 107.0;
    float yTop = 422.0, yBot = 480.0 + 7.0 * sqrt(max(1.0 - bx * bx, 0.0));
    float inSide = (1.0 - smoothstep(1.0 - 1.2 * px / 107.0, 1.0, bx)) * smoothstep(yTop - 0.6, yTop + 0.6, P.y) * (1.0 - smoothstep(yBot - 0.8, yBot + 0.8, P.y));
    float shade = sqrt(max(1.0 - bx * bx, 0.0));
    vec3 fab = u_puck * (0.42 + 0.68 * shade) * (0.9 + 0.1 * smoothstep(yBot, yTop, P.y));
    fab *= 0.94 + 0.12 * hash(floor(P * 1.4));
    fab += vec3(0.05, 0.05, 0.08) * exp(-abs(P.y - yTop) / 2.5) * shade;      // the light along its top edge
    float dot = (1.0 - smoothstep(1.0, 1.8, abs(P.x - 600.0))) * (1.0 - smoothstep(1.0, 1.8, abs(P.y - 447.0)));
    fab += u_led * dot;
    col = mix(col, fab, inSide);
    // its soft shadow on the floor
    col *= 1.0 - 0.4 * exp(-sq((P.y - 492.0) / 7.0)) * smoothstep(1.3, 0.6, bx);
  }
  col += (hash(gl_FragCoord.xy + fract(t) * 17.0) - 0.5) * 0.012;
  gl_FragColor = vec4(col, 1.0);
}

`;

export function create(container, options = {}) {
  const o = { ...defaults, ...options };
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.style.background ||= '#000000';
  if (!hasWebGL2()) {
    container.style.background = `radial-gradient(ellipse 45% 30% at 50% 52%, rgba(200,195,255,.75), rgba(90,80,160,.25) 45%, transparent 70%), #000`;
    return { dispose() {}, pause() {}, resume() {}, setOptions() {} };
  }
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'default' });
  const pr = Math.min(window.devicePixelRatio || 1, o.maxPixelRatio);
  renderer.setPixelRatio(pr);
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'A hairline glass frame on a round base, in front of a glowing planet horizon');
  container.prepend(canvas);

  // every colour and number option becomes a uniform (u_<name>)
  const U = { uRes: { value: new THREE.Vector2(1, 1) }, uMouse: { value: new THREE.Vector2(0.5, 0.5) }, uTime: { value: 0 }, uPtr: { value: 0 } };
  const isColor = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
  function sync() {
    for (const [k, v] of Object.entries(o)) {
      if (isColor(v)) { (U['u_' + k] ||= { value: new THREE.Color() }).value.set(v).convertLinearToSRGB(); }
      else if (typeof v === 'number') (U['u_' + k] ||= { value: 0 }).value = v;
      else if (typeof v === 'boolean') (U['u_' + k] ||= { value: 0 }).value = v ? 1 : 0;
    }
  }
  sync();
  
  const mat = new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAGMENT, uniforms: U, depthTest: false, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); mesh.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(mesh);
  const cam = new THREE.Camera();

  function resize() { const w = container.clientWidth || 1, h = container.clientHeight || 1; renderer.setSize(w, h, false); U.uRes.value.set(w * pr, h * pr); render(); }
  const ro = new ResizeObserver(resize);
  const goal = new THREE.Vector2(0.5, 0.5); let ptrGoal = 0;
  function onPointer(e) {
    const r = container.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const inside = x >= 0 && x <= 1 && y >= 0 && y <= 1;
    if (inside) goal.set(x, y);
    ptrGoal = inside ? 1 : 0; kick();
  }
  window.addEventListener('pointermove', onPointer, { passive: true });

  function render() { renderer.render(scene, cam); }
  let raf = 0, running = false, visible = true, last = 0, t = 0;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = (now - last) / 1000; if (dt < 1 / o.fps - 0.002) return; last = now;
    const step = Math.min(dt, 0.1); t += reduceMotion ? 0 : step * o.speed;
    U.uTime.value = t;
    U.uMouse.value.lerp(goal, 1 - Math.exp(-step * 3));
    U.uPtr.value += (ptrGoal - U.uPtr.value) * (1 - Math.exp(-step * 2));
    render();
  }
  function kick() { if (running || !visible || document.hidden) return; running = true; last = performance.now(); raf = requestAnimationFrame(loop); }
  function stop() { cancelAnimationFrame(raf); running = false; }
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? kick() : stop(); });
  const onVis = () => { document.hidden ? stop() : kick(); };
  document.addEventListener('visibilitychange', onVis);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); });
  canvas.addEventListener('webglcontextrestored', () => { resize(); kick(); });
  ro.observe(container); io.observe(container);
  resize(); kick();

  return {
    pause: stop, resume: kick,
    // { quiet: true } only updates the uniforms and lets the running loop draw them (for per-frame tweens)
    setOptions(next, { quiet = false } = {}) { Object.assign(o, next); sync(); if (!quiet || !running) render(); kick(); },
    // where a point of the 1200 x 600 reference frame lands in the container, in CSS pixels
    toScreen(x, y) {
      const w = container.clientWidth, h = container.clientHeight, sc = Math.min(w / 1200, h / 600) * o.zoom;
      return { x: w / 2 + (x - 600) * sc, y: h / 2 + (y - 300 + o.shift) * sc, scale: sc };
    },
    // the glass pane's rectangle in the container, in CSS pixels
    paneRect() {
      const a = this.toScreen(295, 75), b = this.toScreen(905, 447);
      return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
    },
    get options() { return { ...o }; },
    dispose() {
      stop(); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onPointer); 
      mesh.geometry.dispose(); mat.dispose(); renderer.dispose(); canvas.remove();
    },
  };
}
