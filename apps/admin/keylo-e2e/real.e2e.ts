import './real-org-cases'
import './real-business-cases'
import './real-business-approvals'

import { test, type Browser, type Page } from '@playwright/test'

import { registerRealBusinessFilesJobs } from './real-business-files-jobs'

registerRealBusinessFilesJobs()

const memberOrganization = 'Keylo E2E Member Organization'
const writePermission = '修改成员角色'

test.describe.configure({ timeout: 240_000 })

function required(name: string) {
  const value = process.env[name]
  if (!value) {
    throw new Error(`缺少 ${name}`)
  }
  return value
}

class StepFailure extends Error {}

// 只报告固定步骤名，避免浏览器操作错误包含输入值。
async function step(name: string, action: () => Promise<void>) {
  try {
    await action()
  } catch {
    throw new StepFailure(`真实浏览器流程失败：${name}`)
  }
}

async function visible(page: Page, role: 'heading' | 'button', name: string) {
  await page.getByRole(role, { name, exact: true }).waitFor({ state: 'visible' })
}

async function checkInput(page: Page, label: string, variable: string) {
  const value = await page.getByLabel(label, { exact: true }).inputValue()
  if (value !== required(variable)) {
    throw new Error('输入内容与预期不一致，已停止提交')
  }
}

async function requestResult(
  page: Page,
  method: string,
  path: string,
  status: number,
  action: () => Promise<void>,
) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (reply) =>
        reply.request().method() === method && new URL(reply.url()).pathname === `/api/v1${path}`,
    ),
    action(),
  ])
  if (response.status() !== status) {
    throw new Error('服务返回了非预期状态')
  }
}

async function signIn(page: Page, status: number) {
  await page.getByLabel('用户名', { exact: true }).fill(required('KEYLO_E2E_USERNAME'))
  await page.getByLabel('密码', { exact: true }).fill(required('KEYLO_E2E_PASSWORD'))
  await checkInput(page, '用户名', 'KEYLO_E2E_USERNAME')
  await requestResult(page, 'POST', '/session', status, async () => {
    await page.getByRole('button', { name: '登录', exact: true }).click()
  })
}

async function selectOrganization(page: Page, name: string) {
  await page.getByLabel('当前组织', { exact: true }).selectOption({ label: name })
  await requestResult(page, 'PUT', '/session/organization', 200, async () => {
    await page.getByRole('button', { name: '切换组织', exact: true }).click()
  })
}

async function signOut(page: Page) {
  await requestResult(page, 'DELETE', '/session', 204, async () => {
    await page.getByRole('button', { name: '退出登录', exact: true }).click()
  })
  await visible(page, 'button', '登录')
}

async function checkMemberOrganization(page: Page) {
  await page
    .getByLabel('当前组织', { exact: true })
    .locator('option:checked')
    .filter({ hasText: memberOrganization })
    .waitFor({ state: 'attached' })
  await page.getByText('当前组织没有可显示的权限。', { exact: true }).waitFor({ state: 'visible' })
  if (await page.getByText(writePermission, { exact: true }).isVisible()) {
    throw new Error('普通成员不应具有管理员权限')
  }
}

async function checkNarrowNavigation(page: Page) {
  await page.setViewportSize({ width: 375, height: 740 })
  await visible(page, 'heading', '个人账户')
  const username = required('KEYLO_E2E_USERNAME')
  if (username.length < 40) {
    throw new Error('窄屏测试需要长合成用户名')
  }
  await checkUsernameLocations(page, username)
  const fits = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    )
  if (!(await fits())) {
    throw new Error('个人账户页面存在横向溢出')
  }
  await page.getByRole('button', { name: '展开导航', exact: true }).click()
  await page.getByRole('link', { name: '管理概览', exact: true }).click()
  await visible(page, 'heading', '管理概览')
  await checkUsernameLocations(page, username)
  if (!(await fits())) {
    throw new Error('管理概览页面存在横向溢出')
  }
}

async function checkUsernameLocations(page: Page, username: string) {
  await page.locator('main').getByText(username, { exact: true }).waitFor({ state: 'visible' })
  await page.locator('header').getByText(username, { exact: true }).waitFor({ state: 'visible' })
}

// 独立上下文不保存登录状态。只允许访问测试站点和统一接口。
async function withRealPage(
  browser: Browser,
  baseURL: string | undefined,
  action: (page: Page) => Promise<void>,
) {
  if (!baseURL) {
    throw new Error('缺少本机测试站点')
  }
  const origin = new URL(baseURL).origin
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block', locale: 'zh-CN' })
  context.setDefaultTimeout(60_000)
  context.setDefaultNavigationTimeout(60_000)
  const rejected: boolean[] = []
  try {
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (
        url.origin !== origin ||
        (url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/v1/'))
      ) {
        rejected.push(true)
        await route.abort()
        return
      }
      await route.continue()
    })
    const page = await context.newPage()
    await action(page)
    if (rejected.length > 0) {
      throw new Error('检测到非预期请求')
    }
  } catch (error) {
    if (error instanceof StepFailure) {
      throw error
    }
    throw new Error('真实浏览器测试未通过，请查看步骤名称和本机服务状态')
  } finally {
    await context.close()
  }
}

