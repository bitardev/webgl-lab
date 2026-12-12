import { useEffect } from 'react';
import * as THREE from 'three';
import { useLoader, useThree } from '@react-three/fiber';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const HDRI = '/hdri/royal_esplanade_1k.hdr';

/**
 * Loads the HDR photo and turns it into a soft, cool studio light:
 * desaturate and clamp the hot spots (so bloom never catches the sun),
 * box-filter it down to 384×192 (reflections become smooth light shapes),
 * then prefilter with PMREM for the physical material.
 */
export function useStudioHdri(rotationY = 1.2): void {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const src = useLoader(RGBELoader, HDRI, (loader) => loader.setDataType(THREE.FloatType));

  useEffect(() => {
    const image: { data: unknown; width: number; height: number } = src.image;
    // FloatType was requested; bail out rather than misread half-float data.
    if (!(image.data instanceof Float32Array)) return;
    const d = image.data, W = image.width, H = image.height;
    const w = 384, h = 192, fx = W / w, fy = H / h;
    const small = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let l = 0, n = 0;
        for (let yy = Math.floor(y * fy); yy < Math.floor((y + 1) * fy); yy++) {
          for (let xx = Math.floor(x * fx); xx < Math.floor((x + 1) * fx); xx++) {
            const k = (yy * W + xx) * 4;
            l += Math.min(0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2], 5);
            n++;
          }
        }
        const k = (y * w + x) * 4, m = l / n;
        small[k] = m * 0.93; small[k + 1] = m * 0.97; small[k + 2] = m * 1.06; small[k + 3] = 1;
      }
    }
    const soft = new THREE.DataTexture(small, w, h, THREE.RGBAFormat, THREE.FloatType);
    soft.mapping = THREE.EquirectangularReflectionMapping;
    soft.magFilter = soft.minFilter = THREE.LinearFilter;
    soft.needsUpdate = true;
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromEquirectangular(soft).texture;
    pmrem.dispose();
    soft.dispose();

    const prev = scene.environment;
    scene.environment = env;
    scene.environmentRotation.set(0, rotationY, 0);
    return () => {
      scene.environment = prev;
      env.dispose();
    };
  }, [gl, scene, src, rotationY]);
}
