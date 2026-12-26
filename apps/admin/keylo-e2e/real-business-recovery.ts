import { type Browser, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  businessWrite,
  button,
  createDictionary,
  dictionaryDetail,
  dictionaryDraft,
  editDictionary,
  openBusiness,
  uniqueCode,
} from './real-business-browser'
import { newPage, requireStatus } from './real-org-browser'

export async function verifyConflict(browser: Browser, baseURL: string, page: Page, path: string) {
  const code = uniqueCode()
  await openBusiness(page, 'platform', 'dictionaries', '字典管理')
  await createDictionary(page, path, code)
  const second = await newPage(browser, baseURL)
  try {
    await businessLogin(second.page, 'platform')
    await openBusiness(second.page, 'platform', 'dictionaries', '字典管理')
    await dictionaryDetail(page, code)
    await editDictionary(page, '合成旧版本草稿')
    await dictionaryDetail(second.page, code)
    await editDictionary(second.page, '合成新版本')
    const target = `${path}/${code}`
    const newer = await businessWrite(second.page, 'PUT', target, 200, () =>
      button(second.page, '确认变更').click(),
    )
    const conflict = await businessWrite(page, 'PUT', target, 412, () =>
      button(page, '确认变更').click(),
    )
    const originalEtag = newer.request().headers()['if-match']
    const conflictEtag = conflict.request().headers()['if-match']
    const updatedEtag = await newer.headerValue('etag')
    if (
      !originalEtag ||
      originalEtag !== conflictEtag ||
      !updatedEtag ||
      updatedEtag === originalEtag
    ) {
      throw new Error('冲突请求未使用同一旧版本或服务未更新版本')
    }
    await page.getByText('最新内容', { exact: true }).waitFor()
  } finally {
    await second.context.close()
  }
}

/** 仅转发一次指定合成字典写入，并核对浏览器查询原操作回执。 */
export async function verifyLostResponse(page: Page, path: string) {
  const code = uniqueCode()
  const capture = { forwarded: 0, operation: '' }
  const pattern = `**/api/v1${path}`
  await page.route(pattern, async (route) => {
    const request = route.request()
    if (request.method() !== 'POST') {
      await route.continue()
      return
    }
    const response = await route.fetch({ maxRetries: 0 })
    if (response.status() !== 201) {
      await route.fulfill({ response })
      return
    }
    capture.forwarded++
    capture.operation = request.headers()['idempotency-key'] ?? ''
    await route.abort('failed')
  })
  try {
    await businessStep(page, '填写响应丢失测试字典', () => dictionaryDraft(page, code))
    await businessStep(page, '等待原操作回执', async () => {
      const [receipt] = await Promise.all([
        page.waitForResponse((reply) => {
          const pathName = new URL(reply.url()).pathname
          return (
            (reply.request().method() === 'GET' &&
              Boolean(capture.operation) &&
              pathName === `/api/v1/operations/${capture.operation}`) ||
            (reply.request().method() === 'POST' && pathName === `/api/v1${path}`)
          )
        }),
        button(page, '确认变更').click(),
      ])
      requireStatus(receipt, 200)
      const result = await readJson<{ operation_id: string; status: string }>(receipt)
      if (
        capture.forwarded !== 1 ||
        result.operation_id !== capture.operation ||
        result.status !== 'completed'
      ) {
        throw new Error('原操作回执不符合预期')
      }
    })
    await businessStep(page, '核对恢复成功提示', async () => {
      await page.getByRole('dialog').waitFor({ state: 'hidden' })
      const main = page.getByRole('main')
      await main
        .getByRole('status')
        .filter({ hasText: /^变更已完成。$/ })
        .waitFor()
      await main.getByRole('row').filter({ hasText: code }).waitFor()
    })
  } finally {
    await page.unroute(pattern)
  }
}
