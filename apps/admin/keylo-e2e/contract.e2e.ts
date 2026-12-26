import './org-contract-cases'
import './org-contract-extra-cases'
import './shell-contract-cases'
import './login-loading-cases'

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

async function login(page: Page) {
  await page.goto('/sign-in')
  await page.getByLabel('用户名', { exact: true }).fill('test-user')
  await page.getByLabel('密码', { exact: true }).fill('TestPassword1!')
  await page.getByRole('button', { name: '登录', exact: true }).click()
}

async function fillSetup(page: Page) {
  await page.goto('/setup')
  await page.getByLabel('初始化凭据').fill('synthetic-credential')
  await page.getByLabel('组织名称').fill('First organization')
  await page.getByRole('button', { name: '下一步' }).click()
  await page.getByLabel('管理员用户名').fill('test-user')
  await page.getByLabel('管理员密码').fill('TestPassword1!')
  expect(await page.getByLabel('管理员用户名').inputValue()).toBe('test-user')
  expect(await page.getByLabel('管理员密码').inputValue()).toBe('TestPassword1!')
}

for (const system of ['light', 'dark'] as const) {
  test(`登录页直接切换主题并恢复跟随系统（系统 ${system}）`, async ({ page, api }) => {
    await page.emulateMedia({ colorScheme: system })
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('theme-test-initialized')) {
        localStorage.setItem('likanug-console-theme-color-light', '#336699')
        localStorage.setItem('likanug-console-theme-color-dark', '#99bbdd')
        sessionStorage.setItem('theme-test-initialized', 'true')
      }
    })
    await page.goto('/sign-in')

    const root = page.locator('html')
    const input = page.getByLabel('用户名', { exact: true })
    const opposite = system === 'light' ? 'dark' : 'light'
    const oppositeLabel = system === 'light' ? '切换到深色模式' : '切换到浅色模式'
    const returnLabel = system === 'light' ? '切换到浅色模式' : '切换到深色模式'
    await expect(root).toHaveClass(new RegExp(`\\b${system}\\b`))
    await expect(input).toHaveCSS('color-scheme', system)
    const toggle = page.getByRole('button', { name: oppositeLabel })
    await expect(toggle).toBeVisible()
    await toggle.press('Enter')
    await expect(root).toHaveClass(new RegExp(`\\b${opposite}\\b`))
    await expect(input).toHaveCSS('color-scheme', opposite)
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect
      .poll(() => root.evaluate((el) => el.style.getPropertyValue('--primary')))
      .toBe(opposite === 'light' ? '#336699' : '#99bbdd')
    await page.reload()
    await expect(root).toHaveClass(new RegExp(`\\b${opposite}\\b`))
    await page.getByRole('button', { name: returnLabel }).click()
    await expect(root).toHaveClass(new RegExp(`\\b${system}\\b`))
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('vite-ui-theme')))
      .toBe('system')
    await page.emulateMedia({ colorScheme: opposite })
    await expect(root).toHaveClass(new RegExp(`\\b${opposite}\\b`))
    await expect
      .poll(() =>
        page.evaluate(() => [
          localStorage.getItem('likanug-console-theme-color-light'),
          localStorage.getItem('likanug-console-theme-color-dark'),
        ]),
      )
      .toEqual(['#336699', '#99bbdd'])
    expect(api.unexpected).toEqual([])
  })
}

test('登录页主题按钮提供英文目标动作名称', async ({ page, api }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/sign-in')
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible()
  await expect(page.getByRole('menu')).toHaveCount(0)
  expect(api.unexpected).toEqual([])
})

test('installation timeout checks bootstrap without replaying the write', async ({ page, api }) => {
  api.installation = 'setup_required'
  api.override('POST', '/installation', () => {
    api.installation = 'ready'
    return undefined
  })
  await page.clock.install()
  await fillSetup(page)
  const sent = page.waitForRequest(
    (request) =>
      request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/installation',
  )
  await page.getByRole('button', { name: '完成初始化' }).click()
  await sent
  await expect
    .poll(() => api.calls.filter((call) => call === 'POST /api/v1/installation'))
    .toHaveLength(1)
  const submitted = api.calls.length
  await expect(page.getByRole('button', { name: '正在处理…' })).toBeDisabled()
  expect(api.calls.slice(submitted)).not.toContain('GET /api/v1/bootstrap')
  await page.clock.fastForward(61_000)
  await expect(page.getByRole('button', { name: '登录' })).toBeVisible()
  expect(api.calls.filter((call) => call === 'POST /api/v1/installation')).toHaveLength(1)
  expect(api.calls.slice(submitted)).toContain('GET /api/v1/bootstrap')
  expect(
    api.calls.filter((call) => call === 'GET /api/v1/bootstrap').length,
  ).toBeGreaterThanOrEqual(2)
})

