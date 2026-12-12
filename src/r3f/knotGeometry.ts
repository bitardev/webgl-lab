import * as THREE from 'three';

const TUBULAR = 320;

/** Point on the (p, q) torus knot, matching THREE.TorusKnotGeometry's curve. */
function knotPoint(u: number, R: number, p: number, q: number, out: THREE.Vector3): THREE.Vector3 {
  const cu = Math.cos(u), su = Math.sin(u), qu = (q / p) * u, cs = Math.cos(qu);
  return out.set(R * (2 + cs) * 0.5 * cu, R * (2 + cs) * su * 0.5, R * Math.sin(qu) * 0.5);
}

/**
 * Core geometry with a per-vertex frame for the volume shader:
 * aTangent = the knot's direction, aOffset = vector from the centre line to the vertex.
 */
export function createCoreGeometry(R: number, tube: number, p: number, q: number, radial = 32): THREE.TorusKnotGeometry {
  const geo = new THREE.TorusKnotGeometry(R, tube, TUBULAR, radial, p, q);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const tan = new Float32Array(pos.count * 3);
  const off = new Float32Array(pos.count * 3);
  const c0 = new THREE.Vector3(), c1 = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= TUBULAR; i++) {
    const u = (i / TUBULAR) * p * Math.PI * 2;
    knotPoint(u, R, p, q, c0);
    knotPoint(u + 0.001, R, p, q, c1).sub(c0).normalize();
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      v.fromBufferAttribute(pos, k).sub(c0);
      tan.set([c1.x, c1.y, c1.z], k * 3);
      off.set([v.x, v.y, v.z], k * 3);
    }
  }
  geo.setAttribute('aTangent', new THREE.BufferAttribute(tan, 3));
  geo.setAttribute('aOffset', new THREE.BufferAttribute(off, 3));
  return geo;
}

export const GLASS_SEGMENTS = { tubular: TUBULAR, radial: 48 } as const;
