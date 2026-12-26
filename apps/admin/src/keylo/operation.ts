import { KeyloError } from './client'
import type { OperationCompleted, OperationFailed, OperationReceipt } from './contracts'

export type OperationRecovery =
  | { status: 'completed'; operation: OperationCompleted }
  | { status: 'failed'; operation: OperationFailed }
  | { status: 'processing'; operation_id: string }
  | { status: 'rate_limited'; operation_id: string; retryAfter?: number }
  | { status: 'unavailable'; operation_id: string; reason: 'not_found' | 'expired' | 'unknown' }

type ReadOperation = (id: string, signal?: AbortSignal) => Promise<OperationReceipt>
type RecoveryOptions = { signal?: AbortSignal; maxAttempts?: number; delayMs?: number }

/** 每次新写入生成一个 ID。同一次复验和恢复始终使用该 ID。 */
export function createOperationId() {
  return crypto.randomUUID()
}

function uncertain(error: unknown) {
  return (
    error instanceof KeyloError &&
    (error.status >= 500 ||
      (error.status === 0 && ['timeout', 'network_error', 'invalid_response'].includes(error.code)))
  )
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', abort, { once: true })
  })
}

/** 只读取原操作回执。不可见、过期和无法核实时交由用户处理。 */
export async function recoverOperation(
  id: string,
  read: ReadOperation,
  { signal, maxAttempts = 3, delayMs = 500 }: RecoveryOptions = {},
): Promise<OperationRecovery> {
  const attempts = Math.max(1, Math.min(5, Math.floor(maxAttempts) || 1))
  async function poll(remaining: number): Promise<OperationRecovery> {
    signal?.throwIfAborted()
    try {
      const operation = await read(id, signal)
      signal?.throwIfAborted()
      if (operation.operation_id === id) {
        switch (operation.status) {
          case 'completed':
            return { status: 'completed', operation }
          case 'failed':
            return { status: 'failed', operation }
          case 'processing':
            if (remaining === 1) {
              return { status: 'processing', operation_id: id }
            }
            break
        }
      }
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof KeyloError && error.status === 404) {
        return { status: 'unavailable', operation_id: id, reason: 'not_found' }
      }
      if (error instanceof KeyloError && error.status === 410) {
        return { status: 'unavailable', operation_id: id, reason: 'expired' }
      }
      if (error instanceof KeyloError && error.status === 429) {
        return { status: 'rate_limited', operation_id: id, retryAfter: error.retryAfter }
      }
      if (!uncertain(error)) {
        throw error
      }
    }
    if (remaining === 1) {
      return { status: 'unavailable', operation_id: id, reason: 'unknown' }
    }
    await wait(Math.max(0, Math.min(5000, delayMs)), signal)
    return poll(remaining - 1)
  }
  return poll(attempts)
}

/** 写入只调用一次。结果未知时查询回执，权限错误直接交给调用方。 */
export async function executeOperation<T>(
  id: string,
  write: () => Promise<T>,
  read: ReadOperation,
  options: RecoveryOptions = {},
): Promise<{ status: 'written'; data: T } | OperationRecovery> {
  options.signal?.throwIfAborted()
  try {
    const data = await write()
    options.signal?.throwIfAborted()
    return { status: 'written', data }
  } catch (error) {
    options.signal?.throwIfAborted()
    if (!uncertain(error)) {
      throw error
    }
    return recoverOperation(id, read, options)
  }
}
