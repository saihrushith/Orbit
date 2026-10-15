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
            } catch (e) {}
          });
        }
      }
    }
  }
})
