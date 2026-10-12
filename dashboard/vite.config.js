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
        rewrite: (path) => path.replace(/^\/supabase-proxy/, '')
      }
    }
  }
})
