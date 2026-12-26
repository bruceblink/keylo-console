import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import {
  organizationFileUploadSchema,
  organizationJobSchema,
  organizationApprovalDecisionSchema,
} from './phase05-contracts'

const etag = `"${'a'.repeat(64)}"`
const operation = '0195b4e2-0000-7000-8000-000000000001'
const fileId = '00000000-0000-4000-8000-000000000001'
const bootstrap = {
  installation: 'ready',
  mode: 'standalone-admin',
  site_name: 'Keylo',
  modules: [],
  login_methods: ['password'],
  api_version: '1',
  csrf_token: 'csrf',
}
const file = {
  id: fileId,
  name: '示例.csv',
  media_type: 'text/csv',
  size_bytes: 4,
  status: 'ready',
  created_at: '2026-12-26T12:00:00Z',
}
const json = (value: unknown, status = 200, headers?: HeadersInit) =>
  Response.json(value, { status, headers })

describe('阶段 05 文件和审批接口边界', () => {
  it('校验上传内容、文件类型和审批意见', () => {
    const upload = { name: '示例.csv', media_type: 'text/csv', content_base64: 'YSxiCg==' }
    expect(organizationFileUploadSchema.safeParse(upload).success).toBe(true)
    for (const patch of [
      { name: '../示例.csv' },
      { media_type: 'text/plain' },
      { content_base64: '%%%%' },
      { content_base64: 'AA==' },
      { content_base64: '/w==' },
    ]) {
      expect(organizationFileUploadSchema.safeParse({ ...upload, ...patch }).success).toBe(false)
    }
    expect(organizationApprovalDecisionSchema.safeParse({ decision: 'reject' }).success).toBe(false)
    expect(
      organizationApprovalDecisionSchema.safeParse({ decision: 'reject', comment: '原因' }).success,
    ).toBe(true)
    expect(
      organizationApprovalDecisionSchema.safeParse({ decision: 'approve', comment: 'a\nb' })
        .success,
    ).toBe(false)
  })

  it('拒绝缺少文件或版本的成功导入任务', () => {
    const job = {
      id: fileId,
      kind: 'dictionary_csv_import',
      dictionary_code: 'ticket_type',
      status: 'succeeded',
      attempt_count: 1,
      created_at: file.created_at,
      updated_at: file.created_at,
    }
    expect(organizationJobSchema.safeParse(job).success).toBe(false)
    expect(
      organizationJobSchema.safeParse({ ...job, file_id: fileId, applied_version: 1 }).success,
    ).toBe(true)
    expect(
      organizationJobSchema.safeParse({
        ...job,
        file_id: fileId,
        applied_version: 1,
        status: 'running',
      }).success,
    ).toBe(false)
  })

  it('下载原始字节并校验附件头，拒绝不安全文件名', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(bootstrap))
      .mockResolvedValueOnce(
        new Response('a,b\n', {
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Disposition': "attachment; filename*=UTF-8''%E7%A4%BA%E4%BE%8B.csv",
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        }),
      )
      .mockResolvedValueOnce(
        new Response('x', {
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Disposition': "attachment; filename*=UTF-8''..%2Fbad.csv",
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        }),
      )
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    const result = await client.downloadOrganizationFile('org', fileId)
    expect(result.filename).toBe('示例.csv')
    expect(await result.blob.text()).toBe('a,b\n')
    expect(fetcher.mock.calls[1]?.[0]).toBe(`/api/v1/organizations/org/files/${fileId}/content`)
    expect(fetcher.mock.calls[1]?.[1]).toMatchObject({
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    })
    await expect(client.downloadOrganizationFile('org', fileId)).rejects.toMatchObject({
      code: 'invalid_response',
    })
  })

  it('写入拒绝非法版本和输入，合法上传不发送 If-Match', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(bootstrap))
      .mockResolvedValueOnce(json(file, 201))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    await expect(
      client.publishAnnouncementApprovalWorkflow('org', 'W/"bad"', operation),
    ).rejects.toMatchObject({ code: 'invalid_etag' })
    await expect(
      client.createOrganizationFile(
        'org',
        { name: 'x.csv', media_type: 'text/csv', content_base64: 'AA==' },
        operation,
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      client.createOrganizationFile(
        'org',
        { name: file.name, media_type: 'text/csv', content_base64: 'YSxiCg==' },
        operation,
        'proof',
      ),
    ).resolves.toEqual(file)
    const headers = new Headers(fetcher.mock.calls[1]?.[1]?.headers)
    expect(headers.get('If-Match')).toBeNull()
    expect(headers.get('Idempotency-Key')).toBe(operation)
    expect(headers.get('X-Step-Up-Proof')).toBe('proof')
    expect(etag).toMatch(/^"[0-9a-f]{64}"$/)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('下载支持中断和超时，并在发送前拒绝非法资源 ID', async () => {
    vi.useFakeTimers()
    try {
      const fetcher = vi.fn<typeof fetch>(
        (_, init) =>
          new Promise((_, reject) => {
            const signal = init?.signal
            signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
          }),
      )
      const client = new KeyloClient(fetcher)
      await expect(client.downloadOrganizationFile('org', '../bad')).rejects.toMatchObject({
        code: 'invalid_input',
      })
      expect(fetcher).not.toHaveBeenCalled()
      const controller = new AbortController()
      const pending = client.downloadOrganizationFile('org', fileId, controller.signal)
      controller.abort('已离开页面')
      await expect(pending).rejects.toBe('已离开页面')
      const timed = client
        .downloadOrganizationJobResult('org', fileId)
        .catch((error: unknown) => error)
      await vi.advanceTimersByTimeAsync(45000)
      expect(await timed).toMatchObject({ code: 'timeout' })
      expect(fetcher).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('拒绝其他资源、错误状态码及缺失的强版本', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ ...file, id: '00000000-0000-4000-8000-000000000002' }))
      .mockResolvedValueOnce(json(file, 201))
      .mockResolvedValueOnce(json({ revision: 0 }, 200, { ETag: 'W/"weak"' }))
    const client = new KeyloClient(fetcher)
    await expect(client.getOrganizationFile('org', fileId)).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(client.getOrganizationFile('org', fileId)).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(client.getAnnouncementApprovalWorkflow('org')).rejects.toMatchObject({
      code: 'invalid_response',
    })
  })
})
