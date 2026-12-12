/**
 * Country Relief — a real country, drawn flat and colored by elevation.
 * Moving the pointer raises the land under it into shaded 3D relief that casts
 * soft shadows on the ground. When the pointer rests, the map settles flat.
 *
 * Usage:
 *   import { create } from './effects/countries/countries.js';
 *   const map = create(document.querySelector('.hero'), { country: 'japan' });
 *
 * Data: effects/countries/data/<id>.png (built by tools/build_countries.py from
 * AWS Terrain Tiles elevation and Natural Earth outlines).
 *
 * Built to stay sharp and light:
 *  - elevation colors, light and coastlines are computed per pixel in the shader
 *  - cast shadows are computed once per country, in a background worker
 *  - each frame only bends one mesh
 *  - nothing renders while the map is flat and the pointer is still
 *  - each country's data (150–650 KB) loads only when it is shown
 */
import * as THREE from 'three';

const DATA_URL = new URL('/data/countries/', window.location.origin);

const COUNTRIES = [
  ['japan', 'Japan'], ['morocco', 'Morocco'], ['france', 'France'], ['italy', 'Italy'],
  ['switzerland', 'Switzerland'], ['iceland', 'Iceland'], ['new-zealand', 'New Zealand'], ['nepal', 'Nepal'],
];

export const defaults = {
  country: 'japan',
  ground: '#efebf1',       // background
  groundShadow: '#a59cbd', // shadows cast on the background
  low: '#aab6ff',          // lowland color
  mid: '#5664ee',          // middle elevations
  high: '#3a2c9c',         // high elevations
  peak: '#3b1f4f',         // highest summits
  highlight: '#f4e9ff',    // sunlit slopes
  ink: '#2a2732',          // lettering
  restTilt: 8,             // view angle at rest, in degrees (0 = straight from above)
  tilt: 16,                // extra lean toward the pointer, in degrees
  height: 0.16,            // relief height when fully raised
  radius: 0.55,            // size of the raised area around the pointer
  baseLift: 0.08,          // how much the whole country rises while active
  trail: 1.6,              // seconds the raised ground takes to settle behind the pointer
  settle: 2.4,             // seconds of stillness before the map goes flat again
  lightAzimuth: -45,       // light direction in degrees: 0 = from the top, -90 = from the left
  lightElevation: 30,      // light height in degrees (lower = longer shadows)
  shadowStrength: 0.8,     // how dark cast shadows get
  fill: 0.82,              // how much of the screen the country fills
  labels: true,            // country name, peak callout and credits
  meshDetail: 480,         // mesh segments along the long side
  maxPixelRatio: 2,
};

export const controls = [
  { key: 'country', label: 'Country', type: 'select', options: COUNTRIES.map(([value, label]) => ({ value, label })) },
  { key: 'restTilt', label: 'Rest tilt', min: 0, max: 60, step: 1 },
  { key: 'tilt', label: 'Lean', min: 0, max: 40, step: 1 },
  { key: 'height', label: 'Relief', min: 0.02, max: 0.5, step: 0.01 },
  { key: 'radius', label: 'Reach', min: 0.15, max: 1.6, step: 0.05 },
  { key: 'baseLift', label: 'Base lift', min: 0, max: 1, step: 0.01 },
  { key: 'trail', label: 'Trail sec', min: 0.2, max: 5, step: 0.1 },
  { key: 'settle', label: 'Settle sec', min: 0.5, max: 10, step: 0.1 },
  { key: 'lightAzimuth', label: 'Light dir', min: -180, max: 180, step: 1 },
  { key: 'lightElevation', label: 'Light hgt', min: 5, max: 80, step: 1 },
  { key: 'shadowStrength', label: 'Shadows', min: 0, max: 1, step: 0.01 },
  { key: 'fill', label: 'Map size', min: 0.4, max: 1.2, step: 0.01 },
  { key: 'labels', label: 'Labels', type: 'toggle' },
];

const SHADOW_KEYS = ['height', 'lightAzimuth', 'lightElevation', 'shadowStrength'];
const TRAIL = 8;
const FOV = 30;