test('unknown installation requires an explicit check and preserves non-secret input', async ({
  page,
  api,
}) => {
  api.installation = 'setup_required'
  api.override('POST', '/installation', () => {
    api.override('GET', '/bootstrap', () => failure(503, 'unavailable'))
    return failure(503, 'unavailable')
  })
  await fillSetup(page)
  await page.getByRole('button', { name: '完成初始化' }).click()
  await expect(page.getByRole('button', { name: '重新检查' })).toBeVisible()
  api.override('GET', '/bootstrap', () => ({
    status: 200,
    json: {
      installation: 'setup_required',
      mode: 'standalone-admin',
      site_name: 'Keylo',
      modules: ['organization-management'],
      login_methods: ['password'],
      api_version: '1',
      csrf_token: 'bootstrap-csrf',
    },
  }))
  await page.getByRole('button', { name: '重新检查' }).click()
  await expect(page.getByLabel('组织名称')).toHaveValue('First organization')
  await expect(page.getByLabel('初始化凭据')).toHaveValue('')
  expect(api.calls.filter((call) => call === 'POST /api/v1/installation')).toHaveLength(1)
})

test('field errors and denied installation keep secrets out of messages', async ({ page, api }) => {
  api.installation = 'setup_required'
  api.override('POST', '/installation', () =>
    failure(400, 'validation_failed', {
      issues: [
        {
          path: ['administrator', 'username'],
          code: 'invalid',
          message: 'INTERNAL_DATABASE_DETAIL',
        },
      ],
    }),
  )
  await fillSetup(page)
  await page.getByRole('button', { name: '完成初始化' }).click()
  await expect(page.getByLabel('管理员用户名')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('alert')).not.toContainText('INTERNAL_DATABASE_DETAIL')
  await expect(page.getByRole('button', { name: '复制请求标识' })).toBeVisible()
})

test('invalid credentials and rate limits do not automatically retry login', async ({
  page,
  api,
}) => {
  let attempts = 0
  api.override('POST', '/session', () =>
    ++attempts === 1 ? failure(401, 'invalid_credentials') : failure(429, 'rate_limited'),
  )
  await login(page)
  await expect(page.getByRole('alert')).toContainText('账号、密码或验证码无效')
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page.getByRole('alert')).toContainText('请求过于频繁')
  await expect(page.getByRole('button', { name: '登录' })).toBeDisabled()
  expect(attempts).toBe(2)
})

