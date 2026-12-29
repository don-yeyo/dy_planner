import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version)
  },
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'favicon.svg', 'logo.png', 'icons/*.png'],
      injectManifest: {
        globIgnores: ['manuales/**']
      },
      manifest: {
        name: 'DY Planner · Don Yeyo S.A.',
        short_name: 'DY Planner',
        description: 'Portal de solicitudes de servicio, soporte y proyectos de Sistemas — Don Yeyo S.A.',
        theme_color: '#0d2c5c',
        background_color: '#f4f4f4',
        display: 'standalone',
        start_url: '/',
        lang: 'es',
        icons: [
          {
            src: '/icons/icon-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable'
          },
          {
            src: '/icons/icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ],
  server: {
    port: 5173
  }
});
