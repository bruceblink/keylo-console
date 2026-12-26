import { type Bootstrap, type OrganizationPermission, type Session } from './contracts'

export type OrganizationAccess = 'allowed' | 'no-organization' | 'module-disabled' | 'forbidden'

/** 模块说明运行能力。当前组织和会话权限共同决定页面是否可访问。 */
export function getOrganizationAccess(
  bootstrap: Bootstrap | undefined,
  session: Session | undefined,
  permission: OrganizationPermission,
): OrganizationAccess {
  if (!bootstrap?.modules.includes('organization-management')) {
    return 'module-disabled'
  }
  if (!session?.organizations.some((org) => org.id === session.active_organization_id)) {
    return 'no-organization'
  }
  return session.permissions.includes(permission) ? 'allowed' : 'forbidden'
}

/** 已确认的访问原因优先于单次请求拒绝。 */
export function getOrganizationRouteAccess(
  bootstrap: Bootstrap | undefined,
  session: Session | undefined,
  permission: OrganizationPermission,
  denied: boolean,
): OrganizationAccess | 'access-changed' {
  const access = getOrganizationAccess(bootstrap, session, permission)
  return access === 'allowed' && denied ? 'access-changed' : access
}