// ---------------------------------------------------------------------------
// Worker: soft cast shadows over the height field, once per country / light.
// ---------------------------------------------------------------------------
const WORKER_SRC = /* js */ `
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function toHalf(v) {
  f32[0] = v; const x = u32[0];
  const sign = (x >> 16) & 0x8000, e = ((x >> 23) & 0xff) - 127 + 15, m = x & 0x7fffff;
  if (e <= 0) return sign;
  if (e >= 31) return sign | 0x7c00;
  return sign | (e << 10) | (m >> 13);
}
onmessage = (e) => {
  const { h, mask, cols, rows, worldW, worldH, amp, az, el, strength } = e.data;
  const sx = worldW / (cols - 1), sz = worldH / (rows - 1);
  const Lx = Math.sin(az), Lz = -Math.cos(az), rise = Math.tan(el);
  const at = (c, r) => h[Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, c))];
  const step = Math.max(sx, sz);
  const n = cols * rows, out = new Uint16Array(n * 4);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c, hi = h[i];
    let vis = 1, t = step * 1.2;
    for (let s = 0; s < 34 && vis > 0.02; s++) {
      const cx = c + Lx * t / sx, cz = r - Lz * t / sz;     // rows grow toward -z
      if (cx < 0 || cz < 0 || cx > cols - 1 || cz > rows - 1) break;
      const diff = (hi + rise * t / amp) - at(Math.round(cx), Math.round(cz));
      vis = Math.min(vis, Math.max(0, 10 * diff * amp / t + 1));
      t *= 1.14;
    }
    out[i * 4] = toHalf(hi);
    out[i * 4 + 1] = toHalf(1 - strength * (1 - Math.min(1, vis)));
    out[i * 4 + 2] = toHalf(mask[i]);
    out[i * 4 + 3] = toHalf(1);
  }
  postMessage({ out }, [out.buffer]);
};
`;

const VERTEX = /* glsl */ `
uniform sampler2D uData;
uniform vec3 uLens[${TRAIL}];
uniform float uRadius;
uniform float uBaseLift;
uniform float uActivity;
uniform float uHeight;
varying vec2 vUv;
varying float vLift;
void main(){
  vUv = uv;
  vec3 pos = position;
  float lens = 0.0;
  for (int i = 0; i < ${TRAIL}; i++) {
    float d = distance(pos.xz, uLens[i].xy);
    lens = max(lens, uLens[i].z * (1.0 - smoothstep(uRadius * 0.15, uRadius, d)));
  }
  float lift = max(lens, uBaseLift * uActivity);
  pos.y = texture2D(uData, uv).r * uHeight * lift;
  vLift = lift;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uData;
uniform vec2 uTexel;
uniform vec2 uWorld;             // data area size in world units
uniform float uHeight;
uniform vec3 uLight;
uniform vec3 uGround, uGroundShadow, uLow, uMid, uHigh, uPeak, uHighlight;
varying vec2 vUv;
varying float vLift;

vec3 ramp(float t){
  t = pow(clamp(t, 0.0, 1.0), 0.55);          // spread the many low elevations
  vec3 c = mix(uLow, uMid, smoothstep(0.0, 0.35, t));
  c = mix(c, uHigh, smoothstep(0.3, 0.7, t));
  return mix(c, uPeak, smoothstep(0.65, 1.0, t));
}

void main(){
  vec4 d = texture2D(uData, vUv);
  float land = smoothstep(0.3, 0.7, d.b);
  vec3 col = mix(uGround, ramp(d.r), land);
  float amount = smoothstep(0.0, 0.5, vLift);

  if (amount > 0.001) {
    float hx = texture2D(uData, vUv + vec2(uTexel.x, 0.0)).r - texture2D(uData, vUv - vec2(uTexel.x, 0.0)).r;
    float hz = texture2D(uData, vUv + vec2(0.0, uTexel.y)).r - texture2D(uData, vUv - vec2(0.0, uTexel.y)).r;
    float s = uHeight * vLift;
    vec3 n = normalize(vec3(-hx * s / (2.0 * uTexel.x * uWorld.x), 1.0, hz * s / (2.0 * uTexel.y * uWorld.y)));
    vec3 L = normalize(uLight);
    float lit = max(dot(n, L), 0.0) / L.y;     // 1 on flat ground
    float vis = d.g;
    // Land: dark in shade, pale where the sun hits the slopes.
    float light = lit * vis;
    vec3 landShaded = light < 1.0 ? mix(col * 0.32, col, smoothstep(0.0, 1.0, light))
                                  : mix(col, uHighlight, min(0.85, (light - 1.0) * 0.9));
    // Ground: soft shadows cast by the raised land.
    vec3 groundShaded = mix(uGroundShadow, uGround, vis);
    col = mix(col, mix(groundShaded, landShaded, land), amount);
  }
  gl_FragColor = linearToOutputTexel(vec4(col, 1.0));   // colors match the hex values set in the options
}
`;

