import { afterEach, describe, expect, it } from 'vitest'

import {
  finishBusinessReceipt,
  protectedReceiptRead,
  ReceiptAccessError,
  receiptKey,
  receiptOwner,
  useBusinessReceipts,
} from './business-receipts'
import { KeyloError } from './client'
import { type Session } from './contracts'
import { executeOperation } from './operation'
import { useKeylo } from './store'

const session: Session = {
  user: { id: 'user-a', name: 'Test user' },
  organizations: [
    { id: 'org-a', name: 'A' },
    { id: 'org-b', name: 'B' },
  ],
  active_organization_id: 'org-a',
  permissions: ['organization.dictionaries.read', 'organization.dictionaries.write'],
  platform_permissions: ['platform.announcements.read', 'platform.announcements.publish'],
  csrf_token: 'synthetic',
}
const scope = { type: 'organization', organizationId: 'org-a' } as const
const receipt = { id: 'operation_123456789', reason: 'unknown' } as const

afterEach(() => {
  useKeylo.setState({ session: undefined, transitioning: true })
  useKeylo.setState({ transitioning: false })
  useBusinessReceipts.getState().clear()
})

describe('业务回执的页面范围', () => {
  it('阶段 05 回执按当前组织和各项写入权限分开保存', () => {
    const allowed: Session = {
      ...session,
      permissions: [
        'organization.files.read',
        'organization.files.write',
        'organization.dictionaries.read',
        'organization.dictionaries.export',
        'organization.announcements.read',
        'organization.announcements.publish',
        'organization.approvals.manage',
      ],
    }
    for (const resource of ['files', 'jobs', 'approvals', 'approval-workflow'] as const) {
      expect(receiptKey(allowed, scope, resource)).toBeDefined()
      expect(receiptKey(allowed, { type: 'platform' }, resource)).toBeUndefined()
      expect(
        receiptKey(allowed, { type: 'organization', organizationId: 'org-b' }, resource),
      ).toBeUndefined()
      expect(receiptKey({ ...allowed, permissions: [] }, scope, resource)).toBeUndefined()
    }
    expect(
      receiptKey({ ...allowed, permissions: ['organization.dictionaries.import'] }, scope, 'jobs'),
    ).toBeDefined()
    expect(
      receiptKey(
        { ...allowed, permissions: ['organization.announcements.read'] },
        scope,
        'approvals',
      ),
    ).toBeDefined()
    expect(receiptKey(allowed, scope, 'files')).not.toBe(receiptKey(allowed, scope, 'jobs'))
  })

  it('离开页面后仍可按同一范围和资源找到原 ID', () => {
    useKeylo.setState({ session })
    const key = receiptKey(session, scope, 'dictionaries')!
    useBusinessReceipts.getState().put(key, receipt)
    expect(
      useBusinessReceipts.getState().receipts[receiptKey(session, scope, 'dictionaries')!],
    ).toEqual(receipt)
    expect(receiptKey(session, scope, 'parameters')).toBeUndefined()
    expect(receiptKey(session, { type: 'platform' }, 'announcements')).not.toBe(key)
    expect(Object.keys(useBusinessReceipts.getState().receipts[key]!)).toEqual(['id', 'reason'])
  })

  it('切换组织时隐藏原组织回执，保留平台回执并可返回查询', () => {
    useKeylo.setState({ session })
    const organizationKey = receiptKey(session, scope, 'dictionaries')!
    const platformKey = receiptKey(session, { type: 'platform' }, 'announcements')!
    useBusinessReceipts.getState().put(organizationKey, receipt)
    useBusinessReceipts.getState().put(platformKey, receipt)
    const other = { ...session, active_organization_id: 'org-b' }
    useKeylo.setState({ session: other })
    expect(receiptKey(other, scope, 'dictionaries')).toBeUndefined()
    expect(
      useBusinessReceipts.getState().receipts[
        receiptKey(other, { type: 'platform' }, 'announcements')!
      ],
    ).toEqual(receipt)
    useKeylo.setState({ session })
    expect(
      useBusinessReceipts.getState().receipts[receiptKey(session, scope, 'dictionaries')!],
    ).toEqual(receipt)
  })

  it('换账号或主动退出后清除旧回执', () => {
    for (const next of [{ ...session, user: { id: 'user-b', name: 'Other user' } }, undefined]) {
      useKeylo.setState({ session })
      const key = receiptKey(session, scope, 'dictionaries')!
      useBusinessReceipts.getState().put(key, receipt)
      if (next === undefined) {
        useKeylo.setState({ transitioning: true })
      }
      useKeylo.setState({ session: next })
      expect(useBusinessReceipts.getState().receipts).toEqual({})
      expect(receiptOwner(next)).not.toBe(receiptOwner(session))
      useKeylo.setState({ transitioning: false })
    }
  })

  it('会话过期时隐藏回执，原账号重新登录后可核查', () => {
    useKeylo.setState({ session })
    const key = receiptKey(session, scope, 'dictionaries')!
    useBusinessReceipts.getState().put(key, receipt)
    useKeylo.setState({ session: undefined })
    expect(receiptKey(undefined, scope, 'dictionaries')).toBeUndefined()
    useKeylo.setState({ session })
    expect(
      useBusinessReceipts.getState().receipts[receiptKey(session, scope, 'dictionaries')!],
    ).toEqual(receipt)
  })

  it('权限撤销时隐藏回执，权限恢复后仍能核查原操作', () => {
    useKeylo.setState({ session })
    const key = receiptKey(session, scope, 'dictionaries')!
    useBusinessReceipts.getState().put(key, receipt)
    const restricted: Session = { ...session, permissions: ['organization.dictionaries.read'] }
    useKeylo.setState({ session: restricted })
    expect(receiptKey(restricted, scope, 'dictionaries')).toBeUndefined()
    useKeylo.setState({ session })
    expect(
      useBusinessReceipts.getState().receipts[receiptKey(session, scope, 'dictionaries')!],
    ).toEqual(receipt)
  })

  it.each([401, 403])('写入结果未知且回执返回 %s 时保留原 ID', async (status) => {
    useKeylo.setState({ session })
    const key = receiptKey(session, scope, 'dictionaries')!
    useBusinessReceipts.getState().put(key, receipt)
    const failure = new KeyloError(status, {
      code: 'permission_denied',
      message: '',
      request_id: '',
    })
    await expect(
      executeOperation(
        receipt.id,
        async () => {
          throw new KeyloError(503, { code: 'unavailable', message: '', request_id: '' })
        },
        protectedReceiptRead(async () => {
          throw failure
        }),
      ),
    ).rejects.toBeInstanceOf(ReceiptAccessError)
    expect(useBusinessReceipts.getState().receipts[key]).toEqual(receipt)
  })

  it('跨路由查询确认成功后没有原表单回调也能清理回执', () => {
    useKeylo.setState({ session })
    const key = receiptKey(session, scope, 'dictionaries')!
    useBusinessReceipts.getState().put(key, receipt)
    expect(() => finishBusinessReceipt(key)).not.toThrow()
    expect(useBusinessReceipts.getState().receipts[key]).toBeUndefined()
    let closed = false
    useBusinessReceipts.getState().put(key, receipt)
    finishBusinessReceipt(key, () => {
      closed = true
    })
    expect(closed).toBe(true)
    expect(useBusinessReceipts.getState().receipts[key]).toBeUndefined()
  })
})
