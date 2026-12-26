import { describe, expect, it, vi } from 'vitest'

import { KeyloClient, KeyloError, withStepUp } from './client'

const bootstrap = {
  installation: 'ready',
  mode: 'standalone-admin',
  site_name: 'Keylo Console',
  modules: [],
  login_methods: ['password'],
  api_version: '1',
  csrf_token: 'pre-token',
}
const session = {
  user: { id: 'u1', name: 'Admin' },
  organizations: [{ id: 'o1', name: 'Org' }],
  active_organization_id: 'o1',
  permissions: ['organization.members.read'],
  platform_permissions: [],
  csrf_token: 'session-token',
}
const response = (value: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(value), { status, headers })

describe('Keylo 会话接口', () => {
  it('使用原生字段、同源 Cookie 和轮换后的防伪令牌', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(bootstrap))
      .mockResolvedValueOnce(response(session))
      .mockResolvedValueOnce(response({ ...session, csrf_token: 'next-token' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    await client.login({ username: 'admin', password: 'secret' })
    await client.selectOrganization('o1')
    await client.logout()
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/bootstrap',
      '/api/v1/session',
      '/api/v1/session/organization',
      '/api/v1/session',
    ])
    expect(fetcher.mock.calls[1][1]).toMatchObject({ credentials: 'same-origin', method: 'POST' })
    expect(new Headers(fetcher.mock.calls[1][1]?.headers).get('X-CSRF-Token')).toBe('pre-token')
    expect(new Headers(fetcher.mock.calls[3][1]?.headers).get('X-CSRF-Token')).toBe('next-token')
  })

  it('登录验证期间不创建会话，拒绝错误版本及格式', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(bootstrap))
      .mockResolvedValueOnce(response({ verification_id: 'v1', method: 'totp' }, 202))
      .mockResolvedValueOnce(response({ ...bootstrap, api_version: '2' }))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    expect(await client.login({ username: 'admin', password: 'secret' })).toEqual({
      kind: 'verification',
      verification_id: 'v1',
      method: 'totp',
    })
    await expect(client.bootstrap()).rejects.toMatchObject({ code: 'invalid_response' })
  })

  it('保留字段问题、请求标识和等待时间', async () => {
    const client = new KeyloClient(
      vi.fn<typeof fetch>().mockResolvedValue(
        response(
          {
            code: 'rate_limited',
            message: 'wait',
            request_id: 'r1',
            issues: [{ path: ['username'], code: 'invalid', message: 'invalid' }],
          },
          429,
          { 'Retry-After': '30' },
        ),
      ),
    )
    await expect(client.bootstrap()).rejects.toMatchObject({
      status: 429,
      request_id: 'r1',
      retryAfter: 30,
      issues: [{ path: ['username'] }],
    })
  })

  it('复验后只重试一次，保留原操作参数', async () => {
    const write = vi
      .fn<(proof?: string) => Promise<string>>()
      .mockRejectedValueOnce(
        new KeyloError(428, {
          code: 'step_up_required',
          message: '',
          request_id: 'r',
          verification_id: 'v1',
        }),
      )
      .mockResolvedValueOnce('done')
    const verify = vi.fn<(id: string) => Promise<string>>().mockResolvedValue('proof')
    expect(await withStepUp(write, verify)).toBe('done')
    expect(verify).toHaveBeenCalledWith('v1')
    expect(write.mock.calls).toEqual([[undefined], ['proof']])
  })
})
