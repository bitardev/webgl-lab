/**
 * Ripple — a polished chrome ball hovers just above a calm, pale blue-grey liquid. Soft concentric rings spread out
 * from under it; the ball mirrors the pale sky, a dark ring and core above it, and the rings of the water below; a soft
 * bluish shadow sits on the surface under it. Strong depth of field: the ball is sharp, the ripples melt in front and behind.
 *
 * It's 3D, ray traced in one full-screen shader (three.js): a real camera looking down at ~33°, an analytic sphere,
 * and a water plane whose normal comes from radial sine waves. The water is lit by what it reflects (a sky that runs
 * from the dark blue-grey of the troughs at the horizon to near-white overhead), so each ring turns dark on the slope
 * that faces away and bright on the one that faces the camera. The ball is chrome (Schlick Fresnel over a pale, faintly
 * blue tint): rays that go up see a painted sky (white with a dark spot and ring overhead, like a black ceiling light),
 * rays that go down hit the same water, shadow included. Depth of field is done analytically: each ring's contrast
 * is damped by exp(-(blur·phase gradient)²/2), the exact Gaussian blur of a sine, using the thin-lens circle of
 * confusion at that distance and the ring's on-screen spacing (from derivatives), so the blur costs nothing.
 *
 * The rings travel outward continuously and the ball bobs; pointer clicks (and a slow trail while moving) drop new
 * rings where you point.
 *
 * Usage:
 *   import { create } from './effects/ripple/ripple.js';
 *   const fx = create(document.querySelector('.hero'), { speed: 0.8 });
 *   fx.drop(0.3, 0.7);   // drop a ripple at a point of the view (fractions of width / height)
 *
 * Light: one pass, no textures, no shadow maps, no post-processing; 30 fps cap, capped pixel ratio, stops off screen
 * and in hidden tabs; with prefers-reduced-motion it holds still.
 */
import * as THREE from 'three';

export const defaults = {
  water: '#d5dde8',     // the surface where it's flat / crests
  trough: '#6f84a3',    // the dark side of each ring
  shadow: '#5d7494',    // the ball's shadow on the water
  sky: '#f6f8fb',       // what the ball reflects overhead
  ink: '#05070c',       // the dark spot and ring reflected in the ball
  tint: '#e4e9f1',      // chrome tint
  bg: '#d5dde8',        // haze far away (and the fallback background)
  frequency: 1,         // rings per unit (1 = as in the reference)
  amplitude: 1,         // ring height
  speed: 1,             // how fast the rings travel
  blur: 1,              // depth of field strength
  bob: 1,               // how much the ball bobs
  size: 0.145,          // ball radius as a fraction of the view height
  x: 0.488, y: 0.435,   // ball position (fractions of the view)
  pitch: 33,            // camera looking down (degrees)
  height: 1.9,          // ball centre above the water (in ball radii)
  drops: true,          // pointer drops ripples
  lift: 0,              // extra ball height (in ball radii) that eases in without moving the camera (breathing)
  fps: 30,
  maxPixelRatio: 1.5,
};

