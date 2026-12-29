import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // start-postgres.ts starts and migrates the suite's Postgres once, and setup.ts empties it before each test.
    globalSetup: ['src/test/start-postgres.ts'],
    setupFiles: ['src/test/setup.ts'],
    sequence: {
      shuffle: false,
    },
    fileParallelism: false,
    coverage: {
      reporter: ['text', 'html'],
      exclude: ['node_modules/', 'src/**/*.test.ts'],
    },
  },
})