const LABEL_VERTEX = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const LABEL_FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uInk;
uniform float uOn;
varying vec2 vUv;
void main(){
  float a = texture2D(uMap, vUv).a * uOn;
  if (a < 0.01) discard;
  gl_FragColor = linearToOutputTexel(vec4(uInk, a));
}
`;

// ---------------------------------------------------------------------------
// Labels: country name in the emptiest corner, peak callout, credits.
// ---------------------------------------------------------------------------
const LABEL_PAD = 0.18;   // label area extends beyond the data area by this share

function emptiestCorner(mask, cols, rows) {
  const corners = [[0, 0], [1, 0], [0, 1], [1, 1]];
  let best = corners[0], bestSum = Infinity;
  for (const [cx, cy] of corners) {
    let sum = 0;
    const x0 = cx ? Math.floor(cols * 0.55) : 0, y0 = cy ? Math.floor(rows * 0.6) : 0;
    const x1 = cx ? cols : Math.ceil(cols * 0.45), y1 = cy ? rows : Math.ceil(rows * 0.4);
    for (let y = y0; y < y1; y += 4) for (let x = x0; x < x1; x += 4) sum += mask[y * cols + x];
    if (sum < bestSum) { bestSum = sum; best = [cx, cy]; }
  }
  return best;
}

function drawLabels(info, mask, cols, rows, texW) {
  const aspect = (info.width * (1 + 2 * LABEL_PAD)) / (info.height * (1 + 2 * LABEL_PAD));
  const W = texW, H = Math.round(texW / aspect);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  // Data-area coordinates -> canvas pixels.
  const px = (x) => (LABEL_PAD + x) / (1 + 2 * LABEL_PAD) * W;
  const py = (y) => (LABEL_PAD + y) / (1 + 2 * LABEL_PAD) * H;
  const unit = (py(1) - py(0)) / 1000;   // 1/1000 of the data height
  const sans = '"Helvetica Neue", "Hiragino Sans", "Noto Sans", Arial, sans-serif';

  // Country name, widely spaced, in the emptiest corner.
  const [cx, cy] = emptiestCorner(mask, cols, rows);
  const title = info.name.toUpperCase();
  const size = Math.round(46 * unit);
  ctx.font = `200 ${size}px ${sans}`;
  ctx.textBaseline = 'alphabetic';
  const gap = size * 0.55;
  const widths = [...title].map((ch) => ctx.measureText(ch).width);
  const titleW = widths.reduce((a, b) => a + b, 0) + gap * (title.length - 1);
  const tx = cx ? px(0.97) - titleW : px(0.04);
  const ty = cy ? py(0.86) : py(0.1);
  let x = tx;
  [...title].forEach((ch, i) => { ctx.fillText(ch, x, ty); x += widths[i] + gap; });
  if (info.native) {
    ctx.font = `300 ${Math.round(size * 0.62)}px ${sans}`;
    ctx.textAlign = 'center';
    ctx.fillText(info.native, tx + titleW / 2, ty + size * 1.15);
    ctx.textAlign = 'left';
  }

  // Peak callout: a dot, a thin line, the name and height.
  const p = info.peak;
  const sx = px(p.x), sy = py(p.y);
  // Draw the callout toward the side with less land, so it doesn't cover the country.
  const landAlong = (dir) => {
    let sum = 0;
    for (let k = 1; k <= 40; k++) {
      const xx = Math.round((p.x + dir * k * 0.006) * cols), yy = Math.round(p.y * rows);
      if (xx < 0 || xx >= cols) break;
      sum += mask[yy * cols + xx];
    }
    return sum;
  };
  const right = landAlong(1) <= landAlong(-1);
  const lineLen = (px(1) - px(0)) * 0.2;
  const ex = right ? sx + lineLen : sx - lineLen;
  ctx.lineWidth = Math.max(1, 1.2 * unit);
  ctx.beginPath(); ctx.arc(sx, sy, 3 * unit, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, sy); ctx.stroke();
  ctx.font = `400 ${Math.round(12 * unit)}px ${sans}`;
  ctx.textAlign = right ? 'right' : 'left';
  ctx.fillText(`${p.name.toUpperCase()} (${p.elevation.toLocaleString('en-US')} m)`, ex, sy - 6 * unit);

  // Credits.
  ctx.font = `400 ${Math.round(10 * unit)}px ${sans}`;
  ctx.textAlign = 'right';
  ctx.globalAlpha = 0.7;
  ctx.fillText('Elevation: AWS Terrain Tiles · Outlines: Natural Earth', px(1.02), py(1.06));
  return cv;
}

// ---------------------------------------------------------------------------
export function create(container, options = {}) {
  const o = { ...defaults, ...options };
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (!(() => { const gl = document.createElement('canvas').getContext('webgl2'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return gl; })()) {   // probe, then free the probe's context
    container.style.backgroundColor = o.ground;
    return { dispose() {}, pause() {}, resume() {}, setOptions() {} };
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, stencil: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, o.maxPixelRatio));
  renderer.setClearColor(o.ground);
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', zIndex: '0', touchAction: 'pan-y' });
  canvas.setAttribute('aria-hidden', 'true');
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 60);

  const uniforms = {
    uData: { value: null },
    uLens: { value: Array.from({ length: TRAIL }, () => new THREE.Vector3()) },
    uRadius: { value: o.radius },
    uBaseLift: { value: o.baseLift },
    uActivity: { value: 0 },
    uHeight: { value: 0 },
    uTexel: { value: new THREE.Vector2(1, 1) },
    uWorld: { value: new THREE.Vector2(1, 1) },
    uLight: { value: new THREE.Vector3() },
    uGround: { value: new THREE.Color(o.ground) },
    uGroundShadow: { value: new THREE.Color(o.groundShadow) },
    uLow: { value: new THREE.Color(o.low) },
    uMid: { value: new THREE.Color(o.mid) },
    uHigh: { value: new THREE.Color(o.high) },
    uPeak: { value: new THREE.Color(o.peak) },
    uHighlight: { value: new THREE.Color(o.highlight) },
  };
  const material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms });
  const labelUniforms = { uMap: { value: null }, uInk: { value: new THREE.Color(o.ink) }, uOn: { value: o.labels ? 1 : 0 } };
  const labelMat = new THREE.ShaderMaterial({ vertexShader: LABEL_VERTEX, fragmentShader: LABEL_FRAGMENT, uniforms: labelUniforms, transparent: true, depthWrite: false, depthTest: false });   // lettering always stays readable

  let mesh = null, labelMesh = null, dataTex = null, labelTex = null;
  let info = null, raw = null;      // country metadata and decoded height/mask
  let world = { halfW: 1, halfH: 1 };

  const heightScale = () => o.height * Math.sqrt((info?.maxElevation || 3000) / 3000);

  function setLight() {
    const az = THREE.MathUtils.degToRad(o.lightAzimuth), el = THREE.MathUtils.degToRad(o.lightElevation);
    uniforms.uLight.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  }
  setLight();

  // ---- load a country ------------------------------------------------------------
  let index = null, loadId = 0;
  async function loadCountry(id) {
    const my = ++loadId;
    if (!index) index = await (await fetch(new URL('index.json', DATA_URL))).json();
    const meta = index.find((c) => c.id === id) || index[0];
    const img = new Image();
    img.src = new URL(meta.file.replace(/^data\//, ''), DATA_URL).href;
    await img.decode();
    if (my !== loadId) return;
    const cv = document.createElement('canvas');
    cv.width = meta.width; cv.height = meta.height;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, meta.width, meta.height).data;
    // Rows are flipped so row 0 is the near (south) edge, matching texture v = 0.
    const cols = meta.width, rows = meta.height, n = cols * rows;
    const h = new Float32Array(n), mask = new Float32Array(n), maskTop = new Float32Array(n);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const src = ((rows - 1 - r) * cols + c) * 4, i = r * cols + c;
      h[i] = (px[src] * 256 + px[src + 1]) / 65535;
      mask[i] = px[src + 2] / 255;
      maskTop[(rows - 1 - r) * cols + c] = mask[i];
    }
    info = meta;
    raw = { h, mask, maskTop, cols, rows };
    buildMesh();
    buildLabels();
    buildShadows();
  }

  function buildMesh() {
    const aspect = info.width / info.height;
    world = aspect >= 1 ? { halfW: 1, halfH: 1 / aspect } : { halfW: aspect, halfH: 1 };
    uniforms.uWorld.value.set(world.halfW * 2, world.halfH * 2);
    uniforms.uTexel.value.set(1 / info.width, 1 / info.height);
    uniforms.uHeight.value = heightScale();
    const segX = aspect >= 1 ? o.meshDetail : Math.round(o.meshDetail * aspect);
    const segY = aspect >= 1 ? Math.round(o.meshDetail / aspect) : o.meshDetail;
    const g = new THREE.PlaneGeometry(world.halfW * 2, world.halfH * 2, segX, segY);
    g.rotateX(-Math.PI / 2);
    if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); }
    mesh = new THREE.Mesh(g, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    fitCamera();
  }

  function buildLabels() {
    if (!info) return;
    const cssW = (container.clientWidth || 1) * o.fill * (1 + 2 * LABEL_PAD);
    const texW = Math.min(renderer.capabilities.maxTextureSize, 4096, Math.round(cssW * renderer.getPixelRatio()));
    const cv = drawLabels(info, raw.maskTop, raw.cols, raw.rows, texW);
    labelTex?.dispose();
    labelTex = new THREE.CanvasTexture(cv);
    labelTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    labelUniforms.uMap.value = labelTex;
    const g = new THREE.PlaneGeometry(world.halfW * 2 * (1 + 2 * LABEL_PAD), world.halfH * 2 * (1 + 2 * LABEL_PAD));
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0.0015, 0);
    if (labelMesh) { scene.remove(labelMesh); labelMesh.geometry.dispose(); }
    labelMesh = new THREE.Mesh(g, labelMat);
    labelMesh.renderOrder = 1;
    labelMesh.frustumCulled = false;
    scene.add(labelMesh);
    kick();
  }

  // ---- shadows from the worker -------------------------------------------------
  const workerUrl = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
  const worker = new Worker(workerUrl);
  let shadowId = 0, ready = false;
  function buildShadows() {
    if (!raw) return;
    const id = ++shadowId;
    worker.onmessage = (e) => {
      if (id !== shadowId) return;
      const tex = new THREE.DataTexture(e.data.out, raw.cols, raw.rows, THREE.RGBAFormat, THREE.HalfFloatType);
      tex.minFilter = tex.magFilter = THREE.LinearFilter;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      dataTex?.dispose();
      dataTex = tex;
      uniforms.uData.value = tex;
      ready = true;
      kick();
    };
    worker.postMessage({
      h: raw.h, mask: raw.mask, cols: raw.cols, rows: raw.rows,
      worldW: world.halfW * 2, worldH: world.halfH * 2, amp: heightScale(),
      az: THREE.MathUtils.degToRad(o.lightAzimuth), el: THREE.MathUtils.degToRad(o.lightElevation), strength: o.shadowStrength,
    });
  }

  // ---- camera ------------------------------------------------------------------
  const target = new THREE.Vector3(), corner = new THREE.Vector3();
  let fitDist = 4;
  function setCamera(vx, vz, dist, tx = 0, tz = 0) {
    const tiltAmt = Math.min(Math.hypot(vx, vz), THREE.MathUtils.degToRad(80));
    const dl = Math.hypot(vx, vz) || 1;
    target.set(tx, 0, tz);
    camera.position.set(tx + Math.sin(tiltAmt) * (vx / dl) * dist, Math.cos(tiltAmt) * dist, tz + Math.sin(tiltAmt) * (vz / dl) * dist + 1e-4);
    camera.up.set(0, 0, -1);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }
  function fitCamera() {
    const rest = THREE.MathUtils.degToRad(o.restTilt);
    let lo = 0.3, hi = 40;
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) / 2;
      setCamera(0, rest, mid);
      let m = 0;
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        corner.set(x * world.halfW, 0, z * world.halfH).project(camera);
        m = Math.max(m, Math.abs(corner.x), Math.abs(corner.y));
      }
      if (m > o.fill) lo = mid; else hi = mid;
    }
    fitDist = hi;
  }

  // ---- size --------------------------------------------------------------------
  let lastW = 0, labelTimer = 0;
  function resize() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fitCamera();
    if (info && lastW && Math.abs(w / lastW - 1) > 0.25) { clearTimeout(labelTimer); labelTimer = setTimeout(buildLabels, 300); }
    lastW = w;
    kick();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);

  // ---- pointer -----------------------------------------------------------------
  const ndc = new THREE.Vector2(), ndcSmooth = new THREE.Vector2(), lastDir = new THREE.Vector2(0, 1);
  let lastMove = -1e9, hasPointer = false;
  function onPointer(e) {
    const rect = container.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
    if (!hasPointer) { ndcSmooth.copy(ndc); hasPointer = true; }
    lastMove = performance.now();
    kick();
  }
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('pointerdown', onPointer, { passive: true });

  // ---- animation ---------------------------------------------------------------
  let activity = 0, lastSample = 0;
  const trail = [], head = new THREE.Vector2();
  const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();

  function placeCamera() {
    const len = Math.min(1, ndcSmooth.length() * 1.3);
    if (ndcSmooth.lengthSq() > 1e-4) lastDir.copy(ndcSmooth).normalize();
    const lean = reduceMotion ? 0 : THREE.MathUtils.degToRad(o.tilt) * activity * len;
    const rest = THREE.MathUtils.degToRad(o.restTilt);
    setCamera(-lastDir.x * lean, rest + lastDir.y * lean, fitDist * (1 - 0.05 * activity), head.x * 0.12 * activity, head.y * 0.12 * activity);
  }

  function step(dt, now) {
    ndcSmooth.lerp(ndc, 1 - Math.exp(-dt * 7));
    const active = hasPointer && now - lastMove < o.settle * 1000;
    activity += ((active ? 1 : 0) - activity) * (1 - Math.exp(-dt * (active ? 2.5 : 1.2)));
    placeCamera();
    ray.setFromCamera(ndcSmooth, camera);
    if (ray.ray.intersectPlane(ground, hit)) head.set(hit.x, hit.z);
    if (active && now - lastSample > 70) {
      trail.unshift({ x: head.x, z: head.y, s: 1 });
      if (trail.length > TRAIL - 1) trail.pop();
      lastSample = now;
    }
    const decay = Math.exp(-dt / Math.max(0.05, o.trail));
    for (const t of trail) t.s *= decay;
    const L = uniforms.uLens.value;
    L[0].set(head.x, head.y, activity);
    for (let i = 1; i < TRAIL; i++) { const t = trail[i - 1]; L[i].set(t ? t.x : 0, t ? t.z : 0, t ? t.s * activity : 0); }
    uniforms.uActivity.value = activity;
    return active || activity > 0.002 || trail.some((t) => t.s * activity > 0.003) || ndcSmooth.distanceToSquared(ndc) > 1e-7;
  }

  let raf = 0, last = 0, running = false, visible = true;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const keepGoing = step(dt, now);
    renderer.render(scene, camera);
    if (keepGoing && visible && !document.hidden) raf = requestAnimationFrame(frame);
    else { running = false; if (!keepGoing) { activity = 0; trail.length = 0; } }
  }
  function kick() {
    if (!mesh || !ready || running || !visible || document.hidden) return;
    running = true; last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); });
  io.observe(container);
  const onVis = () => { if (!document.hidden) kick(); };
  document.addEventListener('visibilitychange', onVis);

  resize();
  loadCountry(o.country).catch((err) => console.error('Country Relief: could not load data', err));

  let shadowTimer = 0;
  return {
    pause() { cancelAnimationFrame(raf); running = false; },
    resume: kick,
    setOptions(next) {
      Object.assign(o, next);
      if ('country' in next) { ready = false; loadCountry(o.country).catch((err) => console.error(err)); return; }
      if ('radius' in next) uniforms.uRadius.value = o.radius;
      if ('baseLift' in next) uniforms.uBaseLift.value = o.baseLift;
      if ('height' in next) uniforms.uHeight.value = heightScale();
      if ('labels' in next) labelUniforms.uOn.value = o.labels ? 1 : 0;
      if ('ink' in next) labelUniforms.uInk.value.set(o.ink);
      if ('lightAzimuth' in next || 'lightElevation' in next) setLight();
      for (const key of ['ground', 'groundShadow', 'low', 'mid', 'high', 'peak', 'highlight']) {
        if (key in next) uniforms['u' + key[0].toUpperCase() + key.slice(1)].value.set(o[key]);
      }
      if ('ground' in next) renderer.setClearColor(o.ground);
      if ('restTilt' in next || 'fill' in next) fitCamera();
      if ('fill' in next) { clearTimeout(labelTimer); labelTimer = setTimeout(buildLabels, 250); }
      if (SHADOW_KEYS.some((k) => k in next)) { clearTimeout(shadowTimer); shadowTimer = setTimeout(buildShadows, 200); }
      if (!hasPointer) { hasPointer = true; ndc.set(0.1, 0.05); ndcSmooth.copy(ndc); }
      lastMove = performance.now();
      kick();
    },
    dispose() {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      clearTimeout(labelTimer); clearTimeout(shadowTimer);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
      worker.terminate(); URL.revokeObjectURL(workerUrl);
      mesh?.geometry.dispose(); labelMesh?.geometry.dispose();
      material.dispose(); labelMat.dispose(); dataTex?.dispose(); labelTex?.dispose();
      renderer.dispose(); canvas.remove();
    },
  };
}
