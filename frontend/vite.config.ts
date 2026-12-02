import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Electron-safe: relative asset paths so the built app works from file://
export default defineConfig({
  plugins: [react()],
  base: './',
  server: { port: 5173, host: '127.0.0.1' },
  build: { outDir: 'dist', emptyOutDir: true },
})
