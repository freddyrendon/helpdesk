import { defineConfig, devices } from '@playwright/test'

// End to end: Rails serves the built SPA (run `pnpm build` first, or `pnpm e2e`,
// which does) against a database of its own, rebuilt from the demo template.
// The development environment keeps real CSRF checks, jobs, rate limits and
// Action Cable while speaking plain HTTP.
const PORT = Number(process.env.E2E_PORT ?? 3100)
const DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? 'postgres://helpdesk:helpdesk@localhost:5433/helpdesk_e2e'
// `pnpm screenshots` regenerates docs/screenshots/ instead of testing.
const screenshots = Boolean(process.env.SCREENSHOTS)

export default defineConfig({
  testDir: './e2e',
  testMatch: screenshots ? 'screenshots.ts' : '*.spec.ts',
  // One Rails server and one database: the specs take turns.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: [
      // schema:load, not db:prepare: that would seed the template only for
      // demo:rebuild to build it again.
      'bin/rails db:create db:schema:load demo:rebuild',
      `exec bin/rails server -p ${PORT} -P tmp/pids/e2e.pid`,
    ].join(' && '),
    cwd: '..',
    env: { DATABASE_URL, RAILS_ENV: 'development' },
    url: `http://localhost:${PORT}/up`,
    timeout: 180_000,
    reuseExistingServer: false,
    stdout: 'ignore',
    stderr: 'pipe',
  },
})
