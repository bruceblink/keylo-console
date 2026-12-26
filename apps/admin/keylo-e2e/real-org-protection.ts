import { isDeepStrictEqual } from 'node:util'

import { type Page, type Request } from '@playwright/test'

import { readJson } from './organization-response'
import { auditFailedRole, checkOwnPermissions, membersPage } from './real-org-actions'
import { operationId, requireStatus, required, responseFor } from './real-org-browser'
import { closeDialog } from './real-org-navigation'

const adminRole = 'keylo-console-org-admin'

async function openBinding(page: Page, username: string, path: string) {
  const trigger = page
    .getByRole('row')
    .filter({ hasText: username })
    .getByRole('button', { name: /管理角色/ })
  const response = await responseFor(page, 'GET', path, () => trigger.click())
  requireStatus(response, 200)
  const data = await readJson<{ member_id: string; role_ids: string[] }>(response)
  const etag = response.headers()['etag']
  if (!etag || !/^"[0-9a-f]{64}"$/.test(etag) || !data.role_ids.includes(adminRole)) {
    throw new Error('管理员角色版本或绑定不符合预期')
  }
  const role = page.getByRole('checkbox', { name: '组织管理员', exact: true })
  await role.waitFor()
  if (!(await role.isChecked())) {
    throw new Error('管理员角色未选中')
  }
  return { trigger, role, data, etag }
}

// 最后管理员冲突在复验前返回，服务记录失败审计且不修改绑定。
export async function lastAdminProtection(page: Page) {
  const username = required('KEYLO_E2E_USERNAME')
  const members = await membersPage(page)
  const list = await readJson<{ items: { id: string; name: string }[] }>(members)
  const member = list.items.find((item) => item.name === username)
  if (!member) {
    throw new Error('未找到管理员')
  }
  const path = `${new URL(members.url()).pathname.replace('/api/v1', '')}/${encodeURIComponent(member.id)}/roles`
  const before = await openBinding(page, username, path)
  if (before.data.member_id !== member.id) {
    throw new Error('管理员绑定对象不符合预期')
  }
  await before.role.uncheck()
  await page.getByRole('button', { name: '核对变更' }).click()
  let writes = 0
  let verifications = 0
  const observe = (request: Request) => {
    const pathname = new URL(request.url()).pathname
    if (request.method() === 'PUT' && pathname === `/api/v1${path}`) {
      writes++
    }
    if (request.method() === 'POST' && pathname === '/api/v1/session/step-up') {
      verifications++
    }
  }
  page.on('request', observe)
  try {
    const response = await responseFor(page, 'PUT', path, () =>
      page.getByRole('button', { name: '确认变更' }).click(),
    )
    requireStatus(response, 409)
    const error = await readJson<{ code: string }>(response)
    const request = response.request()
    const headers = request.headers()
    const expected = { role_ids: before.data.role_ids.filter((id) => id !== adminRole) }
    if (
      error.code !== 'last_admin' ||
      headers['if-match'] !== before.etag ||
      headers['x-step-up-proof'] ||
      !isDeepStrictEqual(request.postDataJSON(), expected)
    ) {
      throw new Error('最后管理员保护请求不符合预期')
    }
    const id = operationId(response)
    await page
      .getByRole('dialog')
      .getByText('必须保留至少一名可登录的组织管理员。请调整角色后重试。', { exact: true })
      .waitFor()
    await closeDialog(page, before.trigger)
    await checkOwnPermissions(page, true)
    await membersPage(page)
    const after = await openBinding(page, username, path)
    if (
      after.data.member_id !== member.id ||
      after.etag !== before.etag ||
      !isDeepStrictEqual(after.data.role_ids, before.data.role_ids)
    ) {
      throw new Error('最后管理员绑定发生变化')
    }
    await closeDialog(page, after.trigger)
    await auditFailedRole(page, id, member.id)
    if (writes !== 1 || verifications !== 0) {
      throw new Error('最后管理员请求发生重发或复验')
    }
  } finally {
    page.off('request', observe)
  }
}
