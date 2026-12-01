import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { conditions: ['development'] },
  test: {
    include: ['packages/*/src/**/*.test.ts', 'apps/api/src/**/*.test.ts', 'evals/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['packages/dominio/src/**'],
      exclude: ['**/*.test.ts', '**/index.ts'],
      thresholds: { lines: 90, branches: 85 },
    },
  },
})
