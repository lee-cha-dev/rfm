import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import process from 'node:process'

const API_ORIGIN = 'http://127.0.0.1:8788'

// https://vite.dev/config/
export default defineConfig({
  base: process.env.PAGES_BASE_PATH || '/',
  plugins: [react()],
  server: {
    // `npm run dev:api` serves the Pages Functions (and local D1) on :8788.
    // Keep the browser's Host header (no changeOrigin) so the API sees
    // http://localhost:5173 as its origin: Google's OAuth redirect URI, the
    // same-origin write check, and cookies all then match the page you use.
    proxy: {
      '/api': { target: API_ORIGIN },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/tests/setup.js',
  },
})
