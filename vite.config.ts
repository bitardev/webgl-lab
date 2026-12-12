import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

const page = (p: string) => resolve(__dirname, p);

export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        home: page('index.html'),
        countries: page('demos/countries.html'),
        knot: page('demos/knot.html'),
        iris: page('demos/iris.html'),
        r3f: page('demos/r3f-knot.html'),
      },
      output: {
        manualChunks: { three: ['three'] },
      },
    },
  },
});
