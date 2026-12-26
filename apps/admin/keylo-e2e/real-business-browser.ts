import { randomUUID } from 'node:crypto'

import { type Browser, type Page, type Response } from '@playwright/test'

import { readJson } from './organization-response'
import {
  enterCode,
  newPage,
  requireStatus,
  required,
  responseFor,
  sameWrite,
  step,
} from './real-org-browser'

export type Actor = 'platform' | 'admin' | 'member' | 'mfa'
const accounts = {
  platform: ['KEYLO_E2E_PLATFORM_USERNAME', 'KEYLO_E2E_PLATFORM_PASSWORD'],
  admin: ['KEYLO_E2E_USERNAME', 'KEYLO_E2E_PASSWORD'],
  member: ['KEYLO_E2E_MEMBER_USERNAME', 'KEYLO_E2E_MEMBER_PASSWORD'],
  mfa: ['KEYLO_E2E_MFA_USERNAME', 'KEYLO_E2E_MFA_PASSWORD'],
} as const

export function uniqueCode() {
  return `e_${randomUUID().replaceAll('-', '')}`
}

// 步骤名固定，浏览器异常中的输入值不会进入测试输出。
export async function businessStep<T>(
  page: Page,
  name: string,
  action: () => Promise<T>,
): Promise<T> {
  let result: T | undefined
  await step(
    name,
    async () => {
      result = await action()
    },
    page,
  )
  return result as T
}

export async function businessLogin(page: Page, actor: Actor) {
  await step(
    '登录合成账号',
    async () => {
      await page.goto('/sign-in')
      await page.getByLabel('用户名', { exact: true }).fill(required(accounts[actor][0]))
      await page.getByLabel('密码', { exact: true }).fill(required(accounts[actor][1]))
      const response = await responseFor(page, 'POST', '/session', () =>
        page.getByRole('button', { name: '登录', exact: true }).click(),
      )
      if (response.status() === 202) {
        const verified = await responseFor(page, 'POST', '/session/verification', () =>
          enterCode(page, true),
        )
        requireStatus(verified, 200)
      } else {
        requireStatus(response, 200)
        if (actor === 'mfa') {
          throw new Error('多因素账号未要求验证')
        }
      }
      await page.getByRole('heading', { name: '管理概览', exact: true }).waitFor()
    },
    page,
  )
}

export async function withBusinessPage(
  browser: Browser,
  baseURL: string | undefined,
  action: (page: Page) => Promise<void>,
) {
  if (!baseURL) {
    throw new Error('缺少本机测试站点')
  }
  const { context, page } = await newPage(browser, baseURL)
  try {
    await step('执行业务页面流程', () => action(page), page)
  } finally {
    await context.close()
  }
}

export async function openBusiness(
  page: Page,
  scope: 'platform' | 'organization',
  resource: string,
  heading: string,
) {
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const path = new URL(reply.url()).pathname
      return (
        reply.request().method() === 'GET' &&
        (scope === 'platform'
          ? path === `/api/v1/platform/${resource}`
          : new RegExp(`^/api/v1/organizations/[^/]+/${resource}$`).test(path))
      )
    }),
    page.goto(`/${scope}/${resource === 'audit-events' ? 'audit' : resource}`),
  ])
  requireStatus(response, 200)
  await page.getByRole('heading', { name: heading, exact: true }).waitFor()
  return new URL(response.url()).pathname.replace('/api/v1', '')
}

/** 同一次写入如需复验，核对重发的正文、版本和操作 ID。 */
export async function businessWrite(
  page: Page,
  method: string,
  path: string,
  status: number,
  click: () => Promise<void>,
  requireVerification = false,
) {
  const first = await responseFor(page, method, path, click)
  let result = first
  if (requireVerification && first.status() !== 428) {
    throw new Error('敏感操作未要求复验')
  }
  if (first.status() === 428) {
    result = await responseFor(page, method, path, () => enterCode(page, false))
    if (!sameWrite(first.request(), result.request())) {
      throw new Error('复验请求不一致')
    }
  }
  requireStatus(result, status)
  return result
}

export function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

export async function dictionaryDraft(page: Page, code: string) {
  await button(page, '创建').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('编码', { exact: true }).fill(code)
  await dialog.getByLabel('名称', { exact: true }).fill('合成测试字典')
  await dialog.getByLabel('公开', { exact: true }).first().check()
  await dialog.getByRole('button', { name: '添加', exact: true }).click()
  await dialog.getByLabel('值', { exact: true }).fill('sample')
  await dialog.getByLabel('显示名称', { exact: true }).fill('合成选项')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
}

export async function createDictionary(
  page: Page,
  path: string,
  code: string,
  requireVerification = false,
): Promise<Response> {
  await dictionaryDraft(page, code)
  return businessWrite(
    page,
    'POST',
    path,
    201,
    () => button(page, '确认变更').click(),
    requireVerification,
  )
}

export async function selectBusinessOrganization(page: Page, name: string) {
  await page.goto('/setup/account')
  const select = page.getByLabel('当前组织', { exact: true })
  await select.waitFor()
  if ((await select.locator('option:checked').textContent()) !== name) {
    await select.selectOption({ label: name })
    const response = await responseFor(page, 'PUT', '/session/organization', () =>
      button(page, '切换组织').click(),
    )
    requireStatus(response, 200)
  }
  await select.locator('option:checked').filter({ hasText: name }).waitFor({ state: 'attached' })
}

export async function verifyWorkbench(page: Page, scope: 'platform' | 'organization') {
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const path = new URL(reply.url()).pathname
      return (
        reply.request().method() === 'GET' &&
        (scope === 'platform'
          ? path === '/api/v1/workbench'
          : /^\/api\/v1\/organizations\/[^/]+\/workbench$/.test(path))
      )
    }),
    page.goto('/setup/admin'),
  ])
  requireStatus(response, 200)
  const data = await readJson<{
    scope: string
    announcement_limit: number
    show_activity: boolean
    announcements: unknown[]
    recent_activity: unknown[]
  }>(response)
  if (
    data.scope !== scope ||
    data.announcements.length > data.announcement_limit ||
    data.recent_activity.length > 5 ||
    (!data.show_activity && data.recent_activity.length)
  ) {
    throw new Error('工作台范围或显示数量不符合预期')
  }
  await page.getByRole('heading', { name: '工作台', exact: true }).waitFor()
  await page
    .getByText(scope === 'platform' ? '平台' : '当前组织: Keylo E2E Admin Organization', {
      exact: true,
    })
    .waitFor()
}

export async function dictionaryDetail(page: Page, code: string) {
  const row = page.getByRole('row').filter({ hasText: code })
  await row.getByRole('button', { name: '查看详情', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '编辑', exact: true }).waitFor()
}

export async function editDictionary(page: Page, name: string) {
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '编辑', exact: true }).click()
  await dialog.getByLabel('名称', { exact: true }).fill(name)
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
}
