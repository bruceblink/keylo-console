import { type Page } from '@playwright/test'

import { isOrganizationPath, readJson } from './organization-response'
import {
  operationId,
  requireStatus,
  required,
  responseFor,
  step,
  verifiedWrite,
} from './real-org-browser'
import { closeDialog, focusReturned, openAudit, openConsolePage } from './real-org-navigation'

const adminRoleId = 'keylo-console-org-admin'

export async function membersPage(page: Page) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (reply) =>
        reply.request().method() === 'GET' &&
        isOrganizationPath(new URL(reply.url()).pathname, 'members'),
    ),
    new URL(page.url()).pathname === '/organization/members'
      ? refreshMembers(page)
      : openConsolePage(page, '/organization/members'),
  ])
  requireStatus(response, 200)
  await page.getByRole('heading', { name: '组织成员', exact: true }).waitFor()
  return response
}

async function refreshMembers(page: Page) {
  await closeDialog(page)
  await page.getByRole('button', { name: '刷新数据' }).click()
}

// 已达到目标状态时不提交，允许在已完成的环境中重新运行。
export async function changeAdminRole(page: Page, username: string, enable: boolean) {
  const members = await membersPage(page)
  const data = await readJson<{ items: { id: string; name: string }[] }>(members)
  const member = data.items.find((item) => item.name === username)
  if (!member) {
    throw new Error('未找到测试成员')
  }
  const path = `${new URL(members.url()).pathname.replace('/api/v1', '')}/${encodeURIComponent(member.id)}/roles`
  const row = page.getByRole('row').filter({ hasText: username })
  await row.getByRole('button', { name: /管理角色/ }).click()
  const role = page.getByRole('checkbox', { name: /组织管理员/ })
  await role.waitFor()
  if ((await role.isChecked()) === enable) {
    await closeDialog(page, row.getByRole('button', { name: /管理角色/ }))
    return undefined
  }
  await role.setChecked(enable)
  await page.getByRole('button', { name: '核对变更' }).click()
  const response = await verifiedWrite(page, 'PUT', path, 200, () =>
    page.getByRole('button', { name: '确认变更' }).click(),
  )
  await page.getByText('角色已更新', { exact: true }).waitFor()
  await focusReturned(page, row.getByRole('button', { name: /管理角色/ }))
  return { id: operationId(response), response }
}

type Event = {
  operation_id: string
  action: string
  result: string
  target_id: string
  role_change?: { before: string[]; after: string[] }
}

async function filteredAudit(page: Page, label: string, value: string, parameter: string) {
  await openAudit(page)
  await page.getByRole('heading', { name: '组织审计' }).waitFor()
  await page.getByLabel(label).fill(value)
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const url = new URL(reply.url())
      return (
        reply.request().method() === 'GET' &&
        isOrganizationPath(url.pathname, 'audit-events') &&
        url.searchParams.get(parameter) === value
      )
    }),
    page.getByRole('button', { name: '查询', exact: true }).click(),
  ])
  requireStatus(response, 200)
  return await readJson<{
    items: Event[]
    pagination: { page: number; total_pages: number }
  }>(response)
}

async function showAuditDetail(page: Page, id: string, failed = false) {
  const trigger = page.getByRole('button', { name: '查看详情' }).first()
  await trigger.click()
  await page.getByRole('dialog').getByText(id, { exact: true }).waitFor()
  if (failed) {
    await page.getByRole('dialog').getByText('失败', { exact: true }).waitFor()
  }
  await closeDialog(page, trigger)
}

export async function auditOperation(page: Page, id: string, enable: boolean) {
  const data = await filteredAudit(page, '操作 ID', id, 'operation_id')
  const event = data.items.find(
    (item) =>
      item.operation_id === id &&
      item.action === 'member.roles.replace' &&
      item.result === 'success',
  )
  if (
    !event?.role_change ||
    event.role_change.after.includes(adminRoleId) !== enable ||
    event.role_change.before.includes(adminRoleId) === enable
  ) {
    throw new Error('审计变更不符合预期')
  }
  await showAuditDetail(page, id)
}

// 重跑时按目标查询历史记录，找到实际授予或撤销事件后再按操作 ID 核验。
export async function historicalRoleAudit(page: Page, username: string, enable: boolean) {
  const response = await membersPage(page)
  const members = await readJson<{ items: { id: string; name: string }[] }>(response)
  const member = members.items.find((item) => item.name === username)
  if (!member) {
    throw new Error('未找到测试成员')
  }
  const data = await filteredAudit(page, '目标 ID', member.id, 'target_id')
  const event = await findRoleEvent(page, data, member.id, enable)
  if (!event) {
    throw new Error('未找到历史角色审计')
  }
  await auditOperation(page, event.operation_id, enable)
}

