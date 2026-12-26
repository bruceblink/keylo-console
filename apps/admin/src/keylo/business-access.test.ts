import { expect, it } from 'vitest'

import { currentBusinessScope, getBusinessAccess } from './business-access'
import { consoleRoutes, getConsoleAccess, isConsolePath } from './console-routes'
import { type Bootstrap, type Session } from './contracts'
import { safeReturn } from './recovery'

const bootstrap: Bootstrap = {
  installation: 'ready',
  mode: 'standalone-admin',
  site_name: 'Keylo',
  modules: ['resources', 'organization-management'],
  login_methods: ['password'],
  api_version: '1',
  csrf_token: 'token',
}
const session: Session = {
  user: { id: 'user', name: 'User' },
  organizations: [{ id: 'org', name: 'Org' }],
  active_organization_id: 'org',
  permissions: ['organization.dictionaries.read'],
  platform_permissions: ['platform.parameters.read'],
  csrf_token: 'token',
}

it('平台与组织权限不能互相替代', () => {
  expect(
    getBusinessAccess(bootstrap, session, {
      scope: 'platform',
      permission: 'platform.parameters.read',
    }),
  ).toBe('allowed')
  expect(
    getBusinessAccess(bootstrap, session, {
      scope: 'platform',
      permission: 'platform.dictionaries.read',
    }),
  ).toBe('forbidden')
  expect(
    getBusinessAccess(bootstrap, session, {
      scope: 'organization',
      permission: 'organization.dictionaries.read',
    }),
  ).toBe('allowed')
  expect(
    getBusinessAccess(bootstrap, session, {
      scope: 'organization',
      permission: 'organization.parameters.read',
    }),
  ).toBe('forbidden')
})

it('资源入口要求模块启用，组织入口要求当前有效组织', () => {
  expect(
    getBusinessAccess({ ...bootstrap, modules: ['organization-management'] }, session, {
      scope: 'platform',
      permission: 'platform.parameters.read',
    }),
  ).toBe('module-disabled')
  expect(
    getBusinessAccess(
      bootstrap,
      { ...session, active_organization_id: undefined },
      { scope: 'organization', permission: 'organization.dictionaries.read' },
    ),
  ).toBe('no-organization')
  expect(
    getBusinessAccess(
      bootstrap,
      { ...session, active_organization_id: undefined },
      { scope: 'platform', permission: 'platform.parameters.read' },
    ),
  ).toBe('allowed')
})

it('当前范围只使用会话中有效的组织', () => {
  expect(currentBusinessScope(session)).toEqual({ type: 'organization', organizationId: 'org' })
  expect(currentBusinessScope({ ...session, organizations: [] })).toEqual({ type: 'platform' })
  expect(currentBusinessScope(undefined)).toEqual({ type: 'platform' })
})

it('新旧管理路由共用权限规则并限制登录返回地址', () => {
  expect(getConsoleAccess(bootstrap, session, '/organization/dictionaries')).toBe('allowed')
  expect(getConsoleAccess(bootstrap, session, '/platform/dictionaries')).toBe('forbidden')
  expect(getConsoleAccess(bootstrap, session, '/platform/parameters')).toBe('allowed')
  expect(
    getConsoleAccess(
      { ...bootstrap, modules: ['organization-management'] },
      session,
      '/organization/members',
    ),
  ).toBe('forbidden')
  for (const path of Object.keys(consoleRoutes)) {
    expect(isConsolePath(path)).toBe(true)
    expect(safeReturn(path)).toBe(path)
  }
  expect(safeReturn('/platform/audit?operation_id=bad')).toBe('/setup/admin')
})
