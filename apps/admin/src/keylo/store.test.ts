import { afterEach, expect, it } from 'vitest'

import { type Session } from './contracts'
import { keyloQueries, useKeylo } from './store'

const session: Session = {
  user: { id: 'user-one', name: 'Example' },
  organizations: [{ id: 'org-one', name: 'Organization' }],
  active_organization_id: 'org-one',
  permissions: ['organization.members.read', 'organization.roles.read'],
  platform_permissions: ['platform.dictionaries.read'],
  csrf_token: 'test',
}

afterEach(() => {
  useKeylo.getState().setSession(undefined)
  keyloQueries.clear()
})

it('权限顺序变化不清除当前组织缓存，权限撤销会清除', () => {
  useKeylo.getState().setSession(session)
  keyloQueries.setQueryData(['org-one', 'members'], 'cached')
  useKeylo.getState().setSession({ ...session, permissions: [...session.permissions].reverse() })
  expect(keyloQueries.getQueryData(['org-one', 'members'])).toBe('cached')
  useKeylo.getState().setSession({ ...session, permissions: [] })
  expect(keyloQueries.getQueryData(['org-one', 'members'])).toBeUndefined()
})

it('平台权限撤销清除缓存并更新范围版本', () => {
  useKeylo.getState().setSession(session)
  keyloQueries.setQueryData(['platform', 'dictionaries'], 'cached')
  const version = useKeylo.getState().scopeVersion
  useKeylo.getState().setSession({ ...session, platform_permissions: [] })
  expect(keyloQueries.getQueryData(['platform', 'dictionaries'])).toBeUndefined()
  expect(useKeylo.getState().scopeVersion).toBeGreaterThan(version)
})

it('会话切换开始时立即清理缓存并使旧请求失效', () => {
  useKeylo.getState().setSession(session)
  keyloQueries.setQueryData(['org-one', 'members'], 'cached')
  const version = useKeylo.getState().scopeVersion
  useKeylo.getState().beginTransition()
  expect(useKeylo.getState().transitioning).toBe(true)
  expect(useKeylo.getState().scopeVersion).toBeGreaterThan(version)
  expect(keyloQueries.getQueryData(['org-one', 'members'])).toBeUndefined()
  useKeylo.getState().endTransition()
  expect(useKeylo.getState().transitioning).toBe(false)
})
