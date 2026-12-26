import { expect } from '@playwright/test'

import { test } from './org-contract-cases'
import { orgLogin } from './org-contract-ui'

test('product shell retains desktop navigation state across authorized page navigation', async ({
  page,
  orgApi,
}) => {
  await orgLogin(page)
  const navigation = page.getByRole('navigation', { name: '管理导航' })
  const organization = navigation.getByRole('button', { name: '折叠或展开组织与权限分组' })
  await expect(organization).toHaveAttribute('aria-expanded', 'true')
  await organization.press('Enter')
  await expect(organization).toHaveAttribute('aria-expanded', 'false')
  await expect(navigation.getByRole('link', { name: '组织成员', exact: true })).toHaveCount(0)
  await organization.press('Enter')
  await navigation.getByRole('link', { name: '组织成员', exact: true }).click()
  await expect(page.getByRole('heading', { name: '组织成员' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: '面包屑导航' })).toContainText('组织成员')
  await expect(navigation.getByRole('link', { name: '组织成员', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await page.getByRole('button', { name: '收起导航', exact: true }).press('Enter')
  await expect(page.getByRole('button', { name: '展开导航', exact: true })).toBeVisible()
  await navigation.getByRole('link', { name: '角色与权限', exact: true }).click()
  await expect(page.getByRole('link', { name: '角色与权限', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(page.getByRole('button', { name: '展开导航', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '展开导航', exact: true }).press('Enter')
  await expect(organization).toHaveAttribute('aria-expanded', 'true')
  expect(orgApi.writes).toHaveLength(0)
})

for (const width of [320, 390]) {
  test(`product shell mobile navigation at ${width}px closes on navigation and Escape`, async ({
    page,
    orgApi,
  }) => {
    await orgLogin(page)
    await page.setViewportSize({ width, height: 844 })
    const trigger = page.getByRole('button', { name: '展开导航', exact: true })
    await trigger.click()
    const drawer = page.getByRole('dialog')
    await expect(drawer).toBeVisible()
    await drawer.getByRole('link', { name: '组织成员', exact: true }).click()
    await expect(drawer).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '组织成员' })).toBeVisible()
    await trigger.click()
    await expect(drawer).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(drawer).toHaveCount(0)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    expect(orgApi.writes).toHaveLength(0)
  })
}

test('product shell does not render unavailable or unauthorized navigation groups', async ({
  page,
  orgApi,
}) => {
  orgApi.permissions = ['organization.members.read']
  await orgLogin(page)
  const navigation = page.getByRole('navigation', { name: '管理导航' })
  await expect(navigation.getByRole('link', { name: '组织成员', exact: true })).toBeVisible()
  await expect(navigation.getByRole('link', { name: '角色与权限', exact: true })).toHaveCount(0)
  await expect(navigation.getByRole('button', { name: '折叠或展开系统管理分组' })).toHaveCount(0)
  await expect(navigation.getByRole('button', { name: '折叠或展开审批管理分组' })).toHaveCount(0)
  await expect(navigation.getByRole('button', { name: '折叠或展开安全治理分组' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})
