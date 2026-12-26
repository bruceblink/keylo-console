import { afterEach, expect, it, vi } from 'vitest'

import { readBusinessScope } from './business-read'
import { KeyloError, keyloClient } from './client'
import { type Session } from './contracts'
import { keyloQueries, useKeylo } from './store'

const initial = useKeylo.getState()
const session: Session = {
  user: { id: 'user', name: 'User' },
  organizations: [{ id: 'org', name: 'Org' }],
  active_organization_id: 'org',
  permissions: [],
  platform_permissions: [],
  csrf_token: 'token',
}
const notFound = new KeyloError(404, { code: 'not_found', message: '', request_id: '' })

afterEach(() => {
  vi.restoreAllMocks()
  keyloQueries.clear()
  useKeylo.setState(initial, true)
})

it('范围不可见时清除旧数据并刷新会话，保留页面拒绝状态', async () => {
  useKeylo.setState({ session, scopeVersion: 10, deniedPaths: [] })
  keyloQueries.setQueryData(['old'], 'old')
  const refresh = vi.spyOn(keyloClient, 'session').mockResolvedValue(session)
  await expect(
    readBusinessScope(
      async () => {
        throw notFound
      },
      10,
      '/announcements',
    ),
  ).rejects.toBe(notFound)
  expect(refresh).toHaveBeenCalledOnce()
  expect(keyloQueries.getQueryData(['old'])).toBeUndefined()
  expect(useKeylo.getState().deniedPaths).toContain('/announcements')
})

it('旧范围的失败不能关闭新范围页面', async () => {
  useKeylo.setState({ session, scopeVersion: 11, deniedPaths: [] })
  const refresh = vi.spyOn(keyloClient, 'session')
  await expect(
    readBusinessScope(
      async () => {
        throw notFound
      },
      10,
      '/announcements',
    ),
  ).rejects.toBe(notFound)
  expect(refresh).not.toHaveBeenCalled()
  expect(useKeylo.getState().deniedPaths).toEqual([])
})
