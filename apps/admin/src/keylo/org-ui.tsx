import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { type ReactNode } from 'react'

const permissionLabels: Partial<Record<string, () => string>> = {
  'organization.invitations.create': m.keylo_perm_invite,
  'organization.members.read': m.keylo_perm_members,
  'organization.roles.read': m.keylo_perm_roles,
  'organization.members.roles.read': m.keylo_perm_read_roles,
  'organization.members.roles.write': m.keylo_perm_write_roles,
  'organization.audit.read': m.keylo_perm_audit,
  'organization.announcements.read': m.keylo_perm_announcements_read,
  'organization.announcements.write': m.keylo_perm_announcements_write,
  'organization.announcements.publish': m.keylo_perm_announcements_publish,
  'organization.dictionaries.read': m.keylo_perm_dictionaries_read,
  'organization.dictionaries.write': m.keylo_perm_dictionaries_write,
  'organization.parameters.read': m.keylo_perm_parameters_read,
  'organization.parameters.write': m.keylo_perm_parameters_write,
}

export function permissionLabel(permission: string): string {
  return permissionLabels[permission]?.() ?? permission
}

export function roleLabel(name: string): string {
  switch (name) {
    case 'organization_admin':
    case 'keylo-console-org-admin':
      return m.keylo_role_admin()
    case 'organization_member':
    case 'keylo-console-org-member':
      return m.keylo_role_member()
    default:
      return name
  }
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description: string
  actions?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="grid min-w-0 gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere focus:outline-none sm:text-3xl">
          {title}
        </h1>
        <p className="text-muted-foreground text-sm sm:text-base">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function Pagination({
  pagination,
  onPageChange,
  disabled = false,
}: {
  pagination: { page: number; page_size: number; total: number; total_pages: number }
  onPageChange: (page: number) => void
  disabled?: boolean
}) {
  const { page, total_pages: totalPages } = pagination
  return (
    <nav aria-label={m.ui_pagination()} className="flex flex-wrap items-center justify-end gap-2">
      <span className="text-muted-foreground text-sm tabular-nums">
        {m.list_pagination_page_position({ page, totalPages: Math.max(1, totalPages) })}
      </span>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={m.ui_pagination_previous()}
        disabled={disabled || page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        <ChevronLeft aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={m.ui_pagination_next()}
        disabled={disabled || page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        <ChevronRight aria-hidden="true" />
      </Button>
    </nav>
  )
}
