import { expect, it, vi } from 'vitest'

import { KeyloError } from './client'
import { type Bootstrap } from './contracts'
import { installAndCheck, safeReturn } from './recovery'

const input = {
  installation_credential: 'secret',
  organization_name: 'Org',
  administrator: { username: 'admin', password: 'secret' },
}
const bootstrap: Bootstrap = {
  installation: 'ready',
  mode: 'standalone-admin',
  site_name: 'Keylo Console',
  modules: [],
  login_methods: ['password'],
  api_version: '1',
  csrf_token: 'pre-token',
}

it('安装结果未知时只读取入口，不重复写入', async () => {
  const client = {
    install: vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValue(new KeyloError(0, { code: 'timeout', message: '', request_id: '' })),
    bootstrap: vi.fn<() => Promise<Bootstrap>>().mockResolvedValue(bootstrap),
  }
  expect(await installAndCheck(client, input)).toEqual({
    kind: 'checked',
    bootstrap,
  })
  expect(client.install).toHaveBeenCalledTimes(1)
  expect(client.bootstrap).toHaveBeenCalledTimes(1)
})

it('入口无法确认时禁止自动重试', async () => {
  const client = {
    install: vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValue({ organization_id: 'o', administrator_id: 'u' }),
    bootstrap: vi.fn<() => Promise<Bootstrap>>().mockRejectedValue(new Error('offline')),
  }
  await expect(installAndCheck(client, input)).rejects.toMatchObject({
    code: 'installation_unknown',
  })
  expect(client.install).toHaveBeenCalledTimes(1)
})

it('只允许返回已实现的站内页面', () => {
  expect(safeReturn('/setup/account')).toBe('/setup/account')
  for (const value of ['//evil.test', '/\\evil.test', '/unknown', '/sign-in', '/setup?next=evil']) {
    expect(safeReturn(value)).toBe('/setup/admin')
  }
})
