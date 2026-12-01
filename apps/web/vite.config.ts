import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const api = process.env['AVALIA_API'] ?? 'http://localhost:8787'

export default defineConfig({
  plugins: [react()],
  resolve: { conditions: ['development'] },
  server: { port: 5178, proxy: { '/api': api, '/blog': api } },
  preview: { port: 5178, proxy: { '/api': api, '/blog': api } },
})
