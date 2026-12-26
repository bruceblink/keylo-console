import { afterEach, expect, it, vi } from 'vitest'

import { KeyloError, keyloClient } from './client'
import { type Session } from './contracts'
import {
  handleOrganizationError,
  logoutSession,
  refreshSession,
  selectOrganization,
} from './session-actions'
import { keyloQueries, useKeylo } from './store'

const session: Session = {
  user: { id: 'user-one', name: 'Example' },
  organizations: [
    { id: 'org-one', name: 'First' },
    { id: 'org-two', name: 'Second' },
  ],
  active_organization_id: 'org-one',
  permissions: ['organization.members.read'],
  platform_permissions: [],
  csrf_token: 'test',
}

function failure(status: number) {
  return new KeyloError(status, { code: 'permission_denied', message: '', request_id: '' })
}

afterEach(() => {
  vi.restoreAllMocks()
  useKeylo.getState().setSession(undefined)
  useKeylo.getState().endTransition()
  keyloQueries.clear()
})

it('权限拒绝立即清理旧查询，同一旧请求不会重复刷新', async () => {
  useKeylo.getState().setSession(session)
  keyloQueries.setQueryData(['org-one'], 'private')
  const version = useKeylo.getState().scopeVersion
  const refresh = vi.spyOn(keyloClient, 'session').mockResolvedValue(session)
  await handleOrganizationError(failure(403), version, '/organization/members')
  await handleOrganizationError(failure(403), version, '/organization/members')
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(keyloQueries.getQueryData(['org-one'])).toBeUndefined()
  expect(useKeylo.getState().deniedPaths).toContain('/organization/members')
  await refreshSession()
  expect(useKeylo.getState().deniedPaths).toEqual([])
})

it('权限撤销后保留拒绝标记并丢弃旧查询，避免重复刷新', async () => {
  useKeylo.getState().setSession(session)
  keyloQueries.setQueryData(['org-one'], 'private')
  const version = useKeylo.getState().scopeVersion
  const refresh = vi
    .spyOn(keyloClient, 'session')
    .mockResolvedValue({ ...session, permissions: [] })
  await handleOrganizationError(failure(403), version, '/organization/members')
  await handleOrganizationError(failure(403), version, '/organization/members')
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(useKeylo.getState().session?.permissions).toEqual([])
  expect(useKeylo.getState().deniedPaths).toContain('/organization/members')
  expect(keyloQueries.getQueryData(['org-one'])).toBeUndefined()
})

it('刷新失败时关闭组织操作，手动刷新成功后恢复', async () => {
  useKeylo.getState().setSession(session)
  vi.spyOn(keyloClient, 'session').mockRejectedValueOnce(failure(503)).mockResolvedValue(session)
  await handleOrganizationError(
    failure(403),
    useKeylo.getState().scopeVersion,
    '/organization/members',
  )
  expect(useKeylo.getState().organizationUncertain).toBe(true)
  await refreshSession()
  expect(useKeylo.getState().organizationUncertain).toBe(false)
})

it('切换等待旧会话读取结束，旧结果不能覆盖新组织', async () => {
  useKeylo.getState().setSession(session)
  let finish: (value: Session) => void = () => undefined
  vi.spyOn(keyloClient, 'session').mockReturnValue(
    new Promise((resolve) => {
      finish = resolve
    }),
  )
  const next = {
    ...session,
    active_organization_id: 'org-two',
    permissions: [],
    csrf_token: 'next',
  }
  const select = vi.spyOn(keyloClient, 'selectOrganization').mockResolvedValue(next)
  const reading = refreshSession()
  await Promise.resolve()
  const switching = selectOrganization('org-two')
  expect(useKeylo.getState().transitioning).toBe(true)
  expect(select).not.toHaveBeenCalled()
  finish(session)
  await Promise.all([reading, switching])
  expect(useKeylo.getState().session).toEqual(next)
})

it('退出结果未知时不重复退出，直到会话重新确认', async () => {
  useKeylo.getState().setSession(session)
  const logout = vi.spyOn(keyloClient, 'logout').mockRejectedValue(failure(503))
  vi.spyOn(keyloClient, 'session').mockRejectedValueOnce(failure(503)).mockResolvedValue(session)
  await expect(logoutSession()).rejects.toMatchObject({ code: 'logout_unknown' })
  expect(useKeylo.getState().logoutUncertain).toBe(true)
  await logoutSession()
  expect(logout).toHaveBeenCalledTimes(1)
  await refreshSession()
  expect(useKeylo.getState().logoutUncertain).toBe(false)
})
