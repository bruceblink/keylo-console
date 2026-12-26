import { expect, test as base } from '@playwright/test'

import { OrgContractServer, etag, nextEtag, orgPath, orgPermissions } from './org-contract-server'
import {
  confirmGrant,
  finishStepUp,
  inviteMember,
  openMemberRoles,
  orgLogin,
  prepareGrant,
} from './org-contract-ui'

export const test = base.extend<{ orgApi: OrgContractServer }>({
  orgApi: async ({ page, baseURL }, use) => {
    const api = new OrgContractServer()
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

test('organization permissions control navigation and member actions', async ({ page, orgApi }) => {
  orgApi.permissions = [
    'organization.members.read',
    'organization.members.roles.read',
    'organization.roles.read',
  ]
  await orgLogin(page)
  await page.goto('/organization/members')
  await expect(page.getByRole('heading', { name: '组织成员' })).toBeVisible()
  await expect(page.getByRole('button', { name: '邀请成员' })).toHaveCount(0)
  const row = page.getByRole('row').filter({ hasText: 'Example member' })
  await row.getByRole('button', { name: /查看角色/ }).click()
  await expect(page.getByRole('button', { name: '核对变更' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})

for (const path of ['/organization/members', '/organization/roles', '/organization/audit']) {
  test(`disabled organization module blocks ${path}`, async ({ page, orgApi }) => {
    orgApi.modules = []
    await orgLogin(page)
    await page.goto(path)
    await expect(page.getByText(/模块.*(未启用|已禁用|不可用)/).first()).toBeVisible()
    expect(orgApi.reads).toEqual([])
    expect(orgApi.writes).toEqual([])
  })
}

test('role change confirms the difference and repeats the same request after verification', async ({
  page,
  orgApi,
}) => {
  orgApi.stepUp = true
  await orgLogin(page)
  await prepareGrant(page)
  await expect(page.getByText(/授予/).first()).toBeVisible()
  expect(orgApi.writes).toHaveLength(0)
  await confirmGrant(page)
  await finishStepUp(page)
  await expect(page.getByText('角色已更新', { exact: true })).toBeVisible()
  expect(orgApi.writes).toHaveLength(2)
  const [first, second] = orgApi.writes
  expect(first.key).toMatch(/^[A-Za-z0-9_-]{16,64}$/)
  expect(first.match).toBe(etag)
  expect(first.body).toEqual({
    role_ids: expect.arrayContaining(['keylo-console-org-member', 'keylo-console-org-admin']),
  })
  expect(second).toEqual({ ...first, proof: 'org-proof' })
  await page.getByRole('button', { name: '查看审计' }).click()
  await expect(page.getByRole('heading', { name: '组织审计' })).toBeVisible()
  await page.getByLabel('操作 ID').fill(first.key)
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await expect
    .poll(() => orgApi.reads.some((path) => path.includes(`operation_id=${first.key}`)))
    .toBe(true)
  const detail = page.getByRole('button', { name: '查看详情' }).first()
  await detail.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('member.roles.replace', { exact: true })).toBeVisible()
  await expect(dialog.getByText('变更前角色')).toBeVisible()
  await expect(dialog.getByText('变更后角色')).toBeVisible()
  await expect(dialog.getByText('新增角色')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(detail).toBeFocused()
  await page.getByRole('button', { name: '清除筛选' }).click()
  await expect(page.getByLabel('操作 ID')).toHaveValue('')
  await openMemberRoles(page)
  await expect(page.getByRole('checkbox', { name: '组织管理员' })).toBeChecked()
  expect(orgApi.writes).toHaveLength(2)
})

test('protected role identifiers never appear in editable role data', async ({ page, orgApi }) => {
  await orgLogin(page)
  await openMemberRoles(page, 'Protected member')
  await expect(page.getByText(/受保护角色/).first()).toBeVisible()
  await page.getByRole('button', { name: '核对变更' }).click()
  expect(orgApi.writes).toHaveLength(0)
  await expect(page.getByText('hidden-protected-role', { exact: true })).toHaveCount(0)
})

for (const [status, code] of [
  [409, 'idempotency_conflict'],
  [412, 'precondition_failed'],
] as const) {
  test(`role change ${status} preserves the draft and requires a new confirmation`, async ({
    page,
    orgApi,
  }) => {
    orgApi.writeStatus = status
    orgApi.writeCode = code
    await orgLogin(page)
    await prepareGrant(page)
    await confirmGrant(page)
    await expect(page.getByRole('alert').first()).toBeVisible()
    expect(orgApi.writes).toHaveLength(1)
    if (status === 412) {
      await expect
        .poll(
          () => orgApi.reads.filter((path) => path.endsWith('/members/member-one/roles')).length,
        )
        .toBeGreaterThanOrEqual(2)
    }
    await expect(page.getByRole('checkbox', { name: /组织管理员/ })).toBeChecked()
    orgApi.writeStatus = undefined
    orgApi.version = nextEtag
    await page.getByRole('button', { name: '核对变更' }).click()
    await confirmGrant(page)
    await expect(page.getByText('角色已更新', { exact: true })).toBeVisible()
    expect(orgApi.writes).toHaveLength(2)
    expect(orgApi.writes[1].key).not.toBe(orgApi.writes[0].key)
    expect(orgApi.writes[1].match).toBe(status === 412 ? nextEtag : etag)
  })
}

for (const receipt of [
  'completed',
  'failed',
  'expired',
  'missing',
  'processing',
  'unavailable',
] as const) {
  test(`uncertain role write checks only its original receipt: ${receipt}`, async ({
    page,
    orgApi,
  }) => {
    orgApi.writeStatus = 503
    orgApi.writeCode = 'unavailable'
    orgApi.receiptStatus = receipt
    await orgLogin(page)
    await prepareGrant(page)
    await confirmGrant(page)
    await expect.poll(() => orgApi.reads.some((path) => path.startsWith('/operations/'))).toBe(true)
    if (receipt === 'completed') {
      await expect(page.getByText('角色已更新', { exact: true })).toBeVisible()
    } else {
      await expect(page.getByRole('alert').first()).toBeVisible()
    }
    expect(orgApi.writes).toHaveLength(1)
    const key = orgApi.writes[0].key
    expect(
      orgApi.reads
        .filter((path) => path.startsWith('/operations/'))
        .every((path) => path === `/operations/${key}`),
    ).toBe(true)
  })
}

test('invitation requires verification and acceptance does not sign in', async ({
  page,
  orgApi,
}) => {
  orgApi.stepUp = true
  await orgLogin(page)
  await inviteMember(page)
  await finishStepUp(page)
  await expect(page.getByText('邀请已发送', { exact: true })).toBeVisible()
  expect(orgApi.writes).toHaveLength(2)
  const [first, second] = orgApi.writes
  expect(first.path).toBe(`/api/v1${orgPath}/invitations`)
  expect(first.body).toEqual({ recipient: 'member@example.test' })
  expect(second).toEqual({ ...first, proof: 'org-proof' })
  await page.getByRole('link', { name: '个人账户', exact: true }).click()
  await page.getByRole('button', { name: '退出登录' }).click()
  await page.getByRole('link', { name: '接受邀请' }).click()
  await expect(page.getByRole('heading', { name: '接受邀请' })).toBeVisible()
  await page.getByLabel('邀请凭据').fill('synthetic-invitation')
  await page.getByLabel('用户名', { exact: true }).fill('new-member')
  await page.getByLabel('新密码').fill('TestPassword1!')
  await page.getByRole('button', { name: '创建账号并加入' }).click()
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible()
  expect(orgApi.signedIn).toBe(false)
})

for (const failure of ['invitation_unavailable', 'account_exists'] as const) {
  test(`invitation acceptance handles ${failure} without signing in`, async ({ page, orgApi }) => {
    orgApi.acceptFailure = failure
    await page.goto('/accept-invitation')
    await page.getByLabel('邀请凭据').fill('synthetic-invitation')
    await page.getByLabel('用户名', { exact: true }).fill('new-member')
    await page.getByLabel('新密码').fill('TestPassword1!')
    await page.getByRole('button', { name: '创建账号并加入' }).click()
    await expect(page.getByRole('alert').first()).toBeVisible()
    await expect(page.getByLabel('邀请凭据')).toHaveValue('')
    await expect(page.getByLabel('新密码')).toHaveValue('')
    expect(orgApi.signedIn).toBe(false)
    expect(orgApi.calls.filter((call) => call === 'POST /api/v1/invitations/accept')).toHaveLength(
      1,
    )
  })
}

test('failed invitation delivery is shown without sending a duplicate', async ({
  page,
  orgApi,
}) => {
  orgApi.delivery = 'failed'
  await orgLogin(page)
  await inviteMember(page)
  await expect(page.getByText(/发送失败/).first()).toBeVisible()
  expect(orgApi.writes).toHaveLength(1)
})

test('refresh removes revoked permissions and switching clears the previous organization', async ({
  page,
  orgApi,
}) => {
  await orgLogin(page)
  await page.goto('/organization/members')
  await expect(page.getByRole('button', { name: '邀请成员' })).toBeVisible()
  await page.getByRole('link', { name: '个人账户', exact: true }).click()
  orgApi.permissions = ['organization.members.read']
  await page.getByRole('button', { name: '刷新会话' }).click()
  await expect(page.getByRole('status').filter({ hasText: '会话已刷新' })).toBeVisible()
  await page.getByRole('link', { name: '组织成员', exact: true }).click()
  await expect(page.getByRole('button', { name: '邀请成员' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /管理角色/ })).toHaveCount(0)
  await page.getByRole('link', { name: '个人账户', exact: true }).click()
  await page.getByLabel('当前组织').selectOption('org-second')
  await page.getByRole('button', { name: '切换组织' }).click()
  await expect(page.getByRole('link', { name: '组织成员', exact: true })).toHaveCount(0)
  await expect(page.getByText('Example member', { exact: true })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})

test('organization pages support keyboard, theme, language and narrow screens', async ({
  page,
  orgApi,
}) => {
  await orgLogin(page)
  await page.setViewportSize({ width: 375, height: 740 })
  await page.goto('/organization/members')
  await expect(page.getByRole('heading', { name: '组织成员' })).toBeVisible()
  const action = page.getByRole('button', { name: '邀请成员' })
  await action.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('收件人邮箱')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(action).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.getByRole('button', { name: '切换到深色模式' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Organization members' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible()
  expect(orgApi.permissions).toEqual(orgPermissions)
})
