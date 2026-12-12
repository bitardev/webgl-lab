import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { createCoreMaterial } from './coreMaterial';
import { createCoreGeometry, GLASS_SEGMENTS } from './knotGeometry';

export type GlassKnotProps = {
  p: number;
  q: number;
  tube: number;
  coreSize: number;
  steps: number;
  energy: number;
  smoke: number;
  sheets: number;
  sparkle: number;
  iridescence: number;
  speed: number;
  follow: number;
  coreColor: string;
  glowColor: string;
};

const R = 1;
const reduceMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function GlassKnot(props: GlassKnotProps) {
  const { p, q, tube, coreSize, steps } = props;
  const group = useRef<THREE.Group>(null);
  const core = useRef<THREE.Mesh>(null);
  const spin = useRef(0);
  const smooth = useRef(new THREE.Vector2());

  // Geometry only rebuilds when the shape changes; the volume needs its tangent frame.
  const glassGeo = useMemo(() => new THREE.TorusKnotGeometry(R, tube, GLASS_SEGMENTS.tubular, GLASS_SEGMENTS.radial, p, q), [tube, p, q]);
  const coreGeo = useMemo(() => createCoreGeometry(R, tube * coreSize, p, q), [tube, coreSize, p, q]);
  // STEPS is a compile-time #define, so changing it recompiles the program (and nothing else does).
  const coreMat = useMemo(() => createCoreMaterial(steps), [steps]);

  useEffect(() => () => glassGeo.dispose(), [glassGeo]);
  useEffect(() => () => coreGeo.dispose(), [coreGeo]);
  useEffect(() => () => coreMat.dispose(), [coreMat]);

  // Cheap per-render uniform updates (no re-render of the scene graph).
  const u = coreMat.uniforms;
  u.uEnergy.value = props.energy;
  u.uSmoke.value = props.smoke;
  u.uSheets.value = props.sheets;
  u.uSparkle.value = props.sparkle;
  u.uTubeR.value = tube * coreSize;
  u.uCore.value.set(props.coreColor);
  u.uGlow.value.set(props.glowColor);

  const shown = useRef(false);
  useFrame((state, delta) => {
    const g = group.current, c = core.current;
    if (!g || !c) return;
    if (!shown.current) {
      // First frame drawn: shaders are compiled, drop the loading note.
      shown.current = true;
      document.getElementById('loading')?.remove();
    }
    const dt = Math.min(delta, 0.1);
    if (!reduceMotion) {
      spin.current += dt * 0.12 * props.speed;
      u.uTime.value += dt * props.speed;
    }
    smooth.current.lerp(state.pointer, 1 - Math.exp(-dt * 3));
    const s = smooth.current;
    g.rotation.set(0.35 - s.y * 0.5 * props.follow, spin.current + s.x * 0.7 * props.follow, 0.15 + spin.current * 0.4);
    g.updateMatrixWorld();
    // The shader marches in the core's object space, so give it the camera there.
    c.worldToLocal(u.uCamObj.value.copy(state.camera.position));
  });

  return (
    <group ref={group}>
      <mesh ref={core} geometry={coreGeo} material={coreMat} />
      <mesh geometry={glassGeo}>
        <meshPhysicalMaterial
          color="#e9ecff"
          metalness={0}
          roughness={0.04}
          transmission={1}
          thickness={0.3}
          ior={1.3}
          clearcoat={1}
          clearcoatRoughness={0.03}
          iridescence={props.iridescence}
          iridescenceIOR={1.3}
          iridescenceThicknessRange={[200, 600]}
          envMapIntensity={1.15}
          attenuationColor="#5b4dff"
          attenuationDistance={2.2}
        />
      </mesh>
    </group>
  );
}
