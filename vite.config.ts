import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// `LAB=1`: the experimental site, where the games also come in wood, plastic, paper, metal and water (kit/look)
const LAB = !!process.env.LAB

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url))

// First thing in every page. If one of its files won't load (a deploy is still spreading, or the page is an
// old copy), try again with a fresh page: up to four times, waiting longer each time.
const HEAL = `(function(){
  var K='games:heal',hurt=false
  function tries(v){try{if(v===undefined)return Number(sessionStorage.getItem(K))||0;v?sessionStorage.setItem(K,v):sessionStorage.removeItem(K);return true}catch(e){return v===undefined?9:false}}
  addEventListener('error',function(e){
    var t=e.target
    if(hurt||!t||!/^(LINK|SCRIPT)$/.test(t.tagName)||(t.href||t.src||'').indexOf('/assets/')<0||!navigator.onLine)return
    hurt=true
    var n=tries()
    if(n>3||!tries(n+1))return
    setTimeout(function(){location.reload()},[300,2000,6000,15000][n])
  },true)
  addEventListener('load',function(){if(!hurt)tries(0)})
})()`

/** Tells the hub which files each game needs, so it can fetch them the moment one is touched. */
const gameFiles: Plugin = {
  name: 'game-files',
  transformIndexHtml: {
    order: 'post',
    handler(_html, { bundle, filename }) {
      if (!filename.endsWith('/apps/index.html')) return
      const out: Record<string, string[]> = {}
      for (const c of Object.values(bundle ?? {})) {
        const game = c.type === 'chunk' && c.isEntry && /\/apps\/(\w+)\/index\.html$/.exec(c.facadeModuleId ?? '')?.[1]
        if (!game) continue
        const files = new Set<string>()
        const add = (name: string) => {
          const chunk = bundle![name]
          if (files.has(name) || chunk?.type !== 'chunk') return
          files.add(name)
          chunk.viteMetadata?.importedCss.forEach((f) => files.add(f))
          chunk.imports.forEach(add)
        }
        add(c.fileName)
        out[game] = [...files].map((f) => `/${f}`)
      }
      return [{ tag: 'script', attrs: { type: 'application/json', id: 'game-files' }, children: JSON.stringify(out), injectTo: 'body-prepend' as const }]
    },
  },
}

/** The experimental site says so, stays out of search results, and knows its material before first paint. */
const lab: Plugin = {
  name: 'lab',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => ({
      html: html.replace('<title>Fabric Games</title>', '<title>Fabric Games, experimental</title>'),
      tags: [
        { tag: 'meta', attrs: { name: 'robots', content: 'noindex' } },
        { tag: 'script', children: `try{document.documentElement.dataset.look=localStorage.getItem('games:look')||'fabric'}catch(e){}`, injectTo: 'head-prepend' },
      ],
    }),
  },
}

// One build, one page per game. Pages share chunks (React, fonts, linen) but never load each other's code.
export default defineConfig({
  root: at('./apps'),
  publicDir: at('./public'),
  envDir: at('.'),
  resolve: { alias: { '@kit': at('./kit'), '@look': at(LAB ? './kit/look/index.ts' : './kit/look/none.ts') } },
  build: { outDir: at(LAB ? './dist-lab' : './dist'), emptyOutDir: true },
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
            scribble: at('./apps/scribble/index.html'),
            checkers: at('./apps/checkers/index.html'),
            snakes: at('./apps/snakes/index.html'),
            tictactoe: at('./apps/tictactoe/index.html'),
            dots: at('./apps/dots/index.html'),
            ayo: at('./apps/ayo/index.html'),
            knowme: at('./apps/knowme/index.html'),
            memory: at('./apps/memory/index.html'),
            needle: at('./apps/needle/index.html'),
            chalk: at('./apps/chalk/index.html'),
            untangle: at('./apps/untangle/index.html'),
            colour: at('./apps/colour/index.html'),
            solitaire: at('./apps/solitaire/index.html'),
            jigsaw: at('./apps/jigsaw/index.html'),
            daily: at('./apps/daily/index.html'),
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
    gameFiles,
    { name: 'heal', transformIndexHtml: () => [{ tag: 'script', children: HEAL, injectTo: 'head-prepend' }] },
    ...(LAB ? [lab] : []),
    cloudflare({ configPath: at(LAB ? './wrangler.lab.jsonc' : './wrangler.jsonc') }),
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
        globIgnores: ['404.html', 'admin/**', 'assets/admin-*', 'pictures/!(*-small).webp', 'assets/look-*.webp'],
        navigateFallback: null, // every page is precached under its own address
        ignoreURLParametersMatching: [/./], // ?room=CODE is still the same page
        // the dictionary is big and only one game needs it: kept from the first time it's opened
        runtimeCaching: [{ urlPattern: /\/scribble\/words-\d+\.bin$/, handler: 'CacheFirst', options: { cacheName: 'words', expiration: { maxEntries: 1 } } }, { urlPattern: /\/pictures\/[\w-]+\.webp$/, handler: 'StaleWhileRevalidate', options: { cacheName: 'pictures', expiration: { maxEntries: 60 } } }],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
