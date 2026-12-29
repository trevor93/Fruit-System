import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

const demo = process.env.VITE_DEMO === '1';
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // The demo month is written only into the demo build: the client's site never holds it (section 14).
  define: { __DEMO__: JSON.stringify(demo) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt', // lib/update.ts chooses the moment
      includeAssets: ['icon-64.png', 'status-96.png', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'FruitPhil', short_name: 'FruitPhil', description: 'Sell, buy and count fruit, waste less, and know who owes you.', lang: 'en',
        theme_color: '#000000', background_color: '#000000', display: 'standalone', start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // clientsClaim: the first visit works without a network too, before the page is opened a second time.
      workbox: { clientsClaim: true, globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2,mp3}'], navigateFallback: '/index.html', navigateFallbackDenylist: [/^\/api\//, /^\/downloads\//, /^\/\.netlify\//], globIgnores: ['downloads/**'] },
    }),
  ],
  build: { target: 'es2020', chunkSizeWarningLimit: 700, outDir: demo ? 'dist-demo' : 'dist' },
});
