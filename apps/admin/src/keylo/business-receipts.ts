import { create } from 'zustand'

import { type BusinessScope } from './business-access'
import { type BusinessResource } from './business-write'
import { KeyloError } from './client'
import { type Session } from './contracts'
import { useKeylo } from './store'

export type PendingReceipt = {
  id: string
  reason: 'unknown' | 'processing' | 'not_found' | 'expired' | 'rate_limited'
  retryAfter?: number
}

export class ReceiptAccessError extends Error {
  constructor(readonly failure: KeyloError) {
    super('无法核验操作回执')
  }
}

/** 回执读取被拒绝时保留原操作，等待权限恢复后继续查询。 */
export function protectedReceiptRead<T>(read: (id: string) => Promise<T>) {
  return async (id: string) => {
    try {
      return await read(id)
    } catch (error) {
      if (error instanceof KeyloError && (error.status === 401 || error.status === 403)) {
        throw new ReceiptAccessError(error)
      }
      throw error
    }
  }
}

/** 回执属于登录主体。当前组织和权限由 receiptKey 单独检查。 */
export function receiptOwner(session?: Session) {
  if (!session) {
    return ''
  }
  return session.user.id
}

export function receiptKey(
  session: Session | undefined,
  scope: BusinessScope,
  resource: BusinessResource,
) {
  if (!session) {
    return undefined
  }
  const prefix = scope.type === 'platform' ? 'platform' : 'organization'
  const permissions = scope.type === 'platform' ? session.platform_permissions : session.permissions
  if (scope.type === 'organization') {
    if (
      scope.organizationId !== session.active_organization_id ||
      !session.organizations.some((org) => org.id === scope.organizationId)
    ) {
      return undefined
    }
    const allowed = (() => {
      const has = (permission: Session['permissions'][number]) =>
        session.permissions.includes(permission)
      switch (resource) {
        case 'files':
          return has('organization.files.read') && has('organization.files.write')
        case 'jobs':
          return has('organization.dictionaries.export') || has('organization.dictionaries.import')
        case 'approvals':
          return has('organization.announcements.read')
        case 'approval-workflow':
          return has('organization.approvals.manage')
        default:
          return undefined
      }
    })()
    if (allowed !== undefined) {
      return allowed ? JSON.stringify([scope.type, scope.organizationId, resource]) : undefined
    }
  } else if (['files', 'jobs', 'approvals', 'approval-workflow'].includes(resource)) {
    return undefined
  }
  if (
    (scope.type === 'organization' &&
      (scope.organizationId !== session.active_organization_id ||
        !session.organizations.some((org) => org.id === scope.organizationId))) ||
    !permissions.some((permission) => permission === `${prefix}.${resource}.read`) ||
    !permissions.some(
      (permission) =>
        permission === `${prefix}.${resource}.write` ||
        (resource === 'announcements' && permission === `${prefix}.${resource}.publish`),
    )
  ) {
    return undefined
  }
  return JSON.stringify([
    scope.type,
    scope.type === 'organization' ? scope.organizationId : '',
    resource,
  ])
}

type ReceiptState = {
  receipts: Record<string, PendingReceipt>
  put: (key: string, receipt: PendingReceipt) => void
  remove: (key: string) => void
  clear: () => void
}

export const useBusinessReceipts = create<ReceiptState>((set) => ({
  receipts: {},
  put: (key, receipt) => set((state) => ({ receipts: { ...state.receipts, [key]: receipt } })),
  remove: (key) =>
    set((state) => {
      const receipts = { ...state.receipts }
      delete receipts[key]
      return { receipts }
    }),
  clear: () => set({ receipts: {} }),
}))

/** 恢复页面可能没有原表单回调。完成后清理回执并按需关闭编辑器。 */
export function finishBusinessReceipt(key: string, action?: () => void) {
  useBusinessReceipts.getState().remove(key)
  action?.()
}

// 登录失效时暂时隐藏回执。主动退出或换账号时清除，重新登录同一账号可继续查询。
let owner = receiptOwner(useKeylo.getState().session)
useKeylo.subscribe((next, previous) => {
  const nextOwner = receiptOwner(next.session)
  if ((!nextOwner && previous.transitioning) || (nextOwner && owner && nextOwner !== owner)) {
    useBusinessReceipts.getState().clear()
    owner = ''
  }
  if (nextOwner) {
    owner = nextOwner
  }
})
