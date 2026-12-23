/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

// Keep the browser's Host header: Rails' CSRF check compares it with Origin.
const rails = { target: 'http://localhost:3000', changeOrigin: false }

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    proxy: {
      '/api': rails,
      '/rails': rails,
      '/cable': { ...rails, ws: true },
    },
  },
  build: {
    // Rails serves the built SPA; public/ holds nothing but this output
    // (static extras such as robots.txt live in frontend/public/).
    outDir: '../public',
    emptyOutDir: true,
  },
  test: {
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'http://localhost:3000' } },
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
    // Above asyncUtilTimeout (src/test/setup.ts), so a slow findBy reports itself.
    testTimeout: 20_000,
    unstubGlobals: true,
    // Node's own `localStorage` global would otherwise shadow jsdom's.
    execArgv: ['--no-experimental-webstorage'],
  },
})
