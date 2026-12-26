import {
  type Bootstrap,
  type OrganizationPermission,
  type PlatformPermission,
  type Session,
} from './contracts'
import { getOrganizationAccess, type OrganizationAccess } from './org-access-policy'

export type BusinessAccessRule =
  | { scope: 'platform'; permission: PlatformPermission }
  | { scope: 'organization'; permission: OrganizationPermission }

export type BusinessScope = { type: 'platform' } | { type: 'organization'; organizationId: string }

export function resourcesEnabled(bootstrap?: Bootstrap) {
  return Boolean(
    bootstrap?.modules.includes('resources') &&
    bootstrap.modules.includes('organization-management'),
  )
}

/** 平台权限和组织权限分别检查。资源入口还要求两个模块均可用。 */
export function getBusinessAccess(
  bootstrap: Bootstrap | undefined,
  session: Session | undefined,
  rule: BusinessAccessRule,
): OrganizationAccess {
  if (!resourcesEnabled(bootstrap)) {
    return 'module-disabled'
  }
  if (rule.scope === 'organization') {
    return getOrganizationAccess(bootstrap, session, rule.permission)
  }
  return session?.platform_permissions.includes(rule.permission) ? 'allowed' : 'forbidden'
}

/** 仅有效的当前组织可作为资源查询范围。 */
export function currentBusinessScope(session?: Session): BusinessScope {
  const id = session?.active_organization_id
  return id && session.organizations.some((org) => org.id === id)
    ? { type: 'organization', organizationId: id }
    : { type: 'platform' }
}
