import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * A quick-look build without the offline service worker (for sharing a preview link).
 * Preview pages can't reach other servers, so it is built without the Supabase settings
 * and says that Team mode lives on the GitHub Pages site.
 */
export default defineConfig({
  base: './',
  envDir: 'preview-has-no-env',
  define: { 'import.meta.env.VITE_PREVIEW': JSON.stringify('1') },
  plugins: [react()],
  resolve: { alias: { 'virtual:pwa-register': fileURLToPath(new URL('./src/pwa/register-stub.ts', import.meta.url)) } },
  build: { outDir: 'dist-preview', chunkSizeWarningLimit: 900 },
});