export const controls = [
  { key: 'frequency', label: 'Ring frequency', min: 0.4, max: 2.5, step: 0.01 },
  { key: 'amplitude', label: 'Amplitude', min: 0, max: 2.5, step: 0.01 },
  { key: 'speed', label: 'Speed', min: 0, max: 3, step: 0.05 },
  { key: 'blur', label: 'Depth of field', min: 0, max: 2.5, step: 0.01 },
  { key: 'bob', label: 'Bob', min: 0, max: 3, step: 0.05 },
  { key: 'height', label: 'Hover height', min: 1.05, max: 3, step: 0.01 },
  { key: 'pitch', label: 'Camera angle', min: 12, max: 60, step: 0.5 },
  { key: 'size', label: 'Ball size', min: 0.06, max: 0.3, step: 0.005 },
  { key: 'drops', label: 'Pointer drops ripples', type: 'toggle' },
  { key: 'water', label: 'Water', type: 'color' },
  { key: 'trough', label: 'Troughs', type: 'color' },
  { key: 'shadow', label: 'Shadow', type: 'color' },
  { key: 'sky', label: 'Sky', type: 'color' },
  { key: 'ink', label: 'Dark reflection', type: 'color' },
  { key: 'bg', label: 'Background haze', type: 'color' },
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

const NDROPS = 8;
const K0 = 1.6;          // base wavenumber (rad per ball radius) fitted to the reference ring spacing
const FOV = 30;           // vertical field of view (degrees)

const FRAGMENT = /* glsl */ `
precision highp float;
#define NDROPS ${NDROPS}
uniform vec2 uRes, uCenter;
uniform float uTime, uScale, uTan, uFocus, uBallY;
uniform vec3 uCam, uF, uR, uU;
uniform vec4 uDrops[NDROPS];
uniform vec3 u_water, u_trough, u_shadow, u_sky, u_ink, u_tint, u_bg;
uniform float u_frequency, u_amplitude, u_blur, u_height;

const float PI = 3.14159265;
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }

// water slope (dh/dx, dh/dz) at p; 'px' = world units per pixel along the surface there (for the blur), coc = blur in px
vec2 slope(vec2 p, float px, float coc) {
  float k = ${K0.toFixed(3)} * u_frequency;
  float r = length(p) + 1e-4;
  // continuous rings from under the ball, slowly losing height with distance
  float env = u_amplitude * 0.185 * (0.55 + 0.45 * exp(-r * 0.03)) * smoothstep(0.0, 1.4, r);
  float g = coc * k * px;                       // phase change across the blur radius
  float att = exp(-0.5 * g * g);
  float ph = k * r - uTime * 1.6;
  vec2 s = (env * k * att * cos(ph)) * (p / r);
  // second, longer swell so it isn't a perfect sine
  float k2 = k * 0.5;
  float g2 = coc * k2 * px;
  s += (0.35 * env * k2 * exp(-0.5 * g2 * g2) * cos(k2 * r - uTime * 1.1 + 1.3)) * (p / r);
  // dropped rings: a travelling packet that fades
  for (int i = 0; i < NDROPS; i++) {
    vec4 d = uDrops[i];
    if (d.w <= 0.0) continue;
    float age = uTime - d.z;
    vec2 q = p - d.xy; float rr = length(q) + 1e-4;
    float front = age * 2.2;
    float kd = k * 1.15;
    float pk = exp(-pow((rr - front) / (1.2 + age * 0.35), 2.0)) * exp(-age * 0.28) * d.w;
    float gd = coc * kd * px;
    s += (pk * 0.09 * u_amplitude * kd * exp(-0.5 * gd * gd) * cos(kd * (rr - front))) * (q / rr) / (1.0 + 0.15 * rr);
  }
  return s;
}

// what the water reflects: dark blue-grey at the horizon to near white overhead
vec3 waterSky(vec3 r) {
  float e = clamp(r.y, -0.2, 1.0);
  vec3 hi = lin(u_water) * 1.14, lo = lin(u_trough);
  return mix(lo, hi, smoothstep(0.1, 0.9, e));
}

// soft shadow of the ball on the water at point p (light from above, a little behind the ball)
float shadowAt(vec2 p) {
  vec3 L = normalize(vec3(0.0, 1.0, -0.22));
  vec3 C = vec3(0.0, uBallY, 0.0);
  vec3 P = vec3(p.x, 0.0, p.y);
  vec3 w = C - P; float t = dot(w, L);
  float d = length(w - L * t);
  float soft = 0.22 + 0.18 * t;
  return (1.0 - smoothstep(1.0 - soft * 1.2, 1.0 + soft, d)) * smoothstep(0.0, 0.3, t);
}

vec3 shadeWater(vec3 P, vec3 V, float px, float coc) {
  vec2 s = slope(P.xz, px, coc);
  vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
  vec3 r = reflect(V, n);
  vec3 col = waterSky(r);
  float sh = shadowAt(P.xz);
  col = mix(col, lin(u_shadow) * 0.75, sh * 0.95);
  // haze with distance
  float dist = length(P - uCam);
  col = mix(col, lin(u_bg), smoothstep(14.0, 60.0, dist) * 0.55);
  return col;
}

// the sky the ball reflects (painted): white overhead, a pale blue-grey horizon, a dark spot nearly overhead
// (tilted toward the camera) wrapped in navy, and a thin dark ring around it, heavier on the left
vec3 ballSky(vec3 r) {
  vec3 col = mix(lin(u_water) * 0.95, lin(u_sky) * 1.2, smoothstep(-0.02, 0.2, r.y));
  // the dark spot: black right overhead, fading through navy and blue toward the camera side
  float a = acos(clamp(dot(r, normalize(vec3(0.0, 1.0, 0.3))), -1.0, 1.0));
  float af = a * (1.0 - 0.42 * max(r.z, 0.0)) * (1.0 + 0.25 * max(-r.z, 0.0));
  col = mix(col, lin(vec3(0.42, 0.53, 0.68)), smoothstep(1.05, 0.6, af));
  col = mix(col, lin(vec3(0.12, 0.22, 0.39)), smoothstep(0.85, 0.4, af));
  col = mix(col, lin(u_ink), smoothstep(0.52, 0.15, af));
  // a thin dark line just above the horizon on the left (the dark rim of the water around the ball)
  float line = exp(-pow((r.y - 0.05) / (0.05 + 0.08 * max(-r.x, 0.0)), 2.0)) * smoothstep(0.35, -0.35, r.x) * smoothstep(-0.75, -0.1, r.z);
  col = mix(col, lin(u_ink), line * 0.95);
  return col;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - uCenter) / uScale;
  vec3 V = normalize(uF + (uv.x * uR + uv.y * uU) * uTan);
  float pxW = uTan / uScale;                         // radians per pixel
  vec3 C = vec3(0.0, uBallY, 0.0);
  float focus = uFocus;
  // aperture: blur in px = A * |1 - focus/dist|
  float A = u_blur * 20.0 * uScale / 375.0;

  vec3 col;
  // water under this pixel
  float tw = -uCam.y / V.y;
  vec3 P = uCam + V * tw;
  float cosI = abs(V.y);
  float pxSurf = tw * pxW / max(cosI, 0.05);         // world units per pixel along the view on the surface (worst axis)
  float cocW = tw < focus ? A * 0.6 * (focus / tw - 1.0) : A * (1.0 - focus / tw) * (1.0 + 0.8 * (tw / focus - 1.0));
  col = V.y < 0.0 ? shadeWater(P, V, pxSurf, cocW) : lin(u_bg);

  // the ball
  vec3 oc = uCam - C;
  float b = dot(oc, V), c = dot(oc, oc) - 1.0;
  float h = b * b - c;
  float dperp = sqrt(max(dot(oc, oc) - b * b, 0.0));
  float edgePx = (1.0 - dperp) / (length(oc) * pxW);
  float cover = clamp(edgePx / 1.6 + 0.5, 0.0, 1.0);
  if (cover > 0.0) {
    float t = -b - sqrt(max(h, 0.0));
    vec3 X = uCam + V * t;
    vec3 N = normalize(X - C);
    if (h < 0.0) N = normalize(oc + V * (-b) ); // rim
    // the ball sees the water only below a slightly lowered horizon (as if the surface curved away a little)
    vec3 R = normalize(reflect(V, N) + vec3(0.0, 0.14, 0.0));
    vec3 env;
    if (R.y < 0.0) {
      float tt = -X.y / R.y;
      vec3 Q = X + R * tt;
      env = shadeWater(Q, R, 0.05 + tt * 0.03, 8.0);
      // close to the ball the water is in its own shadow and reflection: darker
      env *= mix(1.0, 0.8, exp(-length(Q.xz) * 0.6));
    } else env = ballSky(R);
    float ct = clamp(dot(-V, N), 0.0, 1.0);
    vec3 F0 = lin(u_tint) * 0.92;
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - ct, 5.0);
    vec3 ball = env * F;
    col = mix(col, ball, cover);
  }
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  // tiny dither against banding
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  col += (n - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

export function create(container, options = {}) {
  const o = { ...defaults, ...options };
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.style.background ||= o.bg;
  if (!hasWebGL2()) {
    container.style.background = `radial-gradient(circle at ${o.x * 100}% ${o.y * 100}%, #fff 0, ${o.trough} 9%, transparent 14%), repeating-radial-gradient(ellipse 160% 60% at ${o.x * 100}% 70%, ${o.water} 0 40px, ${o.trough} 80px, ${o.water} 120px)`;
    return { dispose() {}, pause() {}, resume() {}, setOptions() {}, drop() {} };
  }
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'default' });
  const pr = Math.min(window.devicePixelRatio || 1, o.maxPixelRatio);
  renderer.setPixelRatio(pr);
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'A chrome ball hovering over pale rippling water');
  container.prepend(canvas);

  const U = {
    uRes: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2() }, uTime: { value: 0 },
    uScale: { value: 1 }, uTan: { value: Math.tan(FOV / 2 * Math.PI / 180) }, uFocus: { value: 13 }, uBallY: { value: 1.9 },
    uCam: { value: new THREE.Vector3() }, uF: { value: new THREE.Vector3() }, uR: { value: new THREE.Vector3(1, 0, 0) }, uU: { value: new THREE.Vector3() },
    uDrops: { value: Array.from({ length: NDROPS }, () => new THREE.Vector4(0, 0, 0, 0)) },
  };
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

  // camera: looks at the ball's rest position from `pitch` degrees above, at the distance that makes the ball `size` tall
  let W = 1, H = 1;
  function place() {
    const p = o.pitch * Math.PI / 180, tanH = U.uTan.value;
    const D = 1 / (o.size * 2 * tanH);
    const sp = Math.sin(p), cp = Math.cos(p);
    U.uCam.value.set(0, o.height + D * sp, D * cp);
    U.uF.value.set(0, -sp, -cp); U.uU.value.set(0, cp, -sp);
    U.uFocus.value = D;
    const scale = Math.min(H, W * 1.25) * 0.5;
    U.uScale.value = scale;
    // the ball sits at (x, y) of the view; on tall screens it moves toward the middle so the rings fill the frame
    const yy = W < H ? Math.min(o.y, 0.42) : o.y;
    U.uCenter.value.set(o.x * W, (1 - yy) * H);
  }
  function resize() { const w = container.clientWidth || 1, h = container.clientHeight || 1; renderer.setSize(w, h, false); W = w * pr; H = h * pr; U.uRes.value.set(W, H); place(); render(); }
  const ro = new ResizeObserver(resize);

  // pointer → point on the water
  let t = 0, dropIdx = 0, lastTrail = 0;
  function toWater(fx, fy) {
    const px = fx * W, py = (1 - fy) * H;
    const ux = (px - U.uCenter.value.x) / U.uScale.value, uy = (py - U.uCenter.value.y) / U.uScale.value;
    const v = U.uF.value.clone().addScaledVector(U.uR.value, ux * U.uTan.value).addScaledVector(U.uU.value, uy * U.uTan.value).normalize();
    if (v.y > -0.01) return null;
    const s = -U.uCam.value.y / v.y;
    return [U.uCam.value.x + v.x * s, U.uCam.value.z + v.z * s];
  }
  function drop(fx, fy, amp = 1) {
    const q = toWater(fx, fy); if (!q) return;
    U.uDrops.value[dropIdx].set(q[0], q[1], t, amp); dropIdx = (dropIdx + 1) % NDROPS; kick();
  }
  // drop a ring right under the ball (water point at the origin)
  function pulse(amp = 1) { U.uDrops.value[dropIdx].set(0, 0, t, amp); dropIdx = (dropIdx + 1) % NDROPS; kick(); }
  function rel(e) { const r = container.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; }
  function onDown(e) { if (!o.drops) return; const [x, y] = rel(e); if (x < 0 || x > 1 || y < 0 || y > 1) return; drop(x, y, 1.4); }
  function onMove(e) {
    if (!o.drops || reduceMotion) return; const [x, y] = rel(e); if (x < 0 || x > 1 || y < 0 || y > 1) return;
    if (t - lastTrail > 0.9) { lastTrail = t; drop(x, y, 0.45); }
  }
  container.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: true });

  function render() { renderer.render(scene, cam); }
  let raf = 0, running = false, visible = true, last = 0, curLift = o.lift;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = (now - last) / 1000; if (dt < 1 / o.fps - 0.002) return; last = now;
    const step = Math.min(dt, 0.1);
    t += reduceMotion ? 0 : step * o.speed;
    U.uTime.value = t;
    curLift += (o.lift - curLift) * Math.min(1, step * 2.2);
    U.uBallY.value = o.height + curLift + o.bob * 0.06 * Math.sin(t * 0.9) + o.bob * 0.02 * Math.sin(t * 2.1 + 1);
    // free finished drops
    for (const d of U.uDrops.value) if (d.w > 0 && t - d.z > 18) d.w = 0;
    render();
    if (reduceMotion) stop();
  }
  function kick() { if (running || !visible || document.hidden) return; running = true; last = performance.now() - 1000; raf = requestAnimationFrame(loop); }
  function stop() { cancelAnimationFrame(raf); running = false; }
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? kick() : stop(); });
  const onVis = () => { document.hidden ? stop() : kick(); };
  document.addEventListener('visibilitychange', onVis);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); });
  canvas.addEventListener('webglcontextrestored', () => { resize(); kick(); });
  ro.observe(container); io.observe(container);
  U.uBallY.value = o.height;
  resize(); kick();

  return {
    pause: stop, resume: kick, drop, pulse,
    // where the ball's rest centre sits in the view (fractions of width / height) and its radius as a fraction of the height
    ballScreen() { return { x: U.uCenter.value.x / W, y: 1 - U.uCenter.value.y / H, r: U.uScale.value * o.size * 2 / H }; },
    setOptions(next) { Object.assign(o, next); sync(); place(); if (!running) render(); kick(); },
    dispose() {
      stop(); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis);
      container.removeEventListener('pointerdown', onDown); window.removeEventListener('pointermove', onMove);
      mesh.geometry.dispose(); mat.dispose(); renderer.dispose(); canvas.remove();
    },
  };
}
