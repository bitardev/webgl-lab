/**
 * Glass Knot — a slowly turning trefoil knot of clear glass with a deep blue
 * core, glowing cyan veins and sparkles flowing through it. The glass really
 * refracts the core, reflects a soft studio and has a faint rainbow sheen on
 * its edges. The pointer turns the knot.
 *
 * Usage:
 *   import { create } from './effects/knot/knot.js';
 *   const knot = create(document.querySelector('.hero'));
 *
 * Quality:
 *  - reflections from a real HDR photo of a bright hall (env/royal_esplanade_1k.hdr,
 *    Poly Haven, CC0), with a small built-in studio used until it has loaded
 *  - bloom post-processing so the cyan veins and glass glints glow
 *  - needs the three.js add-ons in the import map: "three/addons/" -> three/examples/jsm/
 *
 * Built to stay as light as it can:
 *  - two meshes: a glowing core (custom shader) and a glass shell
 *    (three.js physical material with transmission, so it refracts the core)
 *  - bloom only picks up the very brightest pixels; it can be turned off
 *  - capped at 30 fps, stops when offscreen or the tab is hidden
 */
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const HDRI_URL = '/hdri/royal_esplanade_1k.hdr';

export const defaults = {
  background: '#ffffff',
  core: '#1a2bff',         // deep blue inside
  energy: '#00f2e6',       // glowing veins and sparkles
  rim: '#e9ecff',          // glass tint
  p: 2, q: 3,              // knot shape (2, 3 = trefoil)
  tube: 0.42,              // tube thickness
  coreSize: 0.78,          // core thickness relative to the glass
  energyAmount: 0.95,
  smoke: 1.0,              // smoky haze inside the core
  sheets: 1.0,             // sharp lightning sheets inside the core
  volumeSteps: 18,         // samples through the core (lower = cheaper, e.g. 10 on phones)      // brightness of the veins
  sparkle: 1.0,            // sparkles inside
  iridescence: 0.85,       // rainbow sheen on the glass edges
  speed: 1.0,              // rotation and flow speed
  follow: 1.0,             // how much the pointer turns the knot
  size: 1.0,
  hdri: true,              // reflections from the HDR photo (false = small built-in studio)
  bloom: 0.45,             // glow of the brightest parts (0 = off, saves the extra passes)
  fps: 30,
  maxPixelRatio: 2,
};

export const controls = [
  { key: 'speed', label: 'Speed', min: 0, max: 4, step: 0.05 },
  { key: 'tube', label: 'Thickness', min: 0.15, max: 0.6, step: 0.01 },
  { key: 'coreSize', label: 'Core', min: 0.3, max: 0.95, step: 0.01 },
  { key: 'energyAmount', label: 'Energy', min: 0, max: 3, step: 0.01 },
  { key: 'smoke', label: 'Smoke', min: 0, max: 3, step: 0.01 },
  { key: 'sheets', label: 'Lightning', min: 0, max: 3, step: 0.01 },
  { key: 'sparkle', label: 'Sparkle', min: 0, max: 3, step: 0.01 },
  { key: 'iridescence', label: 'Rainbow', min: 0, max: 1, step: 0.01 },
  { key: 'p', label: 'Knot p', min: 1, max: 7, step: 1 },
  { key: 'q', label: 'Knot q', min: 1, max: 9, step: 1 },
  { key: 'follow', label: 'Follow', min: 0, max: 3, step: 0.05 },
  { key: 'size', label: 'Size', min: 0.4, max: 1.6, step: 0.01 },
  { key: 'bloom', label: 'Bloom', min: 0, max: 2.5, step: 0.01 },
  { key: 'hdri', label: 'HDR light', type: 'toggle' },
];

