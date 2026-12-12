# WebGL lab · Youssef Bitar

Live at **https://webgl.develop-better-solutions.com**

A small portfolio of real-time graphics work: custom GLSL in Three.js, and the same kind of effect rebuilt in React Three Fiber with TypeScript.

## Featured pages

Full landing pages for fictional brands (plus one hero for Develop Better Solutions), served as-is from [`public/work`](public/work):

| Page | What it shows |
|---|---|
| [Bezel Clock store hero](https://webgl.develop-better-solutions.com/work/bezel-hero/) | A chrome wall clock in front of giant type: HDR reflections, soft shadow on the letters, animated poses driven by the product UI, and a striped cart drawer. The cart is front-end only; nothing is sent. |
| [Ripple breathing guide](https://webgl.develop-better-solutions.com/work/ripple-hero/) | A chrome ball over water, ray traced in one shader with analytic depth of field; inhales lift the ball and drop rings, and the UI is pinned to its projected position. Also the live hero of the home page. |
| [Stipple Echo hero](https://webgl.develop-better-solutions.com/work/stipple/) | A procedural figure drawn as embossed dots, mirrored and echoed in endless diamond frames with dispersion fringes, in one full-screen pass. |
| [Pane product page](https://webgl.develop-better-solutions.com/work/pane-hero/) | A frameless screen in one shader; page UI is positioned from the 3D pane's projected rect. |

## Shader experiments

| Demo | What it shows |
|---|---|
| [Country Relief](https://webgl.develop-better-solutions.com/demos/countries) · [`src/effects/countries`](src/effects/countries/countries.js) | Real elevation data as a height field, displaced in the vertex shader under a decaying pointer trail; soft cast shadows computed once in a Web Worker and packed into a half-float `DataTexture`. |
| [Glass Knot](https://webgl.develop-better-solutions.com/demos/knot) · [`src/effects/knot`](src/effects/knot/knot.js) | A per-pixel volume ray march (smoke, filaments, sheet crossings) inside a transmissive, iridescent `MeshPhysicalMaterial`; HDR light pre-processed on load and prefiltered with PMREM; selective bloom. |
| [Iris Strands](https://webgl.develop-better-solutions.com/demos/iris) · [`src/effects/iris`](src/effects/iris/iris.js) | 7,500 strands shaped entirely in the vertex shader from GPU noise, drawn in a single call with additive blending. |
| [Glass Knot in R3F](https://webgl.develop-better-solutions.com/demos/r3f-knot) · [`src/r3f`](src/r3f) | The knot as typed React components: shader step count as a compile-time `#define`, memoised geometry with a custom tangent frame, an HDR studio hook, `@react-three/postprocessing`, a demand frameloop on a 30 fps budget, and adaptive DPR via `PerformanceMonitor`. |

## Performance rules every demo follows

- One canvas, as few draw calls as the look allows, no post-processing unless it earns its cost.
- Frame-rate cap (30 fps) and pixel-ratio cap.
- Rendering stops when the canvas is offscreen or the tab is hidden.
- `prefers-reduced-motion` gets a still frame.
- The home page runs one live effect; the cards are images, so it never holds several WebGL contexts.

## Run it

```bash
npm install
npm run dev
```

`npm run build` typechecks and builds to `dist/`. It is served as static assets on Cloudflare (`wrangler.jsonc`).

## Credits

- Elevation: [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (SRTM, GMTED, ETOPO1 and other open sources). Country outlines: [Natural Earth](https://www.naturalearthdata.com/) (public domain).
- HDRI: Royal Esplanade, [Poly Haven](https://polyhaven.com/) (CC0).
- Built with [three.js](https://threejs.org/), [React Three Fiber](https://r3f.docs.pmnd.rs/), drei, postprocessing and leva.

## Licence

© 2026 Youssef Bitar. All rights reserved. The code is published for review as part of a portfolio; please ask before reusing it.
