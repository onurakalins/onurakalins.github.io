import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), ...(mode === 'web' ? [viteSingleFile()] : [])],
  build: { outDir: mode === 'web' ? 'dist-web' : 'dist', chunkSizeWarningLimit: 3000 },
  test: { include: ['test/**/*.test.ts'] },
}))
