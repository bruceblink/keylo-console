import { Checkbox } from '@/components/ui/checkbox'
import { m } from '@/paraglide/messages.js'

import type { MemberRoles, Role } from './contracts'
import { canToggleRole, roleChanges } from './member-role-logic'
import { roleLabel } from './org-ui'
import { RoleRestriction } from './role-display'

export function RoleChoices({
  current,
  selected,
  roles,
  editable,
  onToggle,
}: {
  current: MemberRoles
  selected: string[]
  roles: Role[]
  editable: boolean
  onToggle: (id: string) => void
}) {
  const visible = roles.filter(
    (role) => !current.protected_roles.some((item) => item.id === role.id),
  )
  const choices = editable ? visible : visible.filter((role) => current.role_ids.includes(role.id))
  return (
    <div className="grid gap-3">
      {choices.map((role) => (
        <div key={role.id} className="grid gap-1 rounded-lg border p-3">
          {editable ? (
            <label className="flex items-center gap-3 text-sm font-medium">
              <Checkbox
                checked={selected.includes(role.id)}
                disabled={!canToggleRole(current, selected, role)}
                aria-label={roleLabel(role.name)}
                onCheckedChange={() => onToggle(role.id)}
              />
              <span className="min-w-0 wrap-anywhere">{roleLabel(role.name)}</span>
            </label>
          ) : (
            <p className="font-medium wrap-anywhere">{roleLabel(role.name)}</p>
          )}
          <RoleRestriction role={role} />
        </div>
      ))}
      {current.has_protected_roles && (
        <div className="bg-muted/50 grid gap-2 rounded-lg p-3 text-sm">
          <p>{m.keylo_member_protected()}</p>
          {current.protected_roles.map((role) => (
            <div key={role.id} className="grid gap-1">
              <span className="font-medium wrap-anywhere">{roleLabel(role.name)}</span>
              <RoleRestriction role={role} />
            </div>
          ))}
        </div>
      )}
      {!choices.length && !current.has_protected_roles && (
        <p className="text-muted-foreground text-sm">{m.keylo_member_roles_none()}</p>
      )}
    </div>
  )
}

export function RoleReview({
  current,
  selected,
  roles,
}: {
  current: MemberRoles
  selected: string[]
  roles: Role[]
}) {
  const changes = roleChanges(current, selected)
  const name = (id: string) => roleLabel(roles.find((role) => role.id === id)?.name ?? id)
  return (
    <div className="grid gap-3 text-sm">
      {!changes.granted.length && !changes.removed.length && <p>{m.keylo_member_no_changes()}</p>}
      {changes.granted.length > 0 && (
        <section className="grid gap-1">
          <h3 className="font-medium">{m.keylo_member_grant()}</h3>
          <ul className="list-disc ps-5">
            {changes.granted.map((id) => (
              <li key={id}>{name(id)}</li>
            ))}
          </ul>
        </section>
      )}
      {changes.removed.length > 0 && (
        <section className="grid gap-1">
          <h3 className="font-medium">{m.keylo_member_revoke()}</h3>
          <ul className="list-disc ps-5">
            {changes.removed.map((id) => (
              <li key={id}>{name(id)}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
