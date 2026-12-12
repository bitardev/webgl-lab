import * as fx from '../effects/countries/countries.js';
import { mountDemo, type EffectModule } from './mount';

mountDemo(fx as unknown as EffectModule, {
  title: 'Country Relief',
  blurb: 'A country drawn flat and coloured by real elevation. Move the pointer: the land under it rises into shaded 3D relief with soft shadows, then settles flat again.',
  tech: ['GLSL', 'height-field displacement', 'DataTexture', 'shadow mapping', 'decaying pointer trail'],
  source: 'src/effects/countries/countries.js',
  background: '#efebf1',
  credit: 'Elevation: AWS Terrain Tiles (SRTM, GMTED, ETOPO1). Outlines: Natural Earth.',
});
