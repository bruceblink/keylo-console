import { describe, expect, it, vi } from 'vitest'

import { KeyloError } from './client'
import type { OperationReceipt } from './contracts'
import { createOperationId, executeOperation, recoverOperation } from './operation'

const id = 'operation-12345678'
const error = (status: number, code: string) =>
  new KeyloError(status, { code, message: '', request_id: '' })
const completed = {
  operation_id: id,
  status: 'completed' as const,
  resource_id: 'invite',
  audit_event_id: 'audit',
  delivery_status: 'failed' as const,
}
type Read = (id: string, signal?: AbortSignal) => Promise<OperationReceipt>
type Write = () => Promise<unknown>

describe('操作结果恢复', () => {
  it('生成可用的唯一操作 ID，写入成功时不查询', async () => {
    expect(createOperationId()).toMatch(/^[A-Za-z0-9_-]{16,64}$/)
    expect(createOperationId()).not.toBe(createOperationId())
    const read = vi.fn<Read>()
    expect(await executeOperation(id, async () => 'ok', read)).toEqual({
      status: 'written',
      data: 'ok',
    })
    expect(read).not.toHaveBeenCalled()
  })

  it('结果未知时仅按原 ID 有界查询，不重复写入，保留交付状态', async () => {
    const write = vi.fn<Write>().mockRejectedValue(error(0, 'timeout'))
    const read = vi
      .fn<Read>()
      .mockResolvedValueOnce({ operation_id: id, status: 'processing' })
      .mockResolvedValueOnce(completed)
    expect(await executeOperation(id, write, read, { delayMs: 0 })).toEqual({
      status: 'completed',
      operation: completed,
    })
    expect(write).toHaveBeenCalledTimes(1)
    expect(read.mock.calls.map(([key]) => key)).toEqual([id, id])
  })

  it.each([401, 403, 409, 412, 428, 429])('明确的 %i 写入失败不查询或重放', async (status) => {
    const failure = error(status, 'failure')
    const read = vi.fn<Read>()
    await expect(
      executeOperation(
        id,
        async () => {
          throw failure
        },
        read,
      ),
    ).rejects.toBe(failure)
    expect(read).not.toHaveBeenCalled()
  })

  it.each([error(0, 'invalid_response'), error(503, 'unavailable')])(
    '处理未知写入结果和不存在的回执',
    async (failure) => {
      const read = vi.fn<Read>().mockRejectedValue(error(404, 'not_found'))
      expect(
        await executeOperation(
          id,
          async () => {
            throw failure
          },
          read,
        ),
      ).toEqual({ status: 'unavailable', operation_id: id, reason: 'not_found' })
      expect(read).toHaveBeenCalledTimes(1)
    },
  )

  it('处理已过期的回执', async () => {
    const read = vi.fn<Read>().mockRejectedValue(error(410, 'expired'))
    expect(await recoverOperation(id, read, { delayMs: 0 })).toEqual({
      status: 'unavailable',
      operation_id: id,
      reason: 'expired',
    })
    expect(read).toHaveBeenCalledTimes(1)
  })
})

describe('操作回执限制', () => {
  it('回执查询限流时保留原操作 ID 和等待时间，不继续轮询或重写', async () => {
    const write = vi.fn<Write>().mockRejectedValue(error(503, 'unavailable'))
    const read = vi
      .fn<Read>()
      .mockRejectedValue(
        new KeyloError(429, { code: 'rate_limited', message: '', request_id: 'r' }, 12),
      )
    expect(await executeOperation(id, write, read, { delayMs: 0 })).toEqual({
      status: 'rate_limited',
      operation_id: id,
      retryAfter: 12,
    })
    expect(write).toHaveBeenCalledTimes(1)
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('回执不可见时保留原操作 ID，不把它视为未执行', async () => {
    const read = vi.fn<Read>().mockRejectedValue(error(404, 'not_found'))
    expect(await recoverOperation(id, read, { delayMs: 0 })).toEqual({
      status: 'unavailable',
      operation_id: id,
      reason: 'not_found',
    })
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('核对回执 ID，限制处理次数并保留失败回执', async () => {
    const wrong = vi
      .fn<Read>()
      .mockResolvedValue({ ...completed, operation_id: 'different-operation' })
    expect(await recoverOperation(id, wrong, { maxAttempts: 2, delayMs: 0 })).toEqual({
      status: 'unavailable',
      operation_id: id,
      reason: 'unknown',
    })
    expect(wrong).toHaveBeenCalledTimes(2)
    const processing = vi.fn<Read>().mockResolvedValue({ operation_id: id, status: 'processing' })
    expect(await recoverOperation(id, processing, { maxAttempts: 2, delayMs: 0 })).toEqual({
      status: 'processing',
      operation_id: id,
    })
    expect(processing).toHaveBeenCalledTimes(2)
    const failed = {
      operation_id: id,
      status: 'failed' as const,
      error: { code: 'last_admin', message: '', request_id: 'r' },
    }
    expect(await recoverOperation(id, async () => failed)).toEqual({
      status: 'failed',
      operation: failed,
    })
  })

  it('权限撤销时抛出错误，作用域取消后不再查询或写入', async () => {
    const denied = error(403, 'permission_denied')
    await expect(
      recoverOperation(id, async () => {
        throw denied
      }),
    ).rejects.toBe(denied)
    const controller = new AbortController()
    controller.abort()
    const write = vi.fn<Write>()
    const read = vi.fn<Read>()
    await expect(
      executeOperation(id, write, read, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(write).not.toHaveBeenCalled()
    expect(read).not.toHaveBeenCalled()
  })
})
