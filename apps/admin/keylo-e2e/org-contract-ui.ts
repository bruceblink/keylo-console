import { expect, type Page } from '@playwright/test'

export async function orgLogin(page: Page) {
  await page.goto('/sign-in')
  await page.getByLabel('用户名', { exact: true }).fill('test-user')
  await page.getByLabel('密码', { exact: true }).fill('TestPassword1!')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('heading', { name: '管理概览' })).toBeVisible()
}

export async function openMemberRoles(page: Page, name = 'Example member') {
  await page.goto('/organization/members')
  await expect(page.getByRole('heading', { name: '组织成员' })).toBeVisible()
  const row = page.getByRole('row').filter({ hasText: name })
  await row.getByRole('button', { name: /管理角色/ }).click()
}

export async function prepareGrant(page: Page) {
  await openMemberRoles(page)
  await page.getByRole('checkbox', { name: /组织管理员/ }).check()
  await page.getByRole('button', { name: '核对变更' }).click()
  await expect(page.getByText('组织管理员', { exact: true }).first()).toBeVisible()
}

export async function confirmGrant(page: Page) {
  await page.getByRole('button', { name: '确认变更' }).click()
}

export async function inviteMember(page: Page) {
  await page.goto('/organization/members')
  await page.getByRole('button', { name: '邀请成员' }).click()
  await page.getByLabel('收件人邮箱').fill('member@example.test')
  await page.getByRole('button', { name: '发送邀请' }).click()
}

export async function finishStepUp(page: Page) {
  await expect(page.getByRole('heading', { name: '确认敏感操作' })).toBeVisible()
  await page.getByLabel('验证码').fill('012345')
  await page.getByRole('button', { name: '完成验证' }).click()
}
