import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url))

// One build, one page per game. Pages share chunks (React, fonts, linen) but never load each other's code.
export default defineConfig({
  root: at('./apps'),
  publicDir: at('./public'),
  envDir: at('.'),
  resolve: { alias: { '@kit': at('./kit') } },
  build: { outDir: at('./dist'), emptyOutDir: true },
  environments: {
    client: {
      build: {
        rolldownOptions: {
          input: {
            hub: at('./apps/index.html'),
            whot: at('./apps/whot/index.html'),
            stitchfour: at('./apps/stitchfour/index.html'),
            ludo: at('./apps/ludo/index.html'),
            chess: at('./apps/chess/index.html'),
            patchwords: at('./apps/patchwords/index.html'),
            checkers: at('./apps/checkers/index.html'),
            snakes: at('./apps/snakes/index.html'),
            tictactoe: at('./apps/tictactoe/index.html'),
            fabricman: at('./apps/fabricman/index.html'),
            admin: at('./apps/admin/stats/index.html'),
            notfound: at('./apps/404.html'),
          },
        },
      },
    },
  },
  server: { host: true, fs: { allow: [at('.')] } }, // host: reachable from a phone on the same Wi-Fi
  plugins: [
    react(),
    cloudflare({ configPath: at('./wrangler.jsonc') }),
    VitePWA({
      registerType: 'prompt', // each page decides when to activate
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'Fabric Games',
        short_name: 'Games',
        description: 'Cozy games on cloth. Play alone or with friends.',
        theme_color: '#e8e5da',
        background_color: '#e8e5da',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,webp,woff2,mp3}'],
        globIgnores: ['404.html', 'admin/**', 'assets/admin-*'],
        navigateFallback: null, // every page is precached under its own address
        ignoreURLParametersMatching: [/./], // ?room=CODE is still the same page
        // the dictionary is big and only one game needs it: kept from the first time it's opened
        runtimeCaching: [{ urlPattern: /\/patchwords\/words-\d+\.bin$/, handler: 'CacheFirst', options: { cacheName: 'words', expiration: { maxEntries: 1 } } }],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
