import { m } from '@/paraglide/messages.js'

import type { Role } from './contracts'
import { permissionLabel } from './org-ui'

export function RoleRestriction({ role }: { role: Role }) {
  if (role.grantable && role.removable && !role.restriction_reason) {
    return null
  }
  let reason = m.keylo_member_restricted()
  switch (role.restriction_reason) {
    case 'role_not_managed':
      reason = m.keylo_role_not_managed()
      break
    case 'permission_denied':
      reason = m.keylo_role_permission_denied()
      break
    case 'delegation_scope':
      reason = m.keylo_role_delegation_scope()
      break
  }
  return <p className="text-muted-foreground text-sm wrap-anywhere">{reason}</p>
}

export function RolePermissions({ role }: { role: Role }) {
  if (!role.permissions.length) {
    return <span className="text-muted-foreground text-sm">{m.keylo_role_no_permissions()}</span>
  }
  return (
    <ul className="flex flex-wrap gap-1.5">
      {role.permissions.map((permission) => (
        <li
          key={permission}
          className="bg-muted text-muted-foreground rounded-md px-2 py-1 text-xs wrap-anywhere"
        >
          {permissionLabel(permission)}
        </li>
      ))}
    </ul>
  )
}
