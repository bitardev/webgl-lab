import { Suspense, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { AdaptiveDpr, PerformanceMonitor } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { Leva, folder, useControls } from 'leva';
import { GlassKnot } from './GlassKnot';
import { FrameBudget } from './FrameBudget';
import { FitCamera } from './FitCamera';
import { useStudioHdri } from './useStudioHdri';

function Studio() {
  useStudioHdri(1.2);
  return null;
}

// ?capture hides the UI, for making preview images.
const capture = new URLSearchParams(window.location.search).has('capture');

export function App() {
  const [dpr, setDpr] = useState(1.5);
  const c = useControls({
    Shape: folder({
      p: { value: 2, min: 1, max: 7, step: 1 },
      q: { value: 3, min: 1, max: 9, step: 1 },
      tube: { value: 0.42, min: 0.15, max: 0.6, step: 0.01, label: 'thickness' },
      coreSize: { value: 0.78, min: 0.3, max: 0.95, step: 0.01, label: 'core' },
    }),
    Volume: folder({
      steps: { value: 18, min: 6, max: 32, step: 1, label: 'march steps' },
      energy: { value: 0.95, min: 0, max: 3, step: 0.01 },
      smoke: { value: 1, min: 0, max: 3, step: 0.01 },
      sheets: { value: 1, min: 0, max: 3, step: 0.01, label: 'lightning' },
      sparkle: { value: 1, min: 0, max: 3, step: 0.01 },
      coreColor: { value: '#1a2bff', label: 'core colour' },
      glowColor: { value: '#00f2e6', label: 'glow colour' },
    }),
    Look: folder({
      iridescence: { value: 0.85, min: 0, max: 1, step: 0.01, label: 'rainbow' },
      bloom: { value: 0.6, min: 0, max: 2.5, step: 0.01 },
      speed: { value: 1, min: 0, max: 4, step: 0.05 },
      follow: { value: 1, min: 0, max: 3, step: 0.05 },
    }),
  });

  return (
    <>
      <Leva hidden={capture} collapsed={window.innerWidth < 700} titleBar={{ title: 'Tune' }} />
      <Canvas
        frameloop="demand"
        dpr={dpr}
        camera={{ fov: 30, position: [0, 0, 8.6], near: 0.1, far: 50 }}
        gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: THREE.NeutralToneMapping }}
        onCreated={({ scene }) => { scene.background = new THREE.Color('#07080c'); }}
      >
        {/* Drop resolution when the GPU can't keep up, raise it again when it can. */}
        <PerformanceMonitor onIncline={() => setDpr(2)} onDecline={() => setDpr(1)} />
        <AdaptiveDpr pixelated={false} />
        <FrameBudget fps={30} />
        <FitCamera />
        {/* The knot renders straight away; the HDR studio light streams in behind it. */}
        <GlassKnot {...c} />
        <Suspense fallback={null}>
          <Studio />
        </Suspense>
        {c.bloom > 0 ? (
          <EffectComposer multisampling={4}>
            <Bloom intensity={c.bloom} luminanceThreshold={1} luminanceSmoothing={0.2} mipmapBlur />
          </EffectComposer>
        ) : <></>}
      </Canvas>
    </>
  );
}
