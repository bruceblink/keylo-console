import { describe, expect, it } from 'vitest'

import type { MemberRoles, Role } from './contracts'
import { canToggleRole, rebaseRoleDraft, roleChanges, toggleRole } from './member-role-logic'

const role = (id: string, grantable = true, removable = true): Role => ({
  id,
  name: id,
  permissions: [],
  grantable,
  removable,
})
const roles = [role('member'), role('admin'), role('protected', false, false)]
const binding = (ids: string[], protectedRoles: Role[] = []): MemberRoles => ({
  member_id: 'member-one',
  role_ids: ids,
  has_protected_roles: protectedRoles.length > 0,
  protected_roles: protectedRoles,
})

describe('成员角色草稿', () => {
  it('按可管理的绑定计算授予和撤销，受保护角色不进入请求', () => {
    const current = binding(['member'], [roles[2]])
    const selected = toggleRole(current, current.role_ids, roles, 'admin')
    expect(selected).toEqual(['member', 'admin'])
    expect(roleChanges(current, selected)).toEqual({ granted: ['admin'], removed: [] })
    expect(toggleRole(current, selected, roles, 'protected')).toEqual(selected)
    expect(toggleRole(current, selected, roles, 'missing')).toEqual(selected)
    expect(roleChanges(current, ['admin'])).toEqual({ granted: ['admin'], removed: ['member'] })
  })

  it('分别遵守授予和撤销限制，允许撤回草稿中的变更', () => {
    const limited = [role('assigned', false, false), role('new', true, false)]
    const current = binding(['assigned'])
    expect(canToggleRole(current, ['assigned'], limited[0])).toBe(false)
    const selected = toggleRole(current, ['assigned'], limited, 'new')
    expect(selected).toEqual(['assigned', 'new'])
    expect(canToggleRole(current, selected, limited[1])).toBe(true)
    expect(toggleRole(current, selected, limited, 'new')).toEqual(['assigned'])
  })

  it('版本冲突后仅将原变更应用到最新绑定，保留并发授予', () => {
    const before = binding(['member'])
    const latest = binding(['member', 'other'])
    const result = rebaseRoleDraft(before, ['admin'], latest, [...roles, role('other')])
    expect(result).toEqual({ selected: ['other', 'admin'], blocked: [] })
    expect(roleChanges(latest, result.selected)).toEqual({
      granted: ['admin'],
      removed: ['member'],
    })
  })

  it('版本冲突后不应用已失去权限的变更，并报告受限项', () => {
    const before = binding(['member'])
    const latest = binding(['member'], [roles[2]])
    const result = rebaseRoleDraft(before, ['admin'], latest, [
      role('member', true, false),
      role('admin', false, false),
      roles[2],
    ])
    expect(result).toEqual({ selected: ['member'], blocked: ['admin', 'member'] })
  })

  it('稍后恢复失败操作的草稿时保留新绑定并检查最新角色限制', () => {
    const original = binding(['member'])
    const latest = binding(['member', 'other'])
    const result = rebaseRoleDraft(original, ['admin'], latest, [
      role('member', true, false),
      role('admin', false, false),
      role('other'),
    ])
    expect(result).toEqual({ selected: ['member', 'other'], blocked: ['admin', 'member'] })
    expect(roleChanges(latest, result.selected)).toEqual({ granted: [], removed: [] })
  })
})
