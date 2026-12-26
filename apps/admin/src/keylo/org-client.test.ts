import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import { invitationRecipientSchema } from './contracts'

const bootstrap = {
  installation: 'ready',
  mode: 'standalone-admin',
  site_name: 'Keylo',
  modules: [],
  login_methods: ['password'],
  api_version: '1',
  csrf_token: 'csrf',
}
const etag = `"${'a'.repeat(64)}"`
const roles = {
  member_id: 'member',
  role_ids: ['role'],
  has_protected_roles: false,
  protected_roles: [],
}
const response = (data: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(data), { status, headers })

describe('成员角色 API', () => {
  it('读取和更新角色时传递强版本、操作 ID 和复验证明', async () => {
    const operationId = crypto.randomUUID()
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(bootstrap))
      .mockResolvedValueOnce(response(roles, 200, { ETag: etag }))
      .mockResolvedValueOnce(response(roles, 200, { ETag: etag }))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    expect(await client.getMemberRoles('org a', 'member')).toEqual({ data: roles, etag })
    expect(
      await client.replaceMemberRoles(
        'org a',
        'member',
        { role_ids: ['role'] },
        etag,
        operationId,
        'proof',
      ),
    ).toEqual({ data: roles, etag })
    expect(fetcher.mock.calls[1][0]).toBe('/api/v1/organizations/org%20a/members/member/roles')
    const init = fetcher.mock.calls[2][1]
    expect(init).toMatchObject({ method: 'PUT', body: '{"role_ids":["role"]}' })
    expect(Object.fromEntries(new Headers(init?.headers))).toMatchObject({
      'x-csrf-token': 'csrf',
      'if-match': etag,
      'idempotency-key': operationId,
      'x-step-up-proof': 'proof',
    })
  })

  it('拒绝弱版本、缺失版本和路径逃逸', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(roles, 200, { ETag: `W/${etag}` }))
    const client = new KeyloClient(fetcher)
    await expect(client.getMemberRoles('org', 'member')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(client.getMemberRoles('..', 'member')).rejects.toMatchObject({
      code: 'invalid_path',
    })
    await expect(client.listOrganizationMembers('a/b', {})).rejects.toMatchObject({
      code: 'invalid_path',
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

describe('组织列表与邀请 API', () => {
  it('分页和审计过滤使用原生字段，拒绝未知响应字段', async () => {
    const page = { items: [], pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 } }
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(page))
      .mockResolvedValueOnce(response({ ...page, extra: true }))
    const client = new KeyloClient(fetcher)
    expect(
      await client.listOrganizationAuditEvents('org', {
        page: 1,
        page_size: 20,
        operation_id: 'op-1234567890123',
        actor_id: 'a b',
        from: '2026-01-01T00:00:00Z',
      }),
    ).toEqual(page)
    const url = new URL(fetcher.mock.calls[0][0] as string, 'https://example.test')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      page: '1',
      page_size: '20',
      operation_id: 'op-1234567890123',
      actor_id: 'a b',
      from: '2026-01-01T00:00:00Z',
    })
    await expect(client.listOrganizationMembers('org', {})).rejects.toMatchObject({
      code: 'invalid_response',
    })
  })

  it('邀请和匿名接受按各自状态码与正文处理', async () => {
    const invitation = {
      id: 'i',
      recipient: 'a@example.test',
      expires_at: '2026-12-27T00:00:00Z',
      delivery_status: 'failed',
    }
    const accepted = { organization_id: 'org', member_id: 'm', user_id: 'u' }
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(bootstrap))
      .mockResolvedValueOnce(response(invitation, 201))
      .mockResolvedValueOnce(response(accepted, 201))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    expect(
      await client.inviteMember('org', { recipient: 'a@example.test' }, 'operation-12345678'),
    ).toEqual(invitation)
    const input = { invitation_credential: 'credential', username: 'user', password: 'Password1!' }
    expect(await client.acceptInvitation(input)).toEqual(accepted)
    expect(fetcher.mock.calls[2][0]).toBe('/api/v1/invitations/accept')
    expect(new Headers(fetcher.mock.calls[2][1]?.headers).has('Idempotency-Key')).toBe(false)
  })
})

describe('组织请求边界', () => {
  it('接受合法 ASCII 收件人并拒绝无效地址', () => {
    expect(invitationRecipientSchema.safeParse("a!#$%&'*+/=?^_`{|}~-@example.test").success).toBe(
      true,
    )
    for (const recipient of [
      'a@localhost',
      'é@example.test',
      '.a@example.test',
      'a.@example.test',
      'a..b@example.test',
      `${'a'.repeat(65)}@example.test`,
    ]) {
      expect(invitationRecipientSchema.safeParse(recipient).success).toBe(false)
    }
  })

  it('拒绝其他成员或组织的响应，以及非法操作 ID', async () => {
    const event = {
      id: 'e',
      organization_id: 'other',
      actor_id: 'u',
      action: 'a',
      target_type: 'member',
      target_id: 'm',
      result: 'success',
      occurred_at: '2026-01-01T00:00:00Z',
      request_id: 'r',
      operation_id: 'operation-12345678',
    }
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(roles, 200, { ETag: etag }))
      .mockResolvedValueOnce(
        response({
          items: [event],
          pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
        }),
      )
    const client = new KeyloClient(fetcher)
    await expect(client.getMemberRoles('org', 'different')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(client.listOrganizationAuditEvents('org', {})).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(
      client.inviteMember('org', { recipient: 'a@example.test' }, 'bad'),
    ).rejects.toMatchObject({ code: 'invalid_operation_id' })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('取消组织读取时不发送请求', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = new KeyloClient(fetcher)
    const controller = new AbortController()
    controller.abort()
    await expect(
      client.listOrganizationMembers('org', {}, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetcher).not.toHaveBeenCalled()
  })
})
