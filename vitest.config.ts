import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Separate from vite.config.ts so tests don't boot the Cloudflare/PWA plugins.
export default defineConfig({
  resolve: { alias: {
      '@kit': fileURLToPath(new URL('./kit', import.meta.url)),
      '@look': fileURLToPath(new URL('./kit/look/none.ts', import.meta.url)),
    } },
  test: { include: ['apps/**/*.test.ts', 'kit/**/*.test.ts', 'server/**/*.test.ts'] },
})
