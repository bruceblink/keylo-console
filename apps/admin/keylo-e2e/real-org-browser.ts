import { createHmac } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'

import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
  type Request,
  type Response,
} from '@playwright/test'

import { readJson } from './organization-response'
import { diagnostics, watchPage } from './real-org-diagnostics'
import { openConsolePage } from './real-org-navigation'

export function required(name: string) {
  const value = process.env[name]
  if (!value) {
    throw new Error('缺少真实组织测试配置')
  }
  return value
}

class SafeFailure extends Error {}
class StepFailure extends SafeFailure {}

export function requireStatus(response: Response, expected: number) {
  if (response.status() !== expected) {
    throw new SafeFailure(`HTTP ${response.status()}`)
  }
}

// 浏览器错误可能带输入值。只报告固定步骤和经过筛选的状态码。
export async function step(name: string, action: () => Promise<void>, page?: Page) {
  try {
    await action()
  } catch (error) {
    if (error instanceof StepFailure) {
      throw error
    }
    const detail = error instanceof SafeFailure ? `（${error.message}）` : ''
    const context = page ? ` [${await diagnostics(page)}]` : ''
    throw new StepFailure(`真实组织测试失败：${name}${detail}${context}`)
  }
}

function decodeBase32(value: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0
  let buffer = 0
  const bytes: number[] = []
  for (const char of value.toUpperCase().replace(/=+$/, '')) {
    const digit = alphabet.indexOf(char)
    if (digit < 0) {
      throw new Error('测试验证码种子格式无效')
    }
    buffer = (buffer << 5) | digit
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >> bits) & 255)
    }
  }
  if (!bytes.length) {
    throw new Error('测试验证码种子为空')
  }
  return Buffer.from(bytes)
}

let lastWindow: number | undefined

// 每次使用新的 30 秒窗口，避免登录和敏感操作重复使用验证码。
async function freshCode() {
  const current = () => Math.floor(Date.now() / 30_000)
  lastWindow ??= current()
  if (current() <= lastWindow) {
    await delay(Math.max(1, (lastWindow + 1) * 30_000 - Date.now()))
  }
  if (current() <= lastWindow) {
    throw new Error('测试时钟未进入新的验证码窗口')
  }
  lastWindow = current()
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(lastWindow))
  const digest = createHmac('sha1', decodeBase32(required('KEYLO_E2E_TOTP_SEED')))
    .update(counter)
    .digest()
  const offset = digest[digest.length - 1] & 15
  return ((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0')
}

export async function responseFor(
  page: Page,
  method: string,
  path: string,
  action: () => Promise<void>,
  status?: number,
) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (reply) =>
        reply.request().method() === method &&
        new URL(reply.url()).pathname === `/api/v1${path}` &&
        (status === undefined || reply.status() === status),
    ),
    action(),
  ])
  return response
}

export async function enterCode(page: Page, login: boolean) {
  const heading = login ? '验证登录' : '确认敏感操作'
  await step(
    '等待验证码页面',
    async () => {
      await page.getByRole('heading', { name: heading, exact: true }).waitFor()
    },
    page,
  )
  await step(
    '填写并提交验证码',
    async () => {
      await page.getByLabel('验证码', { exact: true }).fill(await freshCode())
      await page
        .getByRole('button', { name: login ? '验证并登录' : '完成验证', exact: true })
        .click()
    },
    page,
  )
}

async function loginRequest(page: Page, member: boolean, username?: string) {
  await step(
    '打开登录页面并等待表单',
    async () => {
      if (new URL(page.url()).pathname !== '/sign-in') {
        await page.goto('/sign-in')
      }
      await page.getByLabel('用户名', { exact: true }).waitFor()
    },
    page,
  )
  await step(
    '填写登录表单',
    async () => {
      await page
        .getByLabel('用户名', { exact: true })
        .fill(username ?? required(member ? 'KEYLO_E2E_MEMBER_USERNAME' : 'KEYLO_E2E_USERNAME'))
      await page
        .getByLabel('密码', { exact: true })
        .fill(required(member ? 'KEYLO_E2E_MEMBER_PASSWORD' : 'KEYLO_E2E_PASSWORD'))
    },
    page,
  )
  let result: Response | undefined
  await step(
    '提交密码登录请求',
    async () => {
      result = await responseFor(page, 'POST', '/session', () =>
        page.getByRole('button', { name: '登录', exact: true }).click(),
      )
      requireStatus(result, member ? 200 : 202)
    },
    page,
  )
}

