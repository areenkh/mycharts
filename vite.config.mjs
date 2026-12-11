import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      'tactile-vega-lite': fileURLToPath(
        new URL(
          './node_modules/tactile-vega-lite/dist/index.js',
          import.meta.url
        )
      )
    }
  },
  optimizeDeps: {
    include: ['tactile-vega-lite']
  }
});