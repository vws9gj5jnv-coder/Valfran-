/// <reference types="vitest" />
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build works from any static host, a sub-path, or a
  // Capacitor WebView (file://).
  base: './',
  // Inline (empty) PostCSS config: stops Vite from picking up the parent
  // website's Tailwind setup one directory up.
  css: { postcss: {} },
  build: {
    target: 'es2020',
    sourcemap: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60000,
  },
});
