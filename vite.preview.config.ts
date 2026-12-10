import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** A quick-look build without the offline service worker (for sharing a preview link). */
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: { alias: { 'virtual:pwa-register': fileURLToPath(new URL('./src/pwa/register-stub.ts', import.meta.url)) } },
  build: { outDir: 'dist-preview', chunkSizeWarningLimit: 900 },
});
