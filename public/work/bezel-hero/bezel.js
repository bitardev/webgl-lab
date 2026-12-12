/**
 * Bezel Clock — a white wall clock in a polished chrome bezel: a recessed dial with twelve hairline
 * rays, three short black bars at twelve, three and nine, one big "6", and red hands with long tails
 * around a red ring cap.
 *
 * It's 3D (three.js): the bezel is a turned chrome profile reflecting a studio HDRI, the dial sits
 * in a matte well, and the hands cast soft shadows. Move the pointer and the clock tilts toward it, so
 * the reflections slide round the chrome; click and time flies. Proportions were measured from the
 * reference photograph (no brand: the dial carries a small wordmark of your choosing).
 *
 * Usage:
 *   import { create } from './effects/bezel/bezel.js';
 *   const fx = create(document.querySelector('.hero'), { x: 0.65 });
 *   fx.pose({ tiltX: 20, tiltY: -10, x: 0.3, size: 0.5 });     // move it smoothly (for scroll stories)
 *
 * Needs the three.js add-ons in the import map ("three/addons/" -> three/examples/jsm/).
 * Light: one HDRI (1k), one soft shadow map, a 2048² dial texture; 30 fps while it moves, four frames a
 * second when only the hands do; stops off screen and in hidden tabs.
 */
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const HDRI_URL = new URL('./env/studio_small_03_1k.hdr', import.meta.url).href;

export const defaults = {
  dial: '#ffffff',
  rays: '#a6a6a6',        // the twelve hairlines
  bars: '#151515',        // the bars at 12, 3, 9 and the 6
  hands: '#d9262b',
  wall: '#ffffff',
  bezel: '#f6f2ec',       // the bezel's metal tint (chrome; try #e3c38a for brass, #3a3a3c for black)
  bezelRough: 0.05,
  transparent: false,     // draw no wall: the page shows through around the clock
  label: 'DEVELOP BETTER',
  seconds: false,
  size: 0.76,             // clock diameter as a fraction of the screen's short side
  x: 0.5, y: 0.496,       // where its centre sits
  tilt: 12,               // degrees it tilts toward the pointer
  shadow: 0,              // a soft shadow on the wall behind it (0 in the reference photo)
  envTurn: 0.35,          // turns the studio around the clock (moves the reflections)
  turn: -3,               // the clock's resting turn (degrees; the photo shows a little more of its left side)
  clickSpin: true,
  fps: 30,
  maxPixelRatio: 2,
};

export const controls = [
  { key: 'size', label: 'Size', min: 0.3, max: 1.2, step: 0.01 },
  { key: 'tilt', label: 'Pointer tilt (°)', min: 0, max: 30, step: 0.5 },
  { key: 'shadow', label: 'Wall shadow', min: 0, max: 1, step: 0.01 },
  { key: 'envTurn', label: 'Reflections', min: 0, max: 1, step: 0.01 },
  { key: 'seconds', label: 'Second hand', type: 'toggle' },
  { key: 'dial', label: 'Dial', type: 'color' },
  { key: 'rays', label: 'Rays', type: 'color' },
  { key: 'bars', label: 'Bars and 6', type: 'color' },
  { key: 'hands', label: 'Hands', type: 'color' },
  { key: 'wall', label: 'Wall', type: 'color' },
  { key: 'bezel', label: 'Bezel metal', type: 'color' },
  { key: 'bezelRough', label: 'Bezel roughness', min: 0, max: 0.6, step: 0.01 },
];

let webgl2;
function hasWebGL2() {
  if (webgl2 === undefined) {
    const c = document.createElement('canvas');
    let why = '';
    c.addEventListener('webglcontextcreationerror', (e) => { why = e.statusMessage || ''; }, { once: true });
    const gl = c.getContext('webgl2');
    webgl2 = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    if (!gl) console.warn('[webgl] The browser refused a WebGL 2 context' + (why ? ': ' + why : '.') + ' Check chrome://gpu; if WebGL shows as blocked or disabled, fully quit and reopen the browser, and make sure hardware acceleration is on.');
  }
  return webgl2;
}

