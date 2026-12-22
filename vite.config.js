import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { localAudit } from './tools/local-audit/server.js'

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [vue(), localAudit()],
})
