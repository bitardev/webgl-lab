import * as THREE from 'three';

/**
 * The knot's glowing core: a real volume ray-marched per pixel.
 * The tube is treated as locally straight, so the exit point of the view ray
 * is solved analytically from the circular cross-section, then STEPS samples
 * gather smoke, filaments, sparkles and razor-thin "lightning sheets".
 * Shared GLSL with the vanilla version (src/effects/knot/knot.js).
 */
export const coreVertex = /* glsl */ `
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

export const coreFragment = /* glsl */ `
uniform float uTime, uEnergy, uSparkle, uSmoke, uTubeR, uSheets;
uniform vec3 uCore, uGlow, uCamObj;
// STEPS (samples through the volume) comes in as a #define, so the loop can unroll.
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

export type CoreUniforms = {
  uTime: THREE.IUniform<number>;
  uEnergy: THREE.IUniform<number>;
  uSparkle: THREE.IUniform<number>;
  uSmoke: THREE.IUniform<number>;
  uSheets: THREE.IUniform<number>;
  uTubeR: THREE.IUniform<number>;
  uCore: THREE.IUniform<THREE.Color>;
  uGlow: THREE.IUniform<THREE.Color>;
  uCamObj: THREE.IUniform<THREE.Vector3>;
};

export function createCoreMaterial(steps: number): THREE.ShaderMaterial & { uniforms: CoreUniforms } {
  const uniforms: CoreUniforms = {
    uTime: { value: 0 },
    uEnergy: { value: 0.95 },
    uSparkle: { value: 1 },
    uSmoke: { value: 1 },
    uSheets: { value: 1 },
    uTubeR: { value: 0.33 },
    uCore: { value: new THREE.Color('#1a2bff') },
    uGlow: { value: new THREE.Color('#00f2e6') },
    uCamObj: { value: new THREE.Vector3() },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: coreVertex,
    fragmentShader: coreFragment,
    uniforms,
    defines: { STEPS: Math.max(4, Math.round(steps)) },
  });
  return mat as THREE.ShaderMaterial & { uniforms: CoreUniforms };
}
