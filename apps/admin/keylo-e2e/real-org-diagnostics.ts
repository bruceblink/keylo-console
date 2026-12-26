import { type Page, type Request } from '@playwright/test'

type PageStats = { responses: string[]; errors: number }
const stats = new WeakMap<Page, PageStats>()
const measured = new Set<string>()
let timingAvailable = true

function timingCategory(method: string, path: string, status: number) {
  if (method === 'GET' && path === '/api/v1/bootstrap' && status === 200) {
    return 'bootstrap'
  }
  if (method === 'GET' && path === '/api/v1/session' && status === 401) {
    return 'anonymous-session'
  }
  if (method === 'POST' && path === '/api/v1/session' && [200, 202].includes(status)) {
    return 'login'
  }
  if (method === 'POST' && path === '/api/v1/session/verification' && status === 200) {
    return 'login-verification'
  }
  if (method === 'POST' && path === '/api/v1/session/step-up' && status === 200) {
    return 'step-up'
  }
  return undefined
}

// 请求结束后读取浏览器网络计时，不包含填写表单或等待验证码的时间。
async function recordTiming(request: Request) {
  if (!timingAvailable) {
    return
  }
  try {
    const response = await request.response()
    if (!response) {
      return
    }
    const category = timingCategory(
      request.method(),
      new URL(request.url()).pathname,
      response.status(),
    )
    const milliseconds = request.timing().responseEnd
    if (!category || measured.has(category) || !Number.isFinite(milliseconds) || milliseconds < 0) {
      return
    }
    measured.add(category)
    process.stdout.write(
      `真实请求 ${category} ${request.method()} ${response.status()} ${Math.round(milliseconds)}ms\n`,
    )
  } catch {
    timingAvailable = false // 计时不可用时停止采集，避免影响真实流程。
  }
}

// 只保留固定接口类别和状态码，忽略路径标识与查询参数。
function endpoint(path: string) {
  const fixed: Record<string, string> = {
    '/api/v1/bootstrap': 'bootstrap',
    '/api/v1/session': 'session',
    '/api/v1/session/verification': 'login-verification',
    '/api/v1/session/organization': 'organization-selection',
    '/api/v1/session/step-up': 'step-up',
    '/api/v1/invitations/accept': 'accept-invitation',
  }
  if (fixed[path]) {
    return fixed[path]
  }
  if (/^\/api\/v1\/organizations\/[^/]+\/members\/[^/]+\/roles$/.test(path)) {
    return 'member-roles'
  }
  if (/^\/api\/v1\/organizations\/[^/]+\/members$/.test(path)) {
    return 'members'
  }
  if (/^\/api\/v1\/organizations\/[^/]+\/roles$/.test(path)) {
    return 'roles'
  }
  if (/^\/api\/v1\/organizations\/[^/]+\/invitations$/.test(path)) {
    return 'invitations'
  }
  if (/^\/api\/v1\/organizations\/[^/]+\/audit-events$/.test(path)) {
    return 'audit'
  }
  if (/^\/api\/v1\/operations\/[^/]+$/.test(path)) {
    return 'operation'
  }
  return undefined
}

export function watchPage(page: Page) {
  const state: PageStats = { responses: [], errors: 0 }
  stats.set(page, state)
  page.on('requestfinished', (request) => {
    void recordTiming(request)
  })
  page.on('pageerror', () => {
    state.errors++
  })
  page.on('response', (response) => {
    const method = response.request().method()
    const name = endpoint(new URL(response.url()).pathname)
    if (!name || !['GET', 'POST', 'PUT', 'DELETE'].includes(method)) {
      return
    }
    state.responses.unshift(`${method} ${name} ${response.status()}`)
    if (state.responses.length > 12) {
      state.responses.pop()
    }
  })
}

function pageKind(page: Page) {
  const path = new URL(page.url()).pathname
  const known: Record<string, string> = {
    '/sign-in': 'sign-in',
    '/setup': 'setup',
    '/setup/admin': 'admin',
    '/setup/account': 'account',
    '/accept-invitation': 'accept-invitation',
    '/organization/members': 'members',
    '/organization/roles': 'roles',
    '/organization/audit': 'audit',
  }
  return known[path] ?? 'other'
}

export async function diagnostics(page: Page) {
  const state = stats.get(page)
  try {
    const details = await page.evaluate(() => {
      const language = (value: string) =>
        value.toLowerCase().startsWith('zh')
          ? 'zh'
          : value.toLowerCase().startsWith('en')
            ? 'en'
            : 'other'
      return {
        language: language(navigator.language),
        document: language(document.documentElement.lang),
        inputs: document.querySelectorAll('input').length,
        buttons: document.querySelectorAll('button').length,
      }
    })
    return `responses=[${state?.responses.slice(0, 6).join(', ') ?? ''}] page=${pageKind(page)} language=${details.language}/${details.document} inputs=${details.inputs} buttons=${details.buttons} pageerrors=${state?.errors ?? 0}`
  } catch {
    return `responses=[${state?.responses.slice(0, 6).join(', ') ?? ''}] page=unavailable pageerrors=${state?.errors ?? 0}`
  }
}
