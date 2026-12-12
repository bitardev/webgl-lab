import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';

/** Keeps the knot inside the shorter side of the viewport (portrait phones included). */
export function FitCamera({ distance = 9.6 }: { distance?: number }) {
  const camera = useThree((s) => s.camera);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const aspect = width / Math.max(height, 1);
    camera.position.z = aspect < 1 ? distance / aspect : distance;
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, width, height, distance, invalidate]);
  return null;
}