// Core: a real volume. For every pixel the shader marches through the tube along the
// view ray (the tube is treated as locally straight, so the exit point is exact enough),
// gathering smoky blue haze and thin glowing cyan filaments at their true depth.
const CORE_VERTEX = /* glsl */ `
attribute vec3 aTangent;      // direction of the knot at this point
attribute vec3 aOffset;       // from the tube's center line to this surface point
varying vec3 vPos;
varying vec3 vT;
varying vec3 vOff;
varying vec3 vN;
varying vec3 vV;
void main(){
  vPos = position; vT = aTangent; vOff = aOffset;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;
const CORE_FRAGMENT = /* glsl */ `
uniform float uTime, uEnergy, uSparkle, uSmoke, uTubeR, uSheets;
uniform vec3 uCore, uGlow, uCamObj;
varying vec3 vPos;
varying vec3 vT;
varying vec3 vOff;
varying vec3 vN;
varying vec3 vV;

float hash(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise(vec3 p){
  p += 256.0;
  vec3 i = floor(p); vec3 f = p - i; f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y);
  float b = mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y);
  return mix(a, b, f.z);
}
float fbm(vec3 p){ return 0.5 * noise(p) + 0.3 * noise(p * 2.07 + 5.1) + 0.2 * noise(p * 4.13 + 9.7); }

