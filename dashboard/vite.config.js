import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Forwards a request to the live site (see the comment on the proxy below).
const LIVE = 'https://orbit-orbit-3ba0.vercel.app';
const liveApi = {
  target: LIVE,
  changeOrigin: true,
  configure: (proxy) => {
    proxy.on('proxyReq', (proxyReq) => proxyReq.setHeader('Origin', LIVE));
  }
};

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      // The Vercel functions in api/ do not run under `vite`, so the Sheets and Lead analytics screens would get a 404.
      // Only the sheet API, the database API and sign-in are forwarded to the live site (they check the signed-in user's token
      // and that the Origin is its own); /api/send-email and /api/send-whatsapp are deliberately left out so a local test
      // can never send a real message.
      '/api/ats': liveApi,
      '/api/db': liveApi,
      '/api/auth': liveApi
    }
  }
})
