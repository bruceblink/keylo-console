import type { MemberRoles, Role } from './contracts'

/** 仅比较服务返回的可管理角色，受保护角色由服务保留。 */
export function roleChanges(current: MemberRoles, selected: string[]) {
  return {
    granted: selected.filter((id) => !current.role_ids.includes(id)),
    removed: current.role_ids.filter((id) => !selected.includes(id)),
  }
}

export function canToggleRole(current: MemberRoles, selected: string[], role: Role) {
  if (current.protected_roles.some((item) => item.id === role.id)) {
    return false
  }
  const assigned = current.role_ids.includes(role.id)
  const checked = selected.includes(role.id)
  // 撤回草稿变更不需要新增授予或撤销权限。
  return assigned !== checked || (checked ? role.removable : role.grantable)
}

export function toggleRole(current: MemberRoles, selected: string[], roles: Role[], id: string) {
  const role = roles.find((item) => item.id === id)
  if (!role || !canToggleRole(current, selected, role)) {
    return selected
  }
  return selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]
}

/** 版本冲突后将用户的原变更应用到最新绑定，并列出已无法变更的角色。 */
export function rebaseRoleDraft(
  before: MemberRoles,
  selected: string[],
  latest: MemberRoles,
  roles: Role[],
) {
  const changes = roleChanges(before, selected)
  let next = [...latest.role_ids]
  const blocked: string[] = []
  for (const id of [...changes.granted, ...changes.removed]) {
    const role = roles.find((item) => item.id === id)
    const shouldAssign = changes.granted.includes(id)
    if (next.includes(id) === shouldAssign) {
      continue
    }
    if (!role || !canToggleRole(latest, next, role)) {
      blocked.push(id)
      continue
    }
    next = toggleRole(latest, next, roles, id)
  }
  return { selected: next, blocked }
}
