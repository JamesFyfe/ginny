import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// GitHub project pages are served from /ginny/. Local dev stays at /.
const base = process.env.GITHUB_PAGES === 'true' ? '/ginny/' : '/'

export default defineConfig({
  base,
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
    testTimeout: 20000,
  },
  optimizeDeps: {
    exclude: ['@dimforge/rapier3d-compat'],
  },
})