test('expired verification returns to sign in without granting a session', async ({
  page,
  api,
}) => {
  api.override('POST', '/session', () => ({
    status: 202,
    json: { verification_id: 'test-verification', method: 'totp' },
  }))
  api.override('POST', '/session/verification', () => failure(401, 'unauthenticated'))
  await login(page)
  await page.getByLabel('验证码').fill('012345')
  await page.getByRole('button', { name: '验证并登录' }).click()
  await expect(page.getByLabel('用户名', { exact: true })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('验证或会话已过期')
  expect(api.signedIn).toBe(false)
})

test('failed organization selection retains the previous organization and permissions', async ({
  page,
  api,
}) => {
  await login(page)
  await expect(page.getByRole('heading', { name: '管理概览' })).toBeVisible()
  api.override('PUT', '/session/organization', () => failure(403, 'permission_denied'))
  await page.getByLabel('当前组织').selectOption('org-second')
  await page.getByRole('button', { name: '切换组织' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByLabel('当前组织')).toHaveValue('org-first')
  await expect(page.getByText('修改成员角色', { exact: true })).toBeVisible()
  expect(api.selected).toBe('org-first')
})

test('expired session clears the account view and returns to sign in', async ({ page, api }) => {
  await login(page)
  await expect(page.getByRole('heading', { name: '管理概览' })).toBeVisible()
  api.signedIn = false
  await page.getByRole('button', { name: '刷新会话' }).click()
  await expect(page.getByRole('button', { name: '登录' })).toBeVisible()
  await expect(page.getByText('修改成员角色', { exact: true })).toHaveCount(0)
})

test('keyboard, language and narrow screen keep setup usable', async ({ page, api }) => {
  api.installation = 'setup_required'
  await page.setViewportSize({ width: 375, height: 740 })
  await page.goto('/setup')
  const credential = page.getByLabel('初始化凭据')
  await credential.focus()
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('组织名称')).toBeFocused()
  await expect(credential).toHaveAttribute('type', 'password')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await expect(page.getByLabel('Installation credential')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Next' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
})

test('sign in accepts only a safe local return path', async ({ page, api }) => {
  await page.route('https://example.invalid/**', (route) => route.abort())
  await page.goto('/sign-in?return=https%3A%2F%2Fexample.invalid%2F')
  await page.getByLabel('用户名', { exact: true }).fill('test-user')
  await page.getByLabel('密码', { exact: true }).fill('TestPassword1!')
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page).toHaveURL(/\/setup\/admin$/)
  expect(api.calls).toContain('POST /api/v1/session')
})

test('invalid setup input is corrected before any write', async ({ page, api }) => {
  api.installation = 'setup_required'
  await page.goto('/setup')
  await page.getByRole('button', { name: '下一步' }).click()
  await expect(page.getByLabel('初始化凭据')).toBeFocused()
  await expect(page.getByLabel('组织名称')).toHaveAttribute('aria-invalid', 'true')
  expect(api.calls).not.toContain('POST /api/v1/installation')
})

test('unavailable bootstrap requires an explicit retry', async ({ page, api }) => {
  let attempts = 0
  api.override('GET', '/bootstrap', () =>
    ++attempts === 1 ? failure(503, 'unavailable') : { status: 200, json: api.bootstrap() },
  )
  await page.goto('/sign-in')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('alert')).not.toContainText('INTERNAL_DATABASE_DETAIL')
  expect(attempts).toBe(1)
  await page.getByRole('button', { name: '重试' }).click()
  await expect(page.getByRole('button', { name: '登录' })).toBeVisible()
  expect(attempts).toBe(2)
})

test('denied installation clears secrets and checks bootstrap before a manual retry', async ({
  page,
  api,
}) => {
  api.installation = 'setup_required'
  let attempts = 0
  api.override('POST', '/installation', () => {
    if (++attempts === 1) {
      return failure(403, 'permission_denied')
    }
    api.installation = 'ready'
    return { status: 201, json: { organization_id: 'org-first', administrator_id: 'user-one' } }
  })
  await fillSetup(page)
  await page.getByRole('button', { name: '完成初始化' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByLabel('初始化凭据')).toHaveValue('')
  await expect(page.getByLabel('组织名称')).toHaveValue('First organization')
  expect(attempts).toBe(1)
  const submitted = api.calls.indexOf('POST /api/v1/installation')
  expect(api.calls.slice(submitted + 1)).toContain('GET /api/v1/bootstrap')
  await page.getByLabel('初始化凭据').fill('new-synthetic-credential')
  await page.getByRole('button', { name: '下一步' }).click()
  await expect(page.getByLabel('管理员密码')).toHaveValue('')
  await page.getByLabel('管理员密码').fill('TestPassword1!')
  await page.getByRole('button', { name: '完成初始化' }).click()
  await expect(page.getByRole('button', { name: '登录' })).toBeVisible()
  expect(attempts).toBe(2)
})

for (const outcome of ['revoked', 'valid'] as const) {
  for (const failureKind of ['unavailable', 'timeout'] as const) {
    test(`unknown logout ${failureKind} checks session when it is ${outcome}`, async ({
      page,
      api,
    }) => {
      if (failureKind === 'timeout') {
        await page.clock.install()
      }
      api.override('DELETE', '/session', () => {
        api.signedIn = outcome === 'valid'
        return failureKind === 'timeout' ? undefined : failure(503, 'unavailable')
      })
      await login(page)
      await expect(page.getByText('修改成员角色', { exact: true })).toBeVisible()
      await page.getByRole('button', { name: '退出登录' }).click()
      await expect
        .poll(() => api.calls.filter((call) => call === 'DELETE /api/v1/session'))
        .toHaveLength(1)
      const deleted = api.calls.indexOf('DELETE /api/v1/session')
      if (failureKind === 'timeout') {
        expect(api.calls.slice(deleted + 1)).not.toContain('GET /api/v1/session')
        await page.clock.fastForward(46_000)
      }
      await expect.poll(() => api.calls.slice(deleted + 1)).toContain('GET /api/v1/session')
      if (outcome === 'revoked') {
        await expect(page.getByRole('button', { name: '登录' })).toBeVisible()
        await expect(page.getByText('修改成员角色', { exact: true })).toHaveCount(0)
        await page.goto('/setup/admin')
        await expect(page.getByRole('button', { name: '登录' })).toBeVisible()
      } else {
        await expect(page.getByRole('alert')).toBeVisible()
        await expect(page.getByText('修改成员角色', { exact: true })).toBeVisible()
        await expect(page.getByRole('button', { name: '退出登录' })).toBeEnabled()
      }
      expect(api.calls.filter((call) => call === 'DELETE /api/v1/session')).toHaveLength(1)
    })
  }
}

test('multiple organizations require an explicit selection before showing permissions', async ({
  page,
  api,
}) => {
  api.selected = undefined
  api.override('POST', '/session', () => ({
    status: 202,
    json: { verification_id: 'test-verification', method: 'totp' },
  }))
  api.override('POST', '/session/verification', () => {
    api.signedIn = true
    return { status: 200, json: api.session() }
  })
  await login(page)
  await page.getByLabel('验证码').fill('012345')
  await page.getByRole('button', { name: '验证并登录' }).click()
  await expect(page.getByRole('heading', { name: '管理概览' })).toBeVisible()
  await expect(page.getByLabel('当前组织')).toHaveValue('')
  await expect(page.getByText('修改成员角色', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '切换组织' })).toBeDisabled()
  expect(api.calls).not.toContain('PUT /api/v1/session/organization')
  await page.getByLabel('当前组织').selectOption('org-first')
  await page.getByRole('button', { name: '切换组织' }).click()
  await expect(page.getByText('修改成员角色', { exact: true })).toBeVisible()
  await page.getByLabel('当前组织').selectOption('org-second')
  await page.getByRole('button', { name: '切换组织' }).click()
  await expect(page.getByText('修改成员角色', { exact: true })).toHaveCount(0)
  await expect(page.getByText('当前组织没有可显示的权限。')).toBeVisible()
})

