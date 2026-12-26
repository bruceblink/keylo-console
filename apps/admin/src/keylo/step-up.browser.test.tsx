import '@/styles/index.css'

import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import { cancelStepUp, protectedWrite, StepUpDialog } from './step-up'
import { useKeylo } from './store'

function mountDialog() {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(<StepUpDialog />)
  onTestFinished(() => {
    cancelStepUp()
    root.unmount()
    host.remove()
    vi.restoreAllMocks()
  })
}

function required() {
  return new KeyloError(428, {
    code: 'step_up_required',
    message: '',
    request_id: 'r1',
    verification_id: 'v1',
  })
}

test('复验成功后只用原请求重试一次', async () => {
  mountDialog()
  const verify = vi.spyOn(keyloClient, 'stepUp').mockResolvedValue('proof')
  const write = vi
    .fn<(proof?: string) => Promise<string>>()
    .mockRejectedValueOnce(required())
    .mockResolvedValueOnce('done')
  const result = protectedWrite(write)
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: '验证码' }).fill('012345')
  await dialog.getByRole('button', { name: '完成验证' }).click()
  expect(await result).toBe('done')
  expect(verify).toHaveBeenCalledWith('v1', '012345')
  expect(write.mock.calls).toEqual([[undefined], ['proof']])
})

test('取消复验后不重试写入', async () => {
  mountDialog()
  const write = vi.fn<(proof?: string) => Promise<string>>().mockRejectedValue(required())
  const result = protectedWrite(write).catch((error: unknown) => error)
  await page.getByRole('dialog').getByRole('button', { name: '取消' }).click()
  expect(await result).toMatchObject({ code: 'step_up_cancelled' })
  expect(write).toHaveBeenCalledTimes(1)
})

test('验证码错误时保留复验窗口且不重试写入', async () => {
  mountDialog()
  vi.spyOn(keyloClient, 'stepUp')
    .mockRejectedValueOnce(
      new KeyloError(401, {
        code: 'invalid_credentials',
        message: '',
        request_id: 'r2',
      }),
    )
    .mockResolvedValueOnce('proof')
  const write = vi
    .fn<(proof?: string) => Promise<string>>()
    .mockRejectedValueOnce(required())
    .mockResolvedValueOnce('done')
  const result = protectedWrite(write)
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: '验证码' }).fill('012345')
  await dialog.getByRole('button', { name: '完成验证' }).click()
  await expect.element(dialog.getByRole('alert')).toBeVisible()
  expect(write).toHaveBeenCalledTimes(1)
  await dialog.getByRole('textbox', { name: '验证码' }).fill('012346')
  await dialog.getByRole('button', { name: '完成验证' }).click()
  expect(await result).toBe('done')
  expect(write).toHaveBeenCalledTimes(2)
})

test('复验请求过期后关闭窗口，保留写入且等待用户重新确认', async () => {
  mountDialog()
  const session = {
    user: { id: 'user-one', name: 'Example' },
    organizations: [{ id: 'org-one', name: 'Example' }],
    active_organization_id: 'org-one',
    permissions: ['organization.members.roles.write' as const],
    platform_permissions: [],
    csrf_token: 'test',
  }
  useKeylo.getState().setSession(session)
  onTestFinished(() => useKeylo.getState().setSession(undefined))
  vi.spyOn(keyloClient, 'session').mockResolvedValue(session)
  vi.spyOn(keyloClient, 'stepUp').mockRejectedValue(
    new KeyloError(401, { code: 'unauthenticated', message: '', request_id: 'r3' }),
  )
  const write = vi.fn<(proof?: string) => Promise<string>>().mockRejectedValue(required())
  const result = protectedWrite(write).catch((error: unknown) => error)
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: '验证码' }).fill('012345')
  await dialog.getByRole('button', { name: '完成验证' }).click()
  expect(await result).toMatchObject({ code: 'step_up_expired' })
  await expect.element(dialog).not.toBeInTheDocument()
  expect(write).toHaveBeenCalledTimes(1)
})
