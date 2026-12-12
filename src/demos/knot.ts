import * as fx from '../effects/knot/knot.js';
import { mountDemo, type EffectModule } from './mount';

mountDemo(fx as unknown as EffectModule, {
  title: 'Glass Knot',
  blurb: 'A clear glass trefoil that really refracts its core. The core is a ray-marched volume of smoke, filaments and lightning sheets, all in one fragment shader. Drag the sliders.',
  tech: ['volumetric ray march', 'MeshPhysicalMaterial transmission', 'iridescence', 'HDR → PMREM', 'UnrealBloom'],
  source: 'src/effects/knot/knot.js',
  credit: 'HDRI: Royal Esplanade, Poly Haven (CC0). There is also a React Three Fiber + TypeScript version on the home page.',
});
