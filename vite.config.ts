import { defineConfig } from 'vite';

/**
 * `base: './'` keeps every asset path relative, which is required when the same
 * build is hosted under a GitHub Pages sub-path or zipped for a game portal.
 */
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    assetsInlineLimit: 4096,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        manualChunks: {
          phaser: ['phaser'],
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
  },
});
