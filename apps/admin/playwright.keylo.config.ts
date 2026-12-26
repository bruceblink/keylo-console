import { defineConfig, devices } from '@playwright/test'

const real = process.env.KEYLO_E2E_REAL === '1'
const baseURL = real
  ? (process.env.KEYLO_E2E_BASE_URL ?? 'http://localhost:5173')
  : 'http://localhost:5173'

if (real) {
  const url = new URL(baseURL)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  ) {
    throw new Error('真实浏览器测试只允许无凭据的本机同源地址')
  }
  // Playwright 1.66 的失败页面快照可能包含验证码输入。
  process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1'
}

export default defineConfig({
  testDir: './keylo-e2e',
  testMatch: '*.e2e.ts',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: 'list',
  preserveOutput: real ? 'never' : 'failures-only',
  use: {
    ...devices['Desktop Chrome'],
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
    baseURL,
    serviceWorkers: 'block',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [
    { name: real ? 'real' : 'contract', testIgnore: real ? 'contract.e2e.ts' : 'real.e2e.ts' },
  ],
  ...(real
    ? {}
    : {
        webServer: {
          command: 'vp dev --port 5173 --strictPort',
          url: baseURL,
          reuseExistingServer: true,
          timeout: 60_000,
        },
      }),
})
