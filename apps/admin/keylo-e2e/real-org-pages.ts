import { type Page } from '@playwright/test'

import { isOrganizationPath, readJson, type OrganizationResource } from './organization-response'
import { membersPage } from './real-org-actions'
import { requireStatus, step } from './real-org-browser'
import { closeDialog, openConsolePage } from './real-org-navigation'

async function pageResponse(
  page: Page,
  path: '/organization/roles' | '/organization/audit',
  endpoint: OrganizationResource,
) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (reply) =>
        reply.request().method() === 'GET' &&
        isOrganizationPath(new URL(reply.url()).pathname, endpoint),
    ),
    openConsolePage(page, path),
  ])
  requireStatus(response, 200)
  return response
}

async function checkMembers(page: Page, username: string) {
  const members = await membersPage(page)
  const list = await readJson<{ items: { name: string; status: string }[] }>(members)
  if (!list.items.some((item) => item.name === username && item.status === 'active')) {
    throw new Error('成员列表缺少管理员')
  }
  await page
    .getByRole('row')
    .filter({ hasText: username })
    .getByRole('button', { name: /管理角色/ })
    .waitFor()
}

async function checkRoles(page: Page) {
  const roles = await pageResponse(page, '/organization/roles', 'roles')
  const roleList = await readJson<{ items: { id: string; permissions: string[] }[] }>(roles)
  if (
    !roleList.items.some(
      (item) =>
        item.id === 'keylo-console-org-admin' &&
        item.permissions.includes('organization.members.roles.write'),
    )
  ) {
    throw new Error('角色列表缺少管理权限')
  }
  await page.getByRole('heading', { name: '角色与权限' }).waitFor()
  await page.getByRole('row').filter({ hasText: '组织管理员' }).waitFor()
}

async function checkAudit(page: Page) {
  const audit = await pageResponse(page, '/organization/audit', 'audit-events')
  const events = await readJson<{ items: unknown[] }>(audit)
  await page.getByRole('heading', { name: '组织审计' }).waitFor()
  if (events.items.length) {
    await page.getByRole('button', { name: '查看详情' }).first().waitFor()
  } else {
    await page.getByText('没有符合条件的审计记录。', { exact: true }).waitFor()
  }
}

export async function checkOrganizationPages(page: Page, username: string) {
  await step('检查组织成员页面和列表', () => checkMembers(page, username), page)
  await step('检查角色页面和权限', () => checkRoles(page), page)
  await step('检查组织审计页面和记录', () => checkAudit(page), page)
}

// 重新打开详情，核对服务刷新后显示的角色选择。
export async function checkRoleSelection(page: Page, username: string, enabled: boolean) {
  await membersPage(page)
  const trigger = page
    .getByRole('row')
    .filter({ hasText: username })
    .getByRole('button', { name: /管理角色/ })
  await trigger.click()
  const role = page.getByRole('checkbox', { name: '组织管理员' })
  await role.waitFor()
  if ((await role.isChecked()) !== enabled) {
    throw new Error('角色选择与结果不一致')
  }
  await closeDialog(page, trigger)
}
