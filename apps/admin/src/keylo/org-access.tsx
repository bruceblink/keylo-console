import { type ReactNode } from 'react'

import { type OrganizationPermission } from './contracts'
import { getOrganizationAccess } from './org-access-policy'
import { handleOrganizationError, refreshSession } from './session-actions'
import { useKeylo } from './store'

/** 页面权限只控制界面。服务仍须检查每次请求的组织与权限。 */
export function useOrgAccess() {
  const {
    bootstrap,
    session,
    scopeVersion,
    transitioning,
    logoutUncertain,
    organizationUncertain,
  } = useKeylo()
  const path = window.location.pathname
  function can(permission: OrganizationPermission) {
    return (
      !transitioning &&
      !logoutUncertain &&
      !organizationUncertain &&
      getOrganizationAccess(bootstrap, session, permission) === 'allowed'
    )
  }
  return {
    can,
    handleError: (error: unknown) => handleOrganizationError(error, scopeVersion, path),
    refreshSession: () => refreshSession(),
  }
}

export function Can({
  permission,
  children,
}: {
  permission: OrganizationPermission
  children: ReactNode
}) {
  const { can } = useOrgAccess()
  return can(permission) ? children : null
}