async function selectCurrentOrganization(page: Page) {
  await step(
    '等待管理概览和组织选择',
    async () => {
      await openConsolePage(page, '/setup/admin')
      await page.getByRole('heading', { name: '管理概览', exact: true }).waitFor()
      await page.getByLabel('当前组织', { exact: true }).waitFor()
    },
    page,
  )
  await step(
    '选择并核对当前组织',
    async () => {
      const organization = page.getByLabel('当前组织', { exact: true })
      const selected = await organization.locator('option:checked').textContent()
      const name = required('KEYLO_E2E_ORGANIZATION')
      if (selected !== name) {
        await organization.selectOption({ label: name })
        const switched = await responseFor(page, 'PUT', '/session/organization', () =>
          page.getByRole('button', { name: '切换组织', exact: true }).click(),
        )
        requireStatus(switched, 200)
      }
    },
    page,
  )
}

export async function signIn(page: Page, member = false, username?: string) {
  await loginRequest(page, member, username)
  if (!member) {
    await step(
      '提交登录验证码',
      async () => {
        const verified = await responseFor(page, 'POST', '/session/verification', () =>
          enterCode(page, true),
        )
        requireStatus(verified, 200)
      },
      page,
    )
  }
  await selectCurrentOrganization(page)
}

export async function signOut(page: Page) {
  await openConsolePage(page, '/setup/account')
  const result = await responseFor(page, 'DELETE', '/session', () =>
    page.getByRole('main').getByRole('button', { name: '退出登录', exact: true }).click(),
  )
  requireStatus(result, 204)
  await page.getByRole('button', { name: '登录', exact: true }).waitFor()
}

export async function verifySessionReload(page: Page) {
  await openConsolePage(page, '/setup/admin')
  const session = await responseFor(page, 'GET', '/session', async () => {
    await page.reload()
  })
  requireStatus(session, 200)
  await page.getByRole('heading', { name: '管理概览', exact: true }).waitFor()
}

export async function verifiedWrite(
  page: Page,
  method: string,
  path: string,
  status: number,
  submit: () => Promise<void>,
) {
  let count = 0
  const observe = (request: Request) => {
    if (request.method() === method && new URL(request.url()).pathname === `/api/v1${path}`) {
      count++
    }
  }
  page.on('request', observe)
  try {
    const first = await responseFor(page, method, path, submit)
    requireStatus(first, 428)
    const error = await readJson<{ code?: string }>(first)
    if (error.code !== 'step_up_required') {
      throw new SafeFailure('复验响应类型错误')
    }
    const second = await responseFor(page, method, path, () => enterCode(page, false))
    requireStatus(second, status)
    if (!sameWrite(first.request(), second.request()) || count !== 2) {
      throw new SafeFailure('复验请求与原请求不一致')
    }
    return second
  } finally {
    page.off('request', observe)
  }
}

export function sameWrite(before: Request, after: Request) {
  const a = before.headers()
  const b = after.headers()
  return Boolean(
    a['idempotency-key'] &&
    (before.method() !== 'PUT' || a['if-match']) &&
    a['idempotency-key'] === b['idempotency-key'] &&
    a['if-match'] === b['if-match'] &&
    isDeepStrictEqual(before.postDataJSON(), after.postDataJSON()) &&
    !a['x-step-up-proof'] &&
    b['x-step-up-proof'],
  )
}

export async function newPage(
  browser: Browser,
  baseURL: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const origin = new URL(baseURL).origin
  const context = await browser.newContext({
    baseURL,
    locale: 'zh-CN',
    serviceWorkers: 'block',
    viewport: { width: 1280, height: 800 },
  })
  context.setDefaultTimeout(60_000)
  context.setDefaultNavigationTimeout(60_000)
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (
      url.origin !== origin ||
      (url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/v1/'))
    ) {
      await route.abort()
    } else {
      await route.continue()
    }
  })
  const page = await context.newPage()
  watchPage(page)
  return { context, page }
}

// 组织验收单独启动可见窗口，不记录截图、视频、跟踪或登录状态。
export async function withOrgBrowser(
  baseURL: string | undefined,
  action: (browser: Browser, page: Page, url: string) => Promise<void>,
) {
  if (!baseURL) {
    throw new Error('缺少本机测试站点')
  }
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({
      headless: false,
      ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
    })
    const { context, page } = await newPage(browser, baseURL)
    try {
      await action(browser, page, baseURL)
    } finally {
      await context.close()
    }
  } catch (error) {
    if (error instanceof SafeFailure) {
      throw error
    }
    throw new Error('真实组织浏览器测试未通过，请查看步骤和本机服务状态')
  } finally {
    await browser?.close()
  }
}

export function operationId(response: Response) {
  const id = response.request().headers()['idempotency-key']
  if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
    throw new Error('操作 ID 无效')
  }
  return id
}
