import { useEffect, useRef } from 'react'

import { KeyloError, keyloClient } from './client'
import { useLocation } from './navigation'
import { cancelStepUp, protectedWrite } from './step-up'
import { useKeylo } from './store'

type OperationScope = {
  signal: AbortSignal
  check: () => void
  end: () => void
}

/** 离开页面或会话范围变化时停止结果查询，丢弃旧响应。 */
export function useOperationScope() {
  const version = useKeylo((state) => state.scopeVersion)
  const location = useLocation()
  const controllers = useRef(new Set<AbortController>())
  useEffect(() => {
    const active = controllers.current
    return () => {
      for (const controller of active) {
        controller.abort()
      }
      active.clear()
    }
  }, [version, location])
  return () => {
    const controller = new AbortController()
    const active = controllers.current
    const path = window.location.pathname
    active.add(controller)
    return {
      signal: controller.signal,
      check: () => {
        if (useKeylo.getState().scopeVersion !== version || window.location.pathname !== path) {
          controller.abort()
        }
        controller.signal.throwIfAborted()
      },
      end: () => active.delete(controller),
    }
  }
}

/** 复验期间关闭编辑浮层，离开页面时取消该次复验。 */
export async function scopedProtectedWrite<T>(
  scope: OperationScope,
  write: (proof?: string) => Promise<T>,
  onVerification: () => void,
) {
  const cancel = () => cancelStepUp()
  try {
    return await protectedWrite(async (proof) => {
      scope.check()
      try {
        const result = await write(proof)
        scope.check()
        return result
      } catch (error) {
        scope.check()
        if (
          error instanceof KeyloError &&
          error.status === 428 &&
          error.code === 'step_up_required'
        ) {
          onVerification()
          scope.signal.addEventListener('abort', cancel, { once: true })
        }
        throw error
      }
    })
  } finally {
    scope.signal.removeEventListener('abort', cancel)
  }
}

export function readScopedOperation(scope: OperationScope) {
  return async (id: string) => {
    scope.check()
    const result = await keyloClient.getOperation(id, scope.signal)
    scope.check()
    return result
  }
}
