import * as fx from '../effects/iris/iris.js';
import { mountDemo, type EffectModule } from './mount';

mountDemo(fx as unknown as EffectModule, {
  title: 'Iris Strands',
  blurb: 'Thousands of fine strands swaying like hair under water. Every strand is shaped in the vertex shader from smooth noise: no per-frame CPU work, one draw call.',
  tech: ['vertex-shader animation', 'GPU noise', 'additive lines', 'single draw call', 'pointer field'],
  source: 'src/effects/iris/iris.js',
});
