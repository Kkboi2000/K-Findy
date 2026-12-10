import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Relative base so the build works at any GitHub Pages path (e.g. /k-findy/).
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'K-Findy',
        short_name: 'K-Findy',
        description: 'Spot the differences between two pictures, alone or with friends.',
        theme_color: '#0e1f39',
        background_color: '#0e1f39',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell is precached; photos are cached the first time you play them.
        globPatterns: ['**/*.{js,css,html,woff2}', 'icons/*.png', 'assets/logo-mark-*.png'],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: ({ request, sameOrigin }) => sameOrigin && request.destination === 'image',
            handler: 'CacheFirst',
            options: { cacheName: 'kfindy-pictures', expiration: { maxEntries: 150 } },
          },
        ],
      },
    }),
  ],
});
