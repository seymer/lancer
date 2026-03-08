import { defineConfig } from 'vite'
import { crx } from '@crxjs/vite-plugin'
import manifest from './manifest.json'

export default defineConfig({
  plugins: [
    crx({ manifest }),
  ],
  // 扩展页面 Origin 为 chrome-extension://，与 HMR WebSocket token 校验不兼容，开发时跳过
  legacy: {
    skipWebSocketTokenCheck: true,
  },
  server: {
    port: 5173,
    cors: true,
    headers: {
      'Access-Control-Allow-Origin': '*',
    },
    hmr: {
      port: 5173,
      clientPort: 5173,
    },
  },
  build: {
    minify: false,      // Web Store 要求可读代码
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: undefined,
      }
    }
  }
})
