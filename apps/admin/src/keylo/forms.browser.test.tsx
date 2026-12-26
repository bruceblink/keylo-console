import '@/styles/index.css'

import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { SetupPage } from './setup'
import { SignInPage } from './sign-in'

function render(element: React.ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(element)
  onTestFinished(() => {
    root.unmount()
    host.remove()
  })
}

test('初始化必填提示在离开空字段后保留，输入有效值后清除', async () => {
  render(<SetupPage />)
  await page.getByRole('button', { name: '下一步' }).click()
  const credential = page.getByLabelText('初始化凭据')
  const organization = page.getByRole('textbox', { name: '组织名称' })
  await expect.element(credential).toHaveAttribute('aria-invalid', 'true')
  await expect.element(organization).toHaveAttribute('aria-invalid', 'true')
  await userEvent.tab()
  await userEvent.tab()
  await expect.element(credential).toHaveAttribute('aria-invalid', 'true')
  await expect.element(organization).toHaveAttribute('aria-invalid', 'true')
  await organization.fill('Test organization')
  await expect.element(organization).toHaveAttribute('aria-invalid', 'false')
})

test('登录必填提示在离开空字段后保留', async () => {
  render(<SignInPage available retry={() => undefined} />)
  await page.getByRole('button', { name: '登录' }).click()
  const username = page.getByRole('textbox', { name: '用户名' })
  const password = page.getByLabelText('密码')
  await userEvent.tab()
  await userEvent.tab()
  await expect.element(username).toHaveAttribute('aria-invalid', 'true')
  await expect.element(password).toHaveAttribute('aria-invalid', 'true')
  await username.fill('admin')
  await expect.element(username).toHaveAttribute('aria-invalid', 'false')
})

test('登录密码可显示和隐藏，并保留输入值', async () => {
  render(<SignInPage available retry={() => undefined} />)
  const password = page.getByLabelText('密码')
  await password.fill('Example9!')
  await expect.element(password).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: '显示密码' }).click()
  await expect.element(password).toHaveAttribute('type', 'text')
  await expect.element(password).toHaveValue('Example9!')
  await page.getByRole('button', { name: '隐藏密码' }).click()
  await expect.element(password).toHaveAttribute('type', 'password')
})

test('安装凭据保持掩码，管理员密码可显示和隐藏', async () => {
  render(<SetupPage />)
  const credential = page.getByLabelText('初始化凭据')
  await credential.fill('example-credential')
  await expect.element(credential).toHaveAttribute('type', 'password')
  await page.getByRole('textbox', { name: '组织名称' }).fill('Example')
  await page.getByRole('button', { name: '下一步' }).click()
  const username = page.getByLabelText('管理员用户名')
  const password = page.getByLabelText('管理员密码')
  await userEvent.keyboard('admin-test')
  await userEvent.tab()
  await userEvent.keyboard('Example9!')
  await expect.element(username).toHaveValue('admin-test')
  await expect.element(password).toHaveValue('Example9!')
  await page.getByRole('button', { name: '显示密码' }).click()
  await expect.element(password).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: '隐藏密码' }).click()
  await expect.element(password).toHaveAttribute('type', 'password')
})
