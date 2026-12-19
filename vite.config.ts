/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, type ProxyOptions } from 'vite'

// www.chess.com endpoints (e.g. /callback/live/game/{id}) are not CORS-enabled,
// so the dev and preview servers proxy them under /chesscom-www.
// api.chess.com is CORS-enabled but sits behind Cloudflare, which sometimes answers browser
// requests from localhost with a 403 and no CORS header; the dev server proxies it too.
const stripClientHeaders: ProxyOptions['configure'] = (proxy) => {
  // Do not leak the local dev origin/referer/cookies to chess.com.
  proxy.on('proxyReq', (proxyReq) => {
    proxyReq.removeHeader('origin')
    proxyReq.removeHeader('referer')
    proxyReq.removeHeader('cookie')
  })
}
const chessComProxy: Record<string, ProxyOptions> = {
  '/chesscom-api': {
    target: 'https://api.chess.com',
    changeOrigin: true,
    secure: true,
    rewrite: (path) => path.replace(/^\/chesscom-api/, ''),
    headers: { 'User-Agent': 'chess-coach-dev', Accept: 'application/json' },
    configure: stripClientHeaders,
  },
  '/chesscom-www': {
    target: 'https://www.chess.com',
    changeOrigin: true,
    secure: true,
    rewrite: (path) => path.replace(/^\/chesscom-www/, ''),
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'application/json, text/plain, */*',
    },
    configure: (proxy) => {
      // Do not leak the local dev origin/referer/cookies to chess.com.
      proxy.on('proxyReq', (proxyReq) => {
        proxyReq.removeHeader('origin')
        proxyReq.removeHeader('referer')
        proxyReq.removeHeader('cookie')
      })
    },
  },
}

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages serves the app under /<repo>/; the deploy workflow sets BASE_PATH.
  base: process.env.BASE_PATH || '/',
  plugins: [react()],
  server: { proxy: chessComProxy },
  preview: { proxy: chessComProxy },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
})
