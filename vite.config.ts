import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import { crx } from '@crxjs/vite-plugin'
import manifest from './manifest.json'

// package.json is the single source of truth for the extension version.
const { version } = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as { version: string }

export default defineConfig({
  plugins: [
    crx({ manifest: { ...manifest, version } }),
  ],
  // 扩展页面 Origin 为 chrome-extension://，与 HMR WebSocket token 校验不兼容，开发时跳过
  legacy: {
    skipWebSocketTokenCheck: true,
  },
  server: {
    port: 5173,
    cors: {
      origin: /^chrome-extension:\/\/[a-p]{32}$/,
    },
    hmr: true,
  },
  build: {
    minify: 'esbuild',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: undefined,
      }
    }
  }
})
