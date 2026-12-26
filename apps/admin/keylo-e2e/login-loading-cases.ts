import { expect, test as base, type Page } from '@playwright/test'

import { ContractServer, failure } from './contract-server'

const test = base.extend<{ api: ContractServer }>({
  api: async ({ page, baseURL }, use) => {
    const api = new ContractServer()
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

/** 挂起指定读取，释放后交给原模拟服务处理。 */
async function holdGet(page: Page, path: string) {
  let release: () => void = () => undefined
  let markRequested: () => void = () => undefined
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const requested = new Promise<void>((resolve) => {
    markRequested = resolve
  })
  await page.route(`**/api/v1${path}`, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback()
      return
    }
    markRequested()
    await held
    await route.fallback()
  })
  return { release, requested }
}

for (const entry of ['/sign-in', '/'] as const) {
  test(`${entry} 在入口和会话读取期间保留可输入表单`, async ({ page, api }) => {
    const bootstrap = await holdGet(page, '/bootstrap')
    const session = await holdGet(page, '/session')
    try {
      await page.goto(entry)
      await bootstrap.requested
      await expect(page).toHaveURL(/\/sign-in$/)
      const username = page.getByLabel('用户名', { exact: true })
      const password = page.getByLabel('密码', { exact: true })
      const login = page.getByRole('button', { name: '登录', exact: true })
      await expect(username).toBeEditable()
      await expect(login).toBeDisabled()
      await username.fill('draft-user')
      await password.fill('DraftPassword1!')
      await password.focus()
      const original = await password.elementHandle()
      await password.press('Enter')
      await page.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit())
      expect(api.calls).not.toContain('POST /api/v1/session')
      bootstrap.release()
      await session.requested
      await expect(login).toBeDisabled()
      await expect(password).toBeFocused()
      await expect(page.getByRole('heading', { name: '管理概览' })).toHaveCount(0)
      session.release()
      await expect(login).toBeEnabled()
      await expect(username).toHaveValue('draft-user')
      await expect(password).toHaveValue('DraftPassword1!')
      await expect(password).toBeFocused()
      expect(await password.evaluate((element, previous) => element === previous, original)).toBe(
        true,
      )
      expect(api.calls.filter((call) => call === 'GET /api/v1/bootstrap')).toHaveLength(1)
      expect(api.calls.filter((call) => call === 'GET /api/v1/session')).toHaveLength(1)
    } finally {
      bootstrap.release()
      session.release()
    }
  })
}

test('已有会话时先验证再进入安全返回页', async ({ page, api }) => {
  api.signedIn = true
  const session = await holdGet(page, '/session')
  try {
    await page.goto('/sign-in?return=%2Fsetup%2Faccount')
    await session.requested
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeDisabled()
    await expect(page.getByRole('heading', { name: '个人账户' })).toHaveCount(0)
    session.release()
    await expect(page).toHaveURL(/\/setup\/account$/)
    await expect(page.getByRole('heading', { name: '个人账户' })).toBeVisible()
    expect(api.calls).not.toContain('POST /api/v1/session')
  } finally {
    session.release()
  }
})

test('入口确认需要安装后转到初始化', async ({ page, api }) => {
  api.installation = 'setup_required'
  const bootstrap = await holdGet(page, '/bootstrap')
  try {
    await page.goto('/sign-in')
    await bootstrap.requested
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeDisabled()
    bootstrap.release()
    await expect(page).toHaveURL(/\/setup$/)
    await expect(page.getByLabel('初始化凭据')).toBeVisible()
    expect(api.calls).not.toContain('POST /api/v1/session')
  } finally {
    bootstrap.release()
  }
})

for (const endpoint of ['/bootstrap', '/session'] as const) {
  test(`${endpoint} 失败后需手动重试并保留登录草稿`, async ({ page, api }) => {
    api.override('GET', endpoint, () => failure(503, 'unavailable'))
    await page.goto('/sign-in')
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeDisabled()
    await page.getByLabel('用户名', { exact: true }).fill('draft-user')
    const calls = api.calls.length
    api.override('GET', endpoint, () =>
      endpoint === '/bootstrap'
        ? { status: 200, json: api.bootstrap() }
        : failure(401, 'unauthenticated'),
    )
    await page.getByRole('button', { name: '重试', exact: true }).click()
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeEnabled()
    await expect(page.getByLabel('用户名', { exact: true })).toHaveValue('draft-user')
    expect(api.calls.length).toBeGreaterThan(calls)
    expect(api.calls).not.toContain('POST /api/v1/session')
  })
}

test('入口限流后保持登录禁用并显示等待提示', async ({ page, api }) => {
  api.override('GET', '/bootstrap', () => failure(429, 'rate_limited'))
  await page.goto('/sign-in')
  await expect(page.getByRole('alert')).toContainText('请求过于频繁')
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeDisabled()
  expect(api.calls).not.toContain('POST /api/v1/session')
})

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 375, height: 740 },
]) {
  test(`受保护页等待文字在表单区域居中 ${viewport.width}`, async ({ page, api }) => {
    await page.setViewportSize(viewport)
    api.signedIn = true
    const session = await holdGet(page, '/session')
    try {
      await page.goto('/setup/account')
      await session.requested
      const status = page.getByRole('status').filter({ hasText: '正在加载' })
      await expect(status).toBeVisible()
      const offsets = await status.evaluate((element) => {
        const panel = element.closest('.auth-form-panel')!.getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(element)
        const text = range.getBoundingClientRect()
        return {
          x: Math.abs(text.left + text.width / 2 - panel.left - panel.width / 2),
          y: Math.abs(text.top + text.height / 2 - panel.top - panel.height / 2),
        }
      })
      expect(offsets.x).toBeLessThanOrEqual(3)
      expect(offsets.y).toBeLessThanOrEqual(3)
      session.release()
      await expect(page.getByRole('heading', { name: '个人账户' })).toBeVisible()
    } finally {
      session.release()
    }
  })
}