async function findRoleEvent(
  page: Page,
  data: { items: Event[]; pagination: { page: number; total_pages: number } },
  member: string,
  enable: boolean,
): Promise<Event | undefined> {
  const event = matchingRoleEvent(data.items, member, enable)
  if (event || data.pagination.page >= data.pagination.total_pages) {
    return event
  }
  return findRoleEvent(page, await nextAuditPage(page, data.pagination.page + 1), member, enable)
}

function matchingRoleEvent(items: Event[], member: string, enable: boolean) {
  return items.find(
    (item) =>
      item.target_id === member &&
      item.action === 'member.roles.replace' &&
      item.result === 'success' &&
      item.role_change?.after.includes(adminRoleId) === enable &&
      item.role_change.before.includes(adminRoleId) !== enable,
  )
}

async function nextAuditPage(page: Page, number: number) {
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const url = new URL(reply.url())
      return (
        reply.request().method() === 'GET' &&
        isOrganizationPath(url.pathname, 'audit-events') &&
        url.searchParams.get('page') === String(number)
      )
    }),
    page.getByRole('button', { name: '下一页' }).click(),
  ])
  requireStatus(response, 200)
  return await readJson<{
    items: Event[]
    pagination: { page: number; total_pages: number }
  }>(response)
}

export async function auditFailedInvitation(page: Page, id: string) {
  const data = await filteredAudit(page, '操作 ID', id, 'operation_id')
  if (
    !data.items.some(
      (item) =>
        item.operation_id === id && item.action === 'invitation.create' && item.result === 'failed',
    )
  ) {
    throw new Error('未找到邀请交付失败审计')
  }
  await showAuditDetail(page, id, true)
}

export async function auditFailedRole(page: Page, id: string, memberId: string) {
  const data = await filteredAudit(page, '操作 ID', id, 'operation_id')
  const events = data.items.filter((item) => item.operation_id === id)
  if (
    events.length !== 1 ||
    events[0].action !== 'member.roles.replace' ||
    events[0].target_id !== memberId ||
    events[0].result !== 'failed' ||
    events[0].role_change
  ) {
    throw new Error('角色失败审计不符合预期')
  }
  await showAuditDetail(page, id, true)
}

export async function checkOwnPermissions(page: Page, admin: boolean) {
  await step(
    '检查个人账户和当前权限',
    async () => {
      await openConsolePage(page, '/setup/account')
      await page.getByRole('heading', { name: '个人账户' }).waitFor()
      await page.getByRole('heading', { name: '当前权限' }).waitFor()
      const permission = page.getByText('修改成员角色', { exact: true })
      if (admin) {
        await permission.waitFor()
      } else if (await permission.isVisible()) {
        throw new Error('成员仍具有管理权限')
      }
    },
    page,
  )
}

export async function refreshOwnPermissions(page: Page, admin: boolean) {
  const response = await responseFor(page, 'GET', '/session', () =>
    page.getByRole('button', { name: '刷新会话' }).click(),
  )
  if (response.status() !== 200) {
    throw new Error('会话刷新失败')
  }
  await page.getByRole('status').filter({ hasText: '会话已刷新' }).waitFor()
  if ((await page.getByText('修改成员角色', { exact: true }).isVisible()) !== admin) {
    throw new Error('权限状态不符合预期')
  }
}

export async function openInvitation(page: Page, email: string) {
  const members = await membersPage(page)
  const path = new URL(members.url()).pathname
    .replace('/api/v1', '')
    .replace(/\/members$/, '/invitations')
  await page.getByRole('button', { name: '邀请成员' }).click()
  await page.getByLabel('收件人邮箱').fill(email)
  const org = required('KEYLO_E2E_ORGANIZATION')
  if (!(await page.getByRole('dialog').getByText(org, { exact: true }).isVisible())) {
    throw new Error('邀请组织不符合预期')
  }
  return path
}

export async function invite(page: Page, email: string, failed = false) {
  const path = await openInvitation(page, email)
  const response = await verifiedWrite(page, 'POST', path, 201, () =>
    page.getByRole('button', { name: '发送邀请' }).click(),
  )
  const result = await readJson<{ delivery_status: string }>(response)
  if (result.delivery_status !== (failed ? 'failed' : 'sent')) {
    throw new Error('邀请邮件未发送')
  }
  await page
    .getByText(failed ? /发送失败/ : '邀请已发送')
    .first()
    .waitFor()
  return operationId(response)
}
