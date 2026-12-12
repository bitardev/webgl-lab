import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';

/**
 * Renders at a fixed rate with frameloop="demand": a timer invalidates the canvas
 * at `fps`, and nothing renders while the tab is hidden or the canvas is offscreen.
 */
export function FrameBudget({ fps = 30 }: { fps?: number }) {
  const invalidate = useThree((s) => s.invalidate);
  const canvas = useThree((s) => s.gl.domElement);

  useEffect(() => {
    let raf = 0, last = 0, visible = true;
    const interval = 1000 / fps;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden || now - last < interval - 2) return;
      last = now;
      invalidate();
    };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(canvas);
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, [fps, invalidate, canvas]);

  return null;
}