void main(){
  float t = uTime;
  vec3 T = normalize(vT);
  vec3 e1 = normalize(vOff - T * dot(vOff, T));
  vec3 e2 = cross(T, e1);
  vec3 rd = normalize(vPos - uCamObj);
  // Distance the ray travels inside the tube (circle cross-section).
  float dy = dot(rd, e1), dz = dot(rd, e2);
  float len = clamp(-2.0 * uTubeR * dy / max(dy * dy + dz * dz, 1e-4), 0.0, 2.0 * uTubeR);

  const int STEPS = ${'${STEPS}'};
  float dt = len / float(STEPS);
  float jit = hash(vec3(gl_FragCoord.xy, t));          // breaks up step banding
  vec3 acc = vec3(0.0);
  float trans = 1.0;
  float prevSheet = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float s = (float(i) + jit) * dt;
    vec3 p = vPos + rd * s;
    // Radial position inside the tube (0 = center line, 1 = edge).
    vec3 q = vOff + rd * s; q -= T * dot(q, T);
    float rr = length(q) / uTubeR;
    // Swirling field.
    vec3 w = p * 2.2 + vec3(0.0, t * 0.12, t * 0.08);
    w += vec3(noise(w * 0.9 + t * 0.05), noise(w * 0.9 + 13.0), noise(w * 0.9 + 27.0)) * 1.6;
    float n = fbm(w);
    float smoke = smoothstep(0.42, 0.75, n);
    float fil = pow(1.0 - smoothstep(0.0, 0.028, abs(fbm(w * 1.7 + 3.0) - 0.5) * 0.7), 3.0);
    float zone = smoothstep(0.35, 0.7, noise(p * 1.1 + vec3(t * 0.04)));
    // Sparkles: tiny bright points scattered through the volume.
    float sp = step(0.9985, hash(floor(p * 70.0 + vec3(0.0, t * 2.0, 0.0)))) * zone;
    float lit = smoothstep(0.58, 0.85, noise(p * 0.8 + vec3(t * 0.03, 0.0, 0.0)));   // bright lit sheets inside
    vec3 hot = uGlow;
    vec3 emit = uGlow * smoke * zone * 0.12 * uSmoke + hot * fil * (0.8 + 11.0 * lit) * uEnergy + uGlow * lit * smoke * 0.8 * uSmoke + hot * sp * 22.0 * uSparkle;
    emit *= 1.0 - 0.4 * rr;                              // a little denser toward the center
    acc += trans * emit * dt / uTubeR;
    // Lightning sheets: big, slowly folding surfaces (where a low-frequency field crosses 0.5).
    // A crossing between two steps is a hit, so the sheets stay razor-sharp at any step count.
    vec3 ws = p * 1.15 + vec3(t * 0.05, -t * 0.035, t * 0.03);
    ws += vec3(noise(ws * 1.3 + 4.0), noise(ws * 1.3 + 17.0), noise(ws * 1.3 + 31.0)) * 0.7;
    float sh = noise(ws) * 0.65 + noise(ws * 2.3 + 8.0) * 0.35 - 0.5;
    if (i > 0 && sh * prevSheet < 0.0) {
      // Keep only what reads as lines: the sheet seen edge-on, and where it meets a second sheet.
      float k = abs(sh - prevSheet) / max(dt, 1e-4);              // how fast the ray crosses the sheet
      float graze = 1.0 - smoothstep(0.05, 0.45, k);                // ~1 only when seen edge-on
      float sh2 = noise(ws * 1.7 + vec3(11.0, t * 0.04, 5.0)) - 0.5;
      float meet = 1.0 - smoothstep(0.0, 0.018, abs(sh2));
      float line = max(pow(graze, 2.0), meet);
      float where = smoothstep(0.45, 0.75, noise(p * 0.7 + vec3(3.0, t * 0.02, 0.0)));   // only in some areas
      float flick = 0.7 + 0.3 * noise(vec3(p.x * 6.0, p.y * 6.0, t * 1.5));
      acc += trans * mix(uGlow, vec3(0.8, 1.0, 1.0), 0.4) * line * where * flick * 2.6 * uSheets;
    }
    prevSheet = sh;
    trans *= exp(-(0.5 + 2.2 * smoke * uSmoke) * dt / uTubeR);
  }

  float facing = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  // Deep blue body seen through the smoke: lighter where you look straight in.
  vec3 body = uCore * (0.07 + 0.65 * pow(facing, 2.2));
  body += vec3(0.35, 0.12, 0.9) * pow(1.0 - facing, 2.5) * 0.7;      // violet at the edges
  vec3 col = body * (0.3 + 0.7 * trans) + acc;
  gl_FragColor = vec4(col, 1.0);
}
`;

// Per-vertex frame for the core's volume: the knot's direction and the offset from its center line.
function addTubeFrame(geo, R, p, q, tubular, radial) {
  const curve = (u, out) => {
    const cu = Math.cos(u), su = Math.sin(u), quOverP = (q / p) * u, cs = Math.cos(quOverP);
    return out.set(R * (2 + cs) * 0.5 * cu, R * (2 + cs) * su * 0.5, R * Math.sin(quOverP) * 0.5);
  };
  const pos = geo.attributes.position;
  const tan = new Float32Array(pos.count * 3), off = new Float32Array(pos.count * 3);
  const c0 = new THREE.Vector3(), c1 = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const u = (i / tubular) * p * Math.PI * 2;
    curve(u, c0); curve(u + 0.001, c1);
    c1.sub(c0).normalize();
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      v.fromBufferAttribute(pos, k).sub(c0);
      tan.set([c1.x, c1.y, c1.z], k * 3);
      off.set([v.x, v.y, v.z], k * 3);
    }
  }
  geo.setAttribute('aTangent', new THREE.BufferAttribute(tan, 3));
  geo.setAttribute('aOffset', new THREE.BufferAttribute(off, 3));
}

// A tiny studio: light-grey room with a few soft light panels, baked into an environment map.
function studioEnvironment(renderer) {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: 0x8a8f9c, side: THREE.BackSide }));
  scene.add(room);
  const panel = (w, h, x, y, z, ry, rx, intensity) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(intensity, intensity, intensity), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0);
    scene.add(m);
  };
  panel(10, 4, 0, 9.5, 0, 0, Math.PI / 2, 6);       // big softbox above
  panel(3, 10, -9.5, 0, 2, Math.PI / 2, 0, 4);      // strip on the left
  panel(3, 10, 9.5, 1, -2, -Math.PI / 2, 0, 3);     // strip on the right
  panel(8, 2, 0, -3, 9.5, Math.PI, 0, 2.5);         // low front fill
  panel(2, 2, 4, 5, 9, Math.PI, 0, 9);              // small hot spot (sharp highlights)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return env;
}

export function create(container, options = {}) {
  const o = { ...defaults, ...options };
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (!(() => { const gl = document.createElement('canvas').getContext('webgl2'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return gl; })()) {   // probe, then free the probe's context
    container.style.backgroundColor = o.background;
    return { dispose() {}, pause() {}, resume() {}, setOptions() {} };
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'default' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, o.maxPixelRatio));
  renderer.setClearColor(o.background);
  // Neutral tone mapping keeps colors true; a final pass then lifts the white point so the
  // background comes out exactly white (bloom still sees the real HDR values first).
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', zIndex: '0', pointerEvents: 'none' });
  canvas.setAttribute('aria-hidden', 'true');
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.prepend(canvas);

  const scene = new THREE.Scene();
  const setBg = () => { scene.background = new THREE.Color(o.background); };
  setBg();
  const studio = studioEnvironment(renderer);
  scene.environment = studio;
  let hdriTex = null;
  function loadHdri() {
    if (!o.hdri || hdriTex) { scene.environment = o.hdri && hdriTex ? hdriTex : studio; render(); return; }
    new RGBELoader().setDataType(THREE.FloatType).load(HDRI_URL, (tex) => {
      // Studio look: make the photo cool white (no warm lamps) and cap its brightest
      // points, so highlights stay crisp white and never bloom into big spots.
      const d = tex.image.data;
      for (let i = 0; i < d.length; i += 4) {
        const l = Math.min(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2], 5);
        d[i] = l * 0.93; d[i + 1] = l * 0.97; d[i + 2] = l * 1.06;
      }
      // Blur: average down to 384x192, so reflections become smooth light shapes (no architecture).
      const W = tex.image.width, H = tex.image.height, w = 384, h = 192, fx = W / w, fy = H / h;
      const small = new Float32Array(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0, n = 0;
        for (let yy = Math.floor(y * fy); yy < Math.floor((y + 1) * fy); yy++) for (let xx = Math.floor(x * fx); xx < Math.floor((x + 1) * fx); xx++) {
          const k = (yy * W + xx) * 4; r += d[k]; g += d[k + 1]; b += d[k + 2]; n++;
        }
        const k = (y * w + x) * 4; small[k] = r / n; small[k + 1] = g / n; small[k + 2] = b / n; small[k + 3] = 1;
      }
      const soft = new THREE.DataTexture(small, w, h, THREE.RGBAFormat, THREE.FloatType);
      soft.mapping = THREE.EquirectangularReflectionMapping;
      soft.magFilter = soft.minFilter = THREE.LinearFilter;
      soft.needsUpdate = true;
      const pmrem = new THREE.PMREMGenerator(renderer);
      hdriTex = pmrem.fromEquirectangular(soft).texture;
      pmrem.dispose(); tex.dispose(); soft.dispose();
      if (o.hdri) { scene.environment = hdriTex; render(); }
    }, undefined, () => console.warn('Glass Knot: HDR light not found, using the built-in studio'));
  }
  scene.environmentRotation = new THREE.Euler(0, 1.2, 0);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0, 6);
  const group = new THREE.Group();
  scene.add(group);

  const coreUniforms = {
    uTime: { value: 0 }, uEnergy: { value: o.energyAmount }, uSparkle: { value: o.sparkle },
    uCore: { value: new THREE.Color(o.core) }, uGlow: { value: new THREE.Color(o.energy) },
    uSmoke: { value: o.smoke }, uSheets: { value: o.sheets }, uTubeR: { value: o.tube * o.coreSize }, uCamObj: { value: new THREE.Vector3() },
  };
  const coreMat = new THREE.ShaderMaterial({ vertexShader: CORE_VERTEX, fragmentShader: CORE_FRAGMENT.replace('${STEPS}', String(Math.max(4, Math.round(o.volumeSteps)))), uniforms: coreUniforms });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: o.rim, metalness: 0, roughness: 0.04,
    transmission: 1, thickness: 0.3, ior: 1.3,
    clearcoat: 1, clearcoatRoughness: 0.03,
    iridescence: o.iridescence, iridescenceIOR: 1.3, iridescenceThicknessRange: [200, 600],
    envMapIntensity: 1.15, specularIntensity: 1,
    attenuationColor: new THREE.Color('#5b4dff'), attenuationDistance: 2.2,
  });
  let core = null, glass = null;
  function buildKnot() {
    if (core) { group.remove(core, glass); core.geometry.dispose(); glass.geometry.dispose(); }
    const R = 1.0;
    glass = new THREE.Mesh(new THREE.TorusKnotGeometry(R, o.tube, 320, 48, o.p, o.q), glassMat);
    const coreGeo = new THREE.TorusKnotGeometry(R, o.tube * o.coreSize, 320, 32, o.p, o.q);
    addTubeFrame(coreGeo, R, o.p, o.q, 320, 32);
    coreUniforms.uTubeR.value = o.tube * o.coreSize;
    core = new THREE.Mesh(coreGeo, coreMat);
    group.add(core, glass);
    render();
  }

  // Post-processing: render, bloom on the brightest pixels, then tone mapping and color output.
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), o.bloom, 0.35, 1.1);   // threshold above white: the background never glows
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  // White point: Neutral tone mapping turns pure white into ~0.93; scale it back to 1.
  composer.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uWhite: { value: 0.94 } },   // Neutral tone mapping of 1.0, after sRGB encoding
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D tDiffuse; uniform float uWhite; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); gl_FragColor = vec4(min(c.rgb / uWhite, 1.0), c.a); }',
  }));

  function resize() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / h;
    // Keep the knot inside the shorter side of the screen.
    camera.position.z = (w / h < 1 ? 8.6 / (w / h) : 8.6) / o.size;
    camera.updateProjectionMatrix();
    render();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);

  const pointer = new THREE.Vector2(), smooth = new THREE.Vector2();
  function onPointer(e) {
    const rect = container.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) { pointer.set(0, 0); return; }
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
  }
  window.addEventListener('pointermove', onPointer, { passive: true });

  let spin = 0;
  function render() {
    if (!core) return;
    group.rotation.set(0.35 - smooth.y * 0.5 * o.follow, spin + smooth.x * 0.7 * o.follow, 0.15 + spin * 0.4);
    group.updateMatrixWorld();
    coreUniforms.uCamObj.value.copy(camera.position);
    core.worldToLocal(coreUniforms.uCamObj.value);
    if (o.bloom > 0) { bloom.strength = o.bloom; composer.render(); }
    else renderer.render(scene, camera);
  }

  let raf = 0, running = false, visible = true, last = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = (now - last) / 1000;
    if (dt < 1 / o.fps - 0.002) return;
    last = now;
    const step = Math.min(dt, 0.1);
    if (!reduceMotion) { spin += step * 0.12 * o.speed; coreUniforms.uTime.value += step * o.speed; }
    smooth.lerp(pointer, 1 - Math.exp(-step * 3));
    render();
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

  buildKnot();
  resize();
  loadHdri();
  kick();

  return {
    pause: stop,
    resume: kick,
    setOptions(next) {
      Object.assign(o, next);
      if ('energyAmount' in next) coreUniforms.uEnergy.value = o.energyAmount;
      if ('sparkle' in next) coreUniforms.uSparkle.value = o.sparkle;
      if ('smoke' in next) coreUniforms.uSmoke.value = o.smoke;
      if ('sheets' in next) coreUniforms.uSheets.value = o.sheets;
      if ('core' in next) coreUniforms.uCore.value.set(o.core);
      if ('energy' in next) coreUniforms.uGlow.value.set(o.energy);
      if ('rim' in next) glassMat.color.set(o.rim);
      if ('iridescence' in next) glassMat.iridescence = o.iridescence;
      if ('background' in next) { renderer.setClearColor(o.background); setBg(); }
      if (['tube', 'coreSize', 'p', 'q'].some((k) => k in next)) buildKnot();
      if ('size' in next) resize();
      if ('hdri' in next) loadHdri();
      render();
    },
    dispose() {
      stop(); ro.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onPointer);
      core?.geometry.dispose(); glass?.geometry.dispose(); coreMat.dispose(); glassMat.dispose();
      studio.dispose(); hdriTex?.dispose(); composer.dispose(); renderer.dispose(); canvas.remove();
    },
  };
}
