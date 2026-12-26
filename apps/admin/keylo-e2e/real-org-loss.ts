import { type Page, type Request, type Route } from '@playwright/test'

import { readJson } from './organization-response'
import { openInvitation } from './real-org-actions'
import { enterCode, operationId, requireStatus, responseFor, sameWrite } from './real-org-browser'
import { mailStopped } from './real-org-mail'

// 仅在本机邮件服务停止时转发一次真实写入，丢弃响应后核验原操作回执。
export async function lostInvitation(page: Page, email: string) {
  if (!(await mailStopped()) || !/^failed-[0-9a-f-]{36}@example\.test$/.test(email)) {
    throw new Error('邮件测试服务未停止或收件人格式无效')
  }
  const path = await openInvitation(page, email)
  const origin = new URL(page.url()).origin
  const matches = (url: URL) => url.origin === origin && url.pathname === `/api/v1${path}`
  let original: Request | undefined
  const state = { forwarded: false }
  let count = 0
  const countWrites = (request: Request) => {
    if (request.method() === 'POST' && matches(new URL(request.url()))) {
      count++
    }
  }
  const intercept = async (route: Route) => {
    const request = route.request()
    if (request.method() !== 'POST' || !request.headers()['x-step-up-proof']) {
      await route.fallback()
      return
    }
    try {
      if (!original || !sameWrite(original, request) || !(await mailStopped())) {
        return
      }
      const response = await route.fetch({ maxRedirects: 0, maxRetries: 0 })
      try {
        if (response.status() !== 201) {
          return
        }
        const result = await readJson<{ delivery_status: string }>(response)
        state.forwarded = result.delivery_status === 'failed'
      } finally {
        await response.dispose()
      }
    } catch {
      state.forwarded = false
    } finally {
      await route.abort('failed')
    }
  }
  page.on('request', countWrites)
  await page.route(matches, intercept)
  try {
    const first = await responseFor(page, 'POST', path, () =>
      page.getByRole('button', { name: '发送邀请' }).click(),
    )
    requireStatus(first, 428)
    const error = await readJson<{ code: string }>(first)
    if (error.code !== 'step_up_required') {
      throw new Error('复验响应类型错误')
    }
    original = first.request()
    const id = operationId(first)
    const receipt = await responseFor(page, 'GET', `/operations/${id}`, () =>
      enterCode(page, false),
    )
    requireStatus(receipt, 200)
    const result = await readJson<{
      operation_id: string
      status: string
      delivery_status?: string
    }>(receipt)
    if (
      !state.forwarded ||
      count !== 2 ||
      result.operation_id !== id ||
      result.status !== 'completed' ||
      result.delivery_status !== 'failed'
    ) {
      throw new Error('邀请回执与原操作不一致')
    }
    await page
      .getByText(/发送失败/)
      .first()
      .waitFor()
    return id
  } finally {
    page.off('request', countWrites)
    await page.unroute(matches, intercept)
  }
}
