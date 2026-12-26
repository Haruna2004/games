import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const BG = '#e1ddd0'

export default defineConfig({
  server: { host: true }, // open from a phone on the same Wi-Fi
  build: { target: 'es2022', assetsInlineLimit: 0 },
  plugins: [
    VitePWA({
      registerType: 'prompt', // src/lib/pwa.ts decides when to swap versions
      injectRegister: false,
      includeAssets: ['icon.svg', 'apple-touch-icon.png', 'linen.webp', 'linen-dark.webp'],
      manifest: {
        id: '/',
        name: 'Fabricman',
        short_name: 'Fabricman',
        description: 'A maze chase sewn onto linen. Eat the stitches, dodge the moths.',
        theme_color: BG,
        background_color: BG,
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        categories: ['games'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
        globIgnores: ['**/og-image.jpg'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
