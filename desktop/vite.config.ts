import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => ({
  base: './',
  // Ekran metinleri src/dil içindeki öğe üreticisinden geçer, İngilizce orada çevrilir
  resolve: { alias: { 'yaprak-jsx': fileURLToPath(new URL('./src/dil', import.meta.url)) } },
  plugins: [react({ jsxImportSource: 'yaprak-jsx' }), ...(mode === 'web' ? [viteSingleFile()] : [])],
  build: { outDir: mode === 'web' ? 'dist-web' : 'dist', chunkSizeWarningLimit: 3000 },
  test: { include: ['test/**/*.test.ts'] },
}))
