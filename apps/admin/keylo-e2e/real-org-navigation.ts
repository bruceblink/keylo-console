import { type Locator, type Page } from '@playwright/test'

const links = {
  '/setup/account': '个人账户',
  '/setup/admin': '管理概览',
  '/organization/members': '组织成员',
  '/organization/roles': '角色与权限',
  '/organization/audit': '组织审计',
} as const

export async function closeDialog(page: Page, trigger?: Locator) {
  const dialog = page.getByRole('dialog')
  if (await dialog.isVisible()) {
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    if (trigger) {
      await focusReturned(page, trigger)
    }
  }
}

export async function focusReturned(page: Page, trigger: Locator) {
  await page.waitForFunction(
    (element) => document.activeElement === element,
    await trigger.elementHandle(),
  )
}

// 已在目标页面时保留当前会话和页面状态。
export async function openConsolePage(page: Page, path: keyof typeof links) {
  await closeDialog(page)
  if (new URL(page.url()).pathname === path) {
    return
  }
  await page
    .getByRole('navigation', { name: '管理导航', exact: true })
    .getByRole('link', { name: links[path], exact: true })
    .click()
  await page.waitForURL((url) => url.pathname === path)
}

export async function openAudit(page: Page) {
  const notice = page.getByRole('button', { name: '查看审计', exact: true })
  if (!(await page.getByRole('dialog').isVisible()) && (await notice.isVisible())) {
    await notice.click()
    await page.waitForURL((url) => url.pathname === '/organization/audit')
  } else {
    await openConsolePage(page, '/organization/audit')
  }
}