test('unknown logout remains restricted across account navigation until session refresh', async ({
  page,
  api,
}) => {
  await login(page)
  await expect(page.getByRole('heading', { name: '管理概览' })).toBeVisible()
  api.override('DELETE', '/session', () => failure(503, 'unavailable'))
  api.override('GET', '/session', () => failure(503, 'unavailable'))
  await page.getByRole('button', { name: '退出登录' }).click()
  await expect(page.getByRole('alert')).toContainText('无法确认退出结果')
  await expect(page.getByRole('button', { name: '刷新会话' })).toBeEnabled()
  await expect(page.getByRole('button', { name: '退出登录' })).toBeDisabled()
  await expect(page.getByLabel('当前组织')).toBeDisabled()
  await page.getByRole('link', { name: '个人账户' }).click()
  await expect(page.getByRole('heading', { name: '个人账户' })).toBeVisible()
  await expect(page.getByRole('button', { name: '退出登录' })).toBeDisabled()
  await expect(page.getByLabel('当前组织')).toBeDisabled()
  await expect(page.getByRole('button', { name: '切换组织' })).toBeDisabled()
  await expect(page.getByRole('button', { name: '刷新会话' })).toBeEnabled()
  const deleted = api.calls.indexOf('DELETE /api/v1/session')
  expect(api.calls.slice(deleted + 1)).toContain('GET /api/v1/session')
  expect(api.calls.filter((call) => call === 'DELETE /api/v1/session')).toHaveLength(1)
  expect(api.calls).not.toContain('PUT /api/v1/session/organization')

  api.override('GET', '/session', () => ({ status: 200, json: api.session() }))
  await page.getByRole('button', { name: '刷新会话' }).click()
  await expect(page.getByRole('status')).toContainText('会话已刷新')
  await expect(page.getByLabel('当前组织')).toBeEnabled()
  await expect(page.getByRole('button', { name: '退出登录' })).toBeEnabled()
  await page.getByLabel('当前组织').selectOption('org-second')
  await expect(page.getByRole('button', { name: '切换组织' })).toBeEnabled()
  expect(api.calls.filter((call) => call === 'DELETE /api/v1/session')).toHaveLength(1)
  expect(api.calls).not.toContain('PUT /api/v1/session/organization')
})
