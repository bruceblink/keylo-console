import { expect, test as setup } from '@playwright/test'

import { installMockApi } from './fixtures/mock-api'

const ADMIN_AUTH_FILE = 'e2e/.auth/admin.json'

setup('使用开发测试超管账号登录并保存 storageState', async ({ page }) => {
  await installMockApi(page, 'admin')

  await page.goto('/sign-in')
  const signIn = page.getByRole('heading', { name: '登录控制台' })
  await expect(signIn).toBeVisible()
  await expect(page.getByText('登录时可能需要安全验证')).toBeVisible()
  await expect(page.getByText(/Cap\.js|人机校验保护/)).toHaveCount(0)

  await page.getByRole('button', { name: /^admin\b/ }).click()
  await page.getByRole('button', { name: '登录', exact: true }).click()

  await page.waitForURL(/\/(ai-agent|dashboard)$/)
  // 冷启动时路由先更新地址，首页模块就绪后才卸载登录页。
  await expect(signIn).toBeHidden({ timeout: 15_000 })
  if (new URL(page.url()).pathname === '/ai-agent') {
    await expect(page.locator('[data-ai-mode="home"]')).toBeVisible()
  } else {
    await expect(page.getByRole('button', { name: '近 30 天' })).toBeVisible()
  }
  await expect(page.getByRole('button', { name: /@admin$/ })).toBeVisible()

  await page.context().storageState({ path: ADMIN_AUTH_FILE })
})

for (const width of [320, 390]) {
  setup(`登录页在 ${width}px 下保持密码标签和帮助说明间距`, async ({ page }) => {
    setup.skip(Boolean(process.env.E2E_BASE_URL), '仅使用本地模拟登录页')
    await page.setViewportSize({ width, height: 844 })
    await installMockApi(page)
    await page.goto('/sign-in')

    async function checkSpacing(label: string, help: string, sameLine: boolean) {
      const labelBox = await page.getByText(label, { exact: true }).boundingBox()
      const helpBox = await page.getByText(help, { exact: true }).boundingBox()
      expect(labelBox).not.toBeNull()
      expect(helpBox).not.toBeNull()
      if (!labelBox || !helpBox) {
        return
      }
      if (sameLine || helpBox.y < labelBox.y + labelBox.height) {
        expect(helpBox.x - (labelBox.x + labelBox.width)).toBeGreaterThanOrEqual(8)
      } else {
        expect(helpBox.y - (labelBox.y + labelBox.height)).toBeGreaterThanOrEqual(3)
      }
    }

    await checkSpacing('密码', '忘记密码请联系管理员', true)
    await page.getByRole('button', { name: '切换语言' }).click()
    await page.getByRole('menuitem', { name: 'English' }).click()
    await expect(
      page.getByText('You may need to complete a security check when signing in.'),
    ).toBeVisible()
    await expect(page.getByText(/Cap\.js|bot verification/i)).toHaveCount(0)
    await checkSpacing('Password', 'Forgot your password? Contact your admin.', false)
  })
}
