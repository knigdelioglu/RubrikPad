import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      {
        name: 'disable-vite-hmr-websocket',
        transform(code, id) {
          if (id.includes('vite/dist/client/client.mjs')) {
            return {
              code: code.replace(
                'transport.connect(createHMRHandler(handleMessage));',
                '/* HMR WebSocket connection disabled in preview environment */'
              ),
              map: null,
            };
          }
          return null;
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        // The web entry point registers this only in browsers, never inside an APK.
        injectRegister: false,
        includeAssets: ['icon.svg', 'icon.png', 'favicon.png'],
        manifest: {
          name: 'RubrikPad — Hızlı Sınıf İçi Rubrik & Performans Değerlendirme',
          short_name: 'RubrikPad',
          description: 'Öğretmenler için çevrimdışı çalışabilen hızlı sınıf içi rubrik, grup ve performans değerlendirme uygulaması.',
          theme_color: '#1E3A8A',
          background_color: '#F1F5F9',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          icons: [
            {
              src: 'icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any maskable',
            },
            {
              src: 'icon.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
          navigateFallback: '/index.html',
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    worker: {
      format: 'es' as const,
    },
    server: {
      hmr: false,
      ws: false,
    },
  };
});

