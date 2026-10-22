import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      // The Vercel functions in api/ do not run under `vite`, so the Sheets and Lead analytics screens would get a 404.
      // Only the read/write sheet API is forwarded to the live site (it checks the signed-in user's token and that
      // the Origin is its own); /api/send-email and /api/send-whatsapp are deliberately left out so a local test
      // can never send a real message.
      '/api/ats': {
        target: 'https://orbit-orbit-3ba0.vercel.app',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => proxyReq.setHeader('Origin', 'https://orbit-orbit-3ba0.vercel.app'));
        }
      },
      '/supabase-proxy': {
        target: 'https://104.18.38.10',
        changeOrigin: true,
        secure: false,
        headers: {
          Host: 'xpgmplgbqxmzphawhrnv.supabase.co'
        },
        rewrite: (path) => path.replace(/^\/supabase-proxy/, ''),
        configure: (proxy) => {
          proxy.on('error', (err, _req, res) => {
            console.warn('[vite-proxy notice]:', err.message);
            try {
              if (res && !res.headersSent && typeof res.writeHead === 'function') {
                res.writeHead(502, { 'Content-Type': 'text/plain' });
                res.end('Bad gateway');
              }
            } catch {}
          });
        }
      }
    }
  }
})
