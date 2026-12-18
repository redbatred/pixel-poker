import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    // The server embeds this folder; it is build output and not committed.
    outDir: '../backend/assets/dist',
    emptyOutDir: true,
    target: 'es2022',
    // Ship a single JS bundle (no lazy-loaded hashed chunks). This avoids the
    // "Failed to fetch dynamically imported module" error that occurs when a
    // redeploy replaces chunk hashes while a client holds a stale index.html.
    modulePreload: false,
    rollupOptions: {
      output: { inlineDynamicImports: true },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/ws': {
        target: 'ws://localhost:8080',
        ws: true,
      },
    },
  },
});