test('real installation and session', async ({ browser, baseURL }) => {
  await withRealPage(browser, baseURL, async (page) => {
    await step('打开首次安装页面', async () => {
      await page.goto('/setup')
      await page
        .getByLabel('初始化凭据', { exact: true })
        .fill(required('KEYLO_E2E_INSTALLATION_CREDENTIAL'))
      await page.getByLabel('组织名称', { exact: true }).fill(required('KEYLO_E2E_ORGANIZATION'))
      await checkInput(page, '组织名称', 'KEYLO_E2E_ORGANIZATION')
      await page.getByRole('button', { name: '下一步', exact: true }).click()
    })
    await step('完成初始化', async () => {
      await page.getByLabel('管理员用户名', { exact: true }).fill(required('KEYLO_E2E_USERNAME'))
      await page.getByLabel('管理员密码', { exact: true }).fill(required('KEYLO_E2E_PASSWORD'))
      await checkInput(page, '管理员用户名', 'KEYLO_E2E_USERNAME')
      await requestResult(page, 'POST', '/installation', 201, async () => {
        await page.getByRole('button', { name: '完成初始化', exact: true }).click()
      })
      await visible(page, 'button', '登录')
    })
    await step('登录并查看管理概览', async () => {
      await signIn(page, 200)
      await visible(page, 'heading', '管理概览')
      await visible(page, 'heading', '当前权限')
      await page.getByText(writePermission, { exact: true }).waitFor({ state: 'visible' })
    })
    await step('刷新会话并查看个人账户', async () => {
      await requestResult(page, 'GET', '/session', 200, async () => {
        await page.getByRole('button', { name: '刷新会话', exact: true }).click()
      })
      await page.getByRole('link', { name: '个人账户', exact: true }).click()
      await visible(page, 'heading', '个人账户')
      await page.reload()
      await visible(page, 'heading', '个人账户')
    })
    await step('在窄屏检查账户导航和长用户名', async () => {
      await checkNarrowNavigation(page)
    })
    await step('退出登录', async () => {
      await signOut(page)
      await page.goto('/setup/admin')
      await visible(page, 'button', '登录')
    })
  })
})

test('real multi-organization verification', async ({ browser, baseURL }) => {
  await withRealPage(browser, baseURL, async (page) => {
    await step('未登录访问个人账户并核对返回地址', async () => {
      await page.goto('/setup/account')
      await page.waitForURL((url) => url.pathname === '/sign-in')
      const url = new URL(page.url())
      if (
        Array.from(url.searchParams.keys()).length !== 1 ||
        url.searchParams.getAll('return').length !== 1 ||
        url.searchParams.get('return') !== '/setup/account'
      ) {
        throw new Error('登录返回地址不符合预期')
      }
    })
    await step('密码登录后进入验证码验证', async () => {
      await signIn(page, 202)
      await page.getByLabel('验证码', { exact: true }).fill(required('KEYLO_E2E_CODE'))
      await requestResult(page, 'POST', '/session/verification', 200, async () => {
        await page.getByRole('button', { name: '验证并登录', exact: true }).click()
      })
      await page.waitForURL((url) => url.pathname === '/setup/account')
      await visible(page, 'heading', '个人账户')
      await page.getByRole('link', { name: '管理概览', exact: true }).click()
      await page.waitForURL((url) => url.pathname === '/setup/admin')
      await visible(page, 'heading', '管理概览')
      const organization = page.getByLabel('当前组织', { exact: true })
      if (
        (await organization.inputValue()) !== '' ||
        (await page.getByText(writePermission, { exact: true }).isVisible()) ||
        !(await page.getByRole('button', { name: '切换组织', exact: true }).isDisabled())
      ) {
        throw new Error('选择组织前不得显示组织权限')
      }
    })
    await step('选择管理员组织并核对权限', async () => {
      await selectOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
      await visible(page, 'heading', '管理概览')
      await page.getByText(writePermission, { exact: true }).waitFor({ state: 'visible' })
    })
    await step('切换到普通成员组织并核对权限', async () => {
      await selectOrganization(page, memberOrganization)
      await checkMemberOrganization(page)
      await requestResult(page, 'GET', '/session', 200, async () => {
        await page.getByRole('button', { name: '刷新会话', exact: true }).click()
      })
      await page
        .getByRole('status')
        .filter({ hasText: '会话已刷新。' })
        .waitFor({ state: 'visible' })
      await checkMemberOrganization(page)
      await page.reload()
      await visible(page, 'heading', '管理概览')
      await checkMemberOrganization(page)
    })
    await step('退出后重新访问管理入口', async () => {
      await signOut(page)
      await page.goto('/setup/account')
      await visible(page, 'button', '登录')
    })
  })
})
