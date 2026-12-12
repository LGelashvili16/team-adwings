import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

const runningDbIntegrationTests =
  Object.entries(process.env).some(
    ([key, value]) => /^RUN_.*_DB_TESTS$/.test(key) && value === '1',
  ) || Boolean(process.env.GPS_TEST_DATABASE_URL)

const devServerTests = ['src/lib/server-fn-dev.test.ts']

const unitEnv = runningDbIntegrationTests ? undefined : { DATABASE_URL: '' }

export default defineConfig({
  plugins: [
    {
      name: 'pwa-register-test-module',
      resolveId(id) {
        // The production plugin generates this module; hook tests provide its implementation with vi.mock.
        if (id === 'virtual:pwa-register') return id
      },
    },
  ],
  resolve: {
    alias: {
      '#': fileURLToPath(new URL('./src', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    // Match CI (no .env / DATABASE_URL) during unit tests so unmocked #/db imports fail locally.
    env: unitEnv,
    // Database suites create, migrate and drop their own PostgreSQL databases in setup hooks.
    // With every suite enabled those hooks compete for the machine and can exceed the 10-second
    // default, so they get more time; unit-only runs keep the default.
    hookTimeout: runningDbIntegrationTests ? 60_000 : undefined,
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/**/*.test.ts'],
          exclude: [...devServerTests],
        },
      },
      {
        extends: true,
        test: {
          // These tests boot a real Vite dev server. Running them in a later group, after the
          // other projects finish, keeps full-suite CPU contention from pushing them past their timeout.
          name: 'dev-server',
          environment: 'node',
          include: [...devServerTests],
          sequence: { groupOrder: 1 },
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          pool: 'vmThreads',
          setupFiles: ['./tests/setup.ts'],
          include: ['src/**/*.test.tsx'],
        },
      },
    ],
  },
})