// ---------- measurements, in clock radii (the reference's clock is 280 px in radius) ----------
const M = {
  dialR: 0.905,           // the flat dial
  wallTop: 0.962,         // where the inner wall meets the chrome lip
  depth: 0.075,           // how far the dial sits below the lip
  rayIn: 0.2, rayOut: 0.9,
  barIn: 0.172, barOut: 0.373, barW: 0.0095,
  six: { y: -0.2625, h: 0.154 },
  label: 0.63,
  hour: { len: 0.396, tail: 0.19, w: 0.0175 },
  minute: { len: 0.62, tail: 0.186, w: 0.016 },
  second: { len: 0.66, tail: 0.2, w: 0.005 },
  cap: { r: 0.037, hole: 0.024 },
};
const FOV = 20;

export function create(container, options = {}) {
  const o = { ...defaults, ...options };
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  if (!o.transparent) container.style.background ||= o.wall;

  if (!hasWebGL2()) {
    console.warn('[bezel] WebGL 2 is not available right now; showing a still picture.');
    container.style.background = `radial-gradient(circle at ${o.x * 100}% ${o.y * 100}%, #f4f4f4 0 30%, #bdbdbd 30.5% 31.5%, transparent 32%), ${o.wall}`;
    return { dispose() {}, pause() {}, resume() {}, setOptions() {}, spin() {}, pose() {}, geometry: () => null };
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: !!o.transparent, powerPreference: 'default' });
  const pr = Math.min(window.devicePixelRatio || 1, o.maxPixelRatio);
  renderer.setPixelRatio(pr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  canvas.setAttribute('role', 'img');
  container.prepend(canvas);

  const scene = new THREE.Scene();
  scene.background = o.transparent ? null : new THREE.Color(o.wall);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);

  // Environment: a neutral room at once, the studio HDRI when it arrives.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  // Each material takes the environment itself (so the chrome reflects the studio strongly and the dial barely).
  const envMats = [];
  function setEnv(t) { for (const m of envMats) { m.envMap = t; m.needsUpdate = true; } }
  let hdri = null, disposed = false;
  new RGBELoader().load(HDRI_URL, (tex) => {
    if (disposed) { tex.dispose(); return; }
    hdri = pmrem.fromEquirectangular(tex).texture; tex.dispose();
    setEnv(hdri); kick();
  }, undefined, () => console.warn('[bezel] Could not load the studio HDRI; using a neutral room.'));
  const envRot = new THREE.Euler(0, o.envTurn * Math.PI * 2, 0);

  // ---------- the clock ----------
  const clock = new THREE.Group();
  scene.add(clock);
  const tiltGroup = new THREE.Group();
  clock.add(tiltGroup);

  // Chrome bezel: a turned profile (radius, z). Back at z = -0.16, the lip's crown at z ≈ 0.02.
  const prof = [];
  const P = (r, z) => prof.push(new THREE.Vector2(r, z));
  P(0.985, -0.16); P(1.0, -0.13); P(1.0, -0.03);
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI * 0.5; P(0.982 + 0.018 * Math.cos(a), -0.03 + 0.05 * Math.sin(a)); }   // rounded front
  for (let i = 1; i <= 8; i++) { const a = (i / 8) * Math.PI * 0.5; P(0.982 - 0.02 * Math.sin(a), 0.02 - 0.012 * (1 - Math.cos(a))); }  // over the crown, inward
  P(M.wallTop, 0.004);
  const chromeGeo = new THREE.LatheGeometry(prof.map((v) => new THREE.Vector2(v.x, v.y)), 160);
  chromeGeo.rotateX(Math.PI / 2);                                    // lathe axis (y) -> clock axis (z)
  const mChrome = new THREE.MeshStandardMaterial({ color: o.bezel, metalness: 1, roughness: o.bezelRough, envMapIntensity: 1 });
  const chrome = new THREE.Mesh(chromeGeo, mChrome);
  tiltGroup.add(chrome);

  // The inner wall: matte, sloping down from the lip to the dial.
  const wallProf = [new THREE.Vector2(M.wallTop, 0.004), new THREE.Vector2(M.dialR + 0.012, -M.depth + 0.012), new THREE.Vector2(M.dialR, -M.depth)];
  const wallGeo = new THREE.LatheGeometry(wallProf, 160); wallGeo.rotateX(Math.PI / 2);
  const mWall = new THREE.MeshStandardMaterial({ color: '#f3f3f3', roughness: 0.7, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.15 });
  const innerWall = new THREE.Mesh(wallGeo, mWall);
  innerWall.receiveShadow = true;
  tiltGroup.add(innerWall);

  // The dial: a disc with a drawn face.
  const dialCanvas = document.createElement('canvas'); dialCanvas.width = dialCanvas.height = 2048;
  const dialTex = new THREE.CanvasTexture(dialCanvas);
  dialTex.colorSpace = THREE.SRGBColorSpace; dialTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const mDial = new THREE.MeshStandardMaterial({ map: dialTex, roughness: 0.9, metalness: 0 });   // lit by the fill and key, not the studio
  const dial = new THREE.Mesh(new THREE.CircleGeometry(M.dialR, 160), mDial);
  dial.position.z = -M.depth; dial.receiveShadow = true;
  tiltGroup.add(dial);
  const back = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshStandardMaterial({ color: '#d8d8d8', roughness: 0.8 }));
  back.position.z = -0.16; back.rotation.y = Math.PI;
  tiltGroup.add(back);

  function drawDial() {
    const g = dialCanvas.getContext('2d'), S = dialCanvas.width, k = S / (2 * M.dialR);
    g.setTransform(1, 0, 0, 1, 0, 0);
    // a soft falloff toward the edge (the well shades it)
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    const base = new THREE.Color(o.dial), edge = base.clone().multiplyScalar(0.94);
    grd.addColorStop(0, '#' + base.getHexString()); grd.addColorStop(0.55, '#' + base.clone().lerp(edge, 0.25).getHexString()); grd.addColorStop(1, '#' + edge.getHexString());
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
    g.setTransform(k, 0, 0, -k, S / 2, S / 2);                       // units, y up
    // twelve hairline rays (the ones at 12, 3, 9 start beyond their bars; the one at 6 beyond the 6)
    g.strokeStyle = o.rays; g.lineWidth = 0.004; g.lineCap = 'butt';
    for (let h = 0; h < 12; h++) {
      const a = (h / 12) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      const r0 = h === 0 || h === 3 || h === 9 ? M.barOut + 0.03 : h === 6 ? 0.44 : M.rayIn;
      g.beginPath(); g.moveTo(s * r0, c * r0); g.lineTo(s * M.rayOut, c * M.rayOut); g.stroke();
    }
    // a faint step ring near the edge of the dial
    g.strokeStyle = 'rgba(0,0,0,.08)'; g.lineWidth = 0.003;
    g.beginPath(); g.arc(0, 0, M.rayOut + 0.002, 0, Math.PI * 2); g.stroke();
    // bars at 12, 3 and 9
    g.strokeStyle = o.bars; g.lineWidth = M.barW;
    for (const h of [0, 3, 9]) {
      const a = (h / 12) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      g.beginPath(); g.moveTo(s * M.barIn, c * M.barIn); g.lineTo(s * M.barOut, c * M.barOut); g.stroke();
    }
    // the 6: a squared, rounded figure (drawn as strokes, so it needs no font)
    const sh = M.six.h, sw = sh * 0.95, st = sh * 0.15, cy = M.six.y;
    const top = cy + sh / 2 - st / 2, bot = cy - sh / 2 + st / 2, left = -sw / 2 + st / 2, right = sw / 2 - st / 2, mid = cy - sh * 0.04, rr = sh * 0.2;
    g.lineWidth = st; g.lineJoin = 'round'; g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(right, top); g.lineTo(left + rr, top); g.arcTo(left, top, left, top - rr, rr);
    g.lineTo(left, bot + rr); g.arcTo(left, bot, left + rr, bot, rr);
    g.lineTo(right - rr, bot); g.arcTo(right, bot, right, bot + rr, rr);
    g.lineTo(right, mid - rr); g.arcTo(right, mid, right - rr, mid, rr);
    g.lineTo(left, mid);
    g.stroke();
    // the wordmark (in pixels: a canvas won't draw a font this small in units)
    if (o.label) {
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#454545'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `400 ${Math.round(0.026 * k)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      if ('letterSpacing' in g) g.letterSpacing = `${(0.006 * k).toFixed(1)}px`;
      g.fillText(o.label, S / 2, S / 2 - M.label * k);
      g.restore();
    }
    dialTex.needsUpdate = true;
  }
  drawDial();
  document.fonts?.ready.then(() => { drawDial(); kick(); });

  // ---------- hands ----------
  function handGeo({ len, tail, w }, depth) {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, -tail); s.lineTo(-w / 2, len); s.lineTo(w / 2, len); s.lineTo(w / 2, -tail); s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  }
  const mHand = new THREE.MeshStandardMaterial({ color: o.hands, roughness: 0.45, metalness: 0, envMapIntensity: 0.15 });
  const hourH = new THREE.Mesh(handGeo(M.hour, 0.005), mHand);
  const minH = new THREE.Mesh(handGeo(M.minute, 0.005), mHand);
  const secH = new THREE.Mesh(handGeo(M.second, 0.003), mHand);
  hourH.position.z = -M.depth + 0.014; minH.position.z = -M.depth + 0.022; secH.position.z = -M.depth + 0.03;
  // the cap: a red ring with a white centre
  const capRing = new THREE.Mesh(new THREE.RingGeometry(M.cap.hole, M.cap.r, 48), mHand);
  const capDisc = new THREE.Mesh(new THREE.CylinderGeometry(M.cap.r, M.cap.r, 0.012, 48), new THREE.MeshStandardMaterial({ color: '#f6f6f6', roughness: 0.5, envMapIntensity: 0.15 }));
  capDisc.rotation.x = Math.PI / 2; capDisc.position.z = -M.depth + 0.032;
  capRing.position.z = -M.depth + 0.0385;
  for (const m of [hourH, minH, secH, capDisc]) { m.castShadow = true; tiltGroup.add(m); }
  tiltGroup.add(capRing);
  secH.visible = o.seconds;
  envMats.push(mChrome, mWall, mHand, capDisc.material);
  for (const m of envMats) m.envMapRotation.copy(envRot);
  setEnv(roomEnv);

  // ---------- light: the studio lights everything; a soft key from the upper left draws the hand shadows ----------
  const fill = new THREE.AmbientLight('#ffffff', 1.3);
  scene.add(fill);
  const key = new THREE.DirectionalLight('#ffffff', 1.4);
  key.position.set(-1.6, 2.2, 4); key.target.position.set(0, 0, 0);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -1.3, right: 1.3, top: 1.3, bottom: -1.3, near: 1, far: 10 });
  key.shadow.radius = 5; key.shadow.bias = -0.0005; key.shadow.normalBias = 0.004;
  clock.add(key); clock.add(key.target);

  // A soft shadow on the wall behind (off by default).
  const shCanvas = document.createElement('canvas'); shCanvas.width = shCanvas.height = 256;
  { const g = shCanvas.getContext('2d'); const gr = g.createRadialGradient(128, 128, 60, 128, 128, 128); gr.addColorStop(0, 'rgba(0,0,0,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
  const shTex = new THREE.CanvasTexture(shCanvas);
  const wallShadow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, opacity: o.shadow, depthWrite: false }));
  wallShadow.position.set(0.14, -0.2, -1.6);              // far enough back that a tilted clock never reaches it
  wallShadow.scale.setScalar(1.5);
  clock.add(wallShadow);

  // ---------- pose, framing ----------
  const poseGoal = { tiltX: 0, tiltY: o.turn, spinZ: 0, x: o.x, y: o.y, size: o.size }, pose = { ...poseGoal };
  const ptr = { x: 0, y: 0 }, ptrGoal = { x: 0, y: 0 };
  let w = 1, h = 1;
  function frame() {
    const short = Math.min(w, h), t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const dist = h / (t * pose.size * short);
    camera.position.set(0, 0, dist); camera.lookAt(0, 0, 0);
    camera.aspect = w / h; camera.near = dist * 0.3; camera.far = dist * 3;
    camera.setViewOffset(w, h, -(pose.x - 0.5) * w, -(pose.y - 0.5) * h, w, h);
    camera.updateProjectionMatrix();
    tiltGroup.rotation.set(
      THREE.MathUtils.degToRad(pose.tiltX + ptr.y * o.tilt),
      THREE.MathUtils.degToRad(pose.tiltY + ptr.x * o.tilt),
      THREE.MathUtils.degToRad(pose.spinZ));
  }
  function resize() { w = container.clientWidth || 1; h = container.clientHeight || 1; renderer.setSize(w, h, false); frame(); render(); }
  const ro = new ResizeObserver(resize);

  function onPointer(e) {
    const r = container.getBoundingClientRect();
    const inside = !(e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    // tilt toward the pointer: the side nearest it comes forward
    ptrGoal.x = inside ? Math.max(-1, Math.min(1, (e.clientX - r.left - pose.x * w) / (w * 0.5))) : 0;
    ptrGoal.y = inside ? Math.max(-1, Math.min(1, (e.clientY - r.top - pose.y * h) / (h * 0.5))) : 0;
    kick();
  }
  window.addEventListener('pointermove', onPointer, { passive: true });

  let spinT = -1;
  function spin() { if (!reduceMotion) { spinT = 0; kick(); } }
  function geometry() { const short = Math.min(w, h); return { x: pose.x * w, y: pose.y * h, r: pose.size * short / 2 }; }
  function onClick(e) {
    if (!o.clickSpin || e.target.closest?.('a, button, input, textarea, select, label')) return;
    const r = container.getBoundingClientRect(), g = geometry();
    if (Math.hypot(e.clientX - r.left - g.x, e.clientY - r.top - g.y) < g.r) spin();
  }
  window.addEventListener('click', onClick);

  function setHands(dt) {
    const d = o.time ? new Date(o.time) : new Date();
    let sec = d.getSeconds() + (reduceMotion ? 0 : d.getMilliseconds() / 1000);
    let min = d.getMinutes() + sec / 60, hr = (d.getHours() % 12) + min / 60;
    if (spinT >= 0) {
      spinT += dt / 2.4;
      const k = spinT >= 1 ? 1 : 1 - Math.pow(1 - spinT, 3), extra = k * 12;
      hr += extra; min += extra * 60; sec += extra * 60;
      if (spinT >= 1) spinT = -1;
    }
    hourH.rotation.z = -hr / 12 * Math.PI * 2;
    minH.rotation.z = -min / 60 * Math.PI * 2;
    secH.rotation.z = -sec / 60 * Math.PI * 2;
  }

  function render() { renderer.render(scene, camera); }
  let raf = 0, running = false, visible = true, last = 0, lastSlow = 0;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = (now - last) / 1000;
    if (dt < 1 / o.fps - 0.002) return;
    const step = Math.min(dt, 0.1);
    const kv = 1 - Math.exp(-step * 3), kp = 1 - Math.exp(-step * 4);
    let moving = spinT >= 0;
    for (const k in poseGoal) { const dd = poseGoal[k] - pose[k]; pose[k] += dd * kv; if (Math.abs(dd) > 1e-4) moving = true; }
    for (const k of ['x', 'y']) { const dd = ptrGoal[k] - ptr[k]; ptr[k] += dd * kp; if (Math.abs(dd) > 1e-4) moving = true; }
    if (!moving && !o.seconds && now - lastSlow < 250) return;
    last = now; lastSlow = now;
    frame(); setHands(step); render();
  }
  function kick() { if (running || !visible || document.hidden) return; running = true; last = performance.now(); raf = requestAnimationFrame(loop); }
  function stop() { cancelAnimationFrame(raf); running = false; }
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? kick() : stop(); });
  const onVis = () => { document.hidden ? stop() : kick(); };
  document.addEventListener('visibilitychange', onVis);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); });
  canvas.addEventListener('webglcontextrestored', () => { drawDial(); resize(); kick(); });

  ro.observe(container); io.observe(container);
  setHands(0); resize(); kick();
  const tick = () => canvas.setAttribute('aria-label', 'A white wall clock in a chrome bezel, showing ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  tick(); const ariaT = setInterval(tick, 30000);

  return {
    pause: stop,
    resume: kick,
    spin,
    /** Move the clock smoothly: tiltX/tiltY/spinZ in degrees, x/y as fractions of the view, size as a fraction of its short side. */
    pose(next = {}, immediate = false) { Object.assign(poseGoal, next); if (immediate) Object.assign(pose, poseGoal); kick(); },
    /** The clock's centre and radius on screen (CSS px). */
    geometry,
    setOptions(next) {
      Object.assign(o, next);
      for (const k of ['x', 'y', 'size']) if (k in next) poseGoal[k] = o[k];
      mHand.color.set(o.hands); scene.background?.set(o.wall); mChrome.color.set(o.bezel); mChrome.roughness = o.bezelRough; secH.visible = o.seconds;
      wallShadow.material.opacity = o.shadow;
      envRot.set(0, o.envTurn * Math.PI * 2, 0); for (const m of envMats) m.envMapRotation.copy(envRot);
      if (['dial', 'rays', 'bars', 'label'].some((k) => k in next)) drawDial();
      frame(); render(); kick();
    },
    dispose() {
      disposed = true; stop(); ro.disconnect(); io.disconnect(); clearInterval(ariaT);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onPointer); window.removeEventListener('click', onClick);
      scene.traverse((m) => { m.geometry?.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x?.dispose()); });
      dialTex.dispose(); shTex.dispose(); roomEnv.dispose(); hdri?.dispose(); pmrem.dispose();
      renderer.dispose(); canvas.remove();
    },
  };
}
