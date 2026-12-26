import { describe, expect, it } from 'vitest'

import { type Bootstrap, type Session } from './contracts'
import { getOrganizationAccess, getOrganizationRouteAccess } from './org-access-policy'

const bootstrap: Bootstrap = {
  installation: 'ready',
  mode: 'standalone-admin',
  site_name: 'Keylo',
  modules: ['organization-management'],
  login_methods: ['password'],
  api_version: '1',
  csrf_token: 'test',
}
const session: Session = {
  user: { id: 'user-one', name: 'Example' },
  organizations: [{ id: 'org-one', name: 'Example organization' }],
  active_organization_id: 'org-one',
  permissions: ['organization.members.read'],
  platform_permissions: [],
  csrf_token: 'test',
}

describe('组织访问范围', () => {
  it('仅在模块启用、当前组织有效且拥有权限时允许访问', () => {
    expect(getOrganizationAccess(bootstrap, session, 'organization.members.read')).toBe('allowed')
    expect(getOrganizationAccess(bootstrap, session, 'organization.roles.read')).toBe('forbidden')
    expect(
      getOrganizationAccess({ ...bootstrap, modules: [] }, session, 'organization.members.read'),
    ).toBe('module-disabled')
    expect(getOrganizationAccess(undefined, session, 'organization.members.read')).toBe(
      'module-disabled',
    )
  })

  it('不使用无组织或已失去成员关系的旧权限', () => {
    expect(getOrganizationAccess(bootstrap, undefined, 'organization.members.read')).toBe(
      'no-organization',
    )
    expect(
      getOrganizationAccess(
        bootstrap,
        { ...session, active_organization_id: undefined },
        'organization.members.read',
      ),
    ).toBe('no-organization')
    expect(
      getOrganizationAccess(
        bootstrap,
        { ...session, organizations: [] },
        'organization.members.read',
      ),
    ).toBe('no-organization')
  })

  it('服务拒绝后优先展示已确认的组织访问原因', () => {
    const permission = 'organization.members.read'
    expect(getOrganizationRouteAccess(bootstrap, session, permission, true)).toBe('access-changed')
    expect(
      getOrganizationRouteAccess(bootstrap, { ...session, permissions: [] }, permission, true),
    ).toBe('forbidden')
    expect(
      getOrganizationRouteAccess(bootstrap, { ...session, organizations: [] }, permission, true),
    ).toBe('no-organization')
    expect(
      getOrganizationRouteAccess({ ...bootstrap, modules: [] }, session, permission, true),
    ).toBe('module-disabled')
    expect(getOrganizationRouteAccess(bootstrap, session, permission, false)).toBe('allowed')
  })
})
