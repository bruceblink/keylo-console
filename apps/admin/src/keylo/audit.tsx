import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import {
  buildAuditFilters,
  emptyAuditDraft,
  initialAuditOperation,
  type AuditDraft,
} from './audit-logic'
import { type PlatformAuditEvent } from './business-contracts'
import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import { type AuditEvent, type AuditParams } from './contracts'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { organizationKey } from './member-queries'
import { navigate } from './navigation'
import { useOrgAccess } from './org-access'
import { PageHeader, Pagination, roleLabel } from './org-ui'
import { useKeylo } from './store'
import { usePageTitle } from './title'

function auditTime(value: string) {
  return formatDateTime(value, Intl.DateTimeFormat().resolvedOptions().timeZone)
}

function resultLabel(result: AuditEvent['result']) {
  switch (result) {
    case 'success':
      return m.keylo_audit_success()
    case 'denied':
      return m.keylo_audit_denied()
    case 'failed':
      return m.keylo_audit_failed()
  }
}

function actionLabel(action: string) {
  switch (action) {
    case 'member.roles.replace':
      return m.keylo_audit_action_roles()
    case 'invitation.create':
      return m.keylo_audit_action_invite()
    case 'invitation.accept':
      return m.keylo_audit_action_accept()
    default:
      return action
  }
}

function AuditFilters({
  draft,
  setDraft,
  invalid,
  onSearch,
  onClear,
  disabled,
}: {
  draft: AuditDraft
  setDraft: (draft: AuditDraft) => void
  invalid?: keyof AuditDraft
  onSearch: () => void
  onClear: () => void
  disabled: boolean
}) {
  const fields = [
    ['operation', m.keylo_audit_operation(), 'text'],
    ['request', m.keylo_audit_request(), 'text'],
    ['actor', m.keylo_audit_actor(), 'text'],
    ['target', m.keylo_audit_target(), 'text'],
    ['from', m.keylo_audit_from(), 'datetime-local'],
    ['to', m.keylo_audit_to(), 'datetime-local'],
  ] as const
  return (
    <form
      className="bg-card grid gap-4 rounded-xl border p-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        onSearch()
      }}
    >
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {fields.map(([field, label, type]) => (
          <div key={field} className="grid min-w-0 gap-1.5">
            <label htmlFor={`audit-${field}`} className="text-sm font-medium">
              {label}
            </label>
            <Input
              id={`audit-${field}`}
              type={type}
              className="min-w-0"
              value={draft[field]}
              aria-invalid={invalid === field}
              aria-describedby={invalid === field ? 'audit-invalid' : undefined}
              onChange={(event) => setDraft({ ...draft, [field]: event.target.value })}
            />
          </div>
        ))}
      </div>
      {invalid && (
        <p id="audit-invalid" role="alert" className="text-destructive text-sm">
          {m.keylo_audit_invalid()}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={disabled}>
          {m.keylo_audit_query()}
        </Button>
        <Button type="button" variant="outline" disabled={disabled} onClick={onClear}>
          {m.keylo_audit_clear()}
        </Button>
      </div>
    </form>
  )
}

function RoleList({ roles }: { roles: string[] }) {
  return roles.length ? (
    <ul className="grid gap-1">
      {roles.map((role) => (
        <li key={role}>{roleLabel(role)}</li>
      ))}
    </ul>
  ) : (
    <span className="text-muted-foreground">{m.keylo_audit_none()}</span>
  )
}

function AuditDetails({ event }: { event: AuditEvent | PlatformAuditEvent }) {
  const change = 'role_change' in event ? event.role_change : undefined
  const details = [
    [m.keylo_audit_action(), event.action],
    [m.keylo_audit_actor_label(), event.actor_id],
    [m.keylo_audit_target_label(), `${event.target_type}: ${event.target_id}`],
    [m.keylo_audit_time(), auditTime(event.occurred_at)],
    [m.keylo_audit_result(), resultLabel(event.result)],
    [m.keylo_audit_operation(), event.operation_id],
    [m.keylo_audit_request(), event.request_id],
  ]
  return (
    <Dialog>
      <DialogPrimitive.Trigger render={<Button type="button" variant="outline" size="sm" />}>
        {m.keylo_audit_details()}
      </DialogPrimitive.Trigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{m.keylo_audit_detail_title()}</DialogTitle>
          <DialogDescription>{m.keylo_audit_description()}</DialogDescription>
        </DialogHeader>
        <dl className="grid gap-3">
          {details.map(([label, value]) => (
            <div key={label} className="grid gap-1 sm:grid-cols-[8rem_1fr]">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 wrap-anywhere tabular-nums">{value || '—'}</dd>
            </div>
          ))}
          {change && (
            <>
              {(
                [
                  [m.keylo_audit_before(), change.before],
                  [m.keylo_audit_after(), change.after],
                  [
                    m.keylo_audit_added(),
                    change.after.filter((role) => !change.before.includes(role)),
                  ],
                  [
                    m.keylo_audit_removed(),
                    change.before.filter((role) => !change.after.includes(role)),
                  ],
                ] as const
              ).map(([label, roles]) => (
                <div key={label} className="grid gap-1 sm:grid-cols-[8rem_1fr]">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 wrap-anywhere">
                    <RoleList roles={roles} />
                  </dd>
                </div>
              ))}
            </>
          )}
        </dl>
      </DialogContent>
    </Dialog>
  )
}

function AuditTable({ events }: { events: (AuditEvent | PlatformAuditEvent)[] }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{m.keylo_audit_action()}</TableHead>
            <TableHead className="hidden md:table-cell">{m.keylo_audit_actor_label()}</TableHead>
            <TableHead className="hidden sm:table-cell">{m.keylo_audit_time()}</TableHead>
            <TableHead className="hidden xl:table-cell">{m.keylo_audit_operation()}</TableHead>
            <TableHead className="hidden lg:table-cell">{m.keylo_audit_result()}</TableHead>
            <TableHead>{m.keylo_member_actions()}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.map((event) => (
            <TableRow key={event.id}>
              <TableCell className="wrap-anywhere whitespace-normal">
                <p className="font-medium">{actionLabel(event.action)}</p>
                <div className="text-muted-foreground grid gap-1 text-xs md:hidden">
                  <span>
                    {m.keylo_audit_actor_label()}: {event.actor_id || '—'}
                  </span>
                  <span className="tabular-nums sm:hidden">{auditTime(event.occurred_at)}</span>
                  <span className="tabular-nums xl:hidden">
                    {m.keylo_audit_operation()}: {event.operation_id}
                  </span>
                </div>
                <span className="text-muted-foreground hidden text-xs wrap-anywhere tabular-nums md:block xl:hidden">
                  {m.keylo_audit_operation()}: {event.operation_id}
                </span>
              </TableCell>
              <TableCell className="hidden wrap-anywhere whitespace-normal md:table-cell">
                {event.actor_id || '—'}
              </TableCell>
              <TableCell className="hidden tabular-nums sm:table-cell">
                {auditTime(event.occurred_at)}
              </TableCell>
              <TableCell className="hidden wrap-anywhere whitespace-normal tabular-nums xl:table-cell">
                {event.operation_id}
              </TableCell>
              <TableCell className="hidden lg:table-cell">{resultLabel(event.result)}</TableCell>
              <TableCell>
                <AuditDetails event={event} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export function AuditPage({ organizationId }: { organizationId?: string }) {
  const title = organizationId ? m.keylo_audit_page() : m.keylo_platform_audit_page()
  usePageTitle(title)
  const { can } = useOrgAccess()
  const { scopeVersion } = useKeylo()
  const [draft, setDraft] = useState<AuditDraft>(() => ({
    ...emptyAuditDraft,
    operation: initialAuditOperation(window.location.search),
  }))
  const [params, setParams] = useState<AuditParams>(() => {
    const operation = initialAuditOperation(window.location.search)
    return operation ? { operation_id: operation } : {}
  })
  const [invalid, setInvalid] = useState<keyof AuditDraft>()
  const [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: [
      ...(organizationId ? organizationKey(organizationId) : ['keylo', 'platform']),
      'audit-events',
      scopeVersion,
      params,
      page,
    ],
    queryFn: ({ signal }) =>
      readBusinessScope(
        () =>
          organizationId
            ? keyloClient.listOrganizationAuditEvents(
                organizationId,
                { ...params, page, page_size: 20 },
                signal,
              )
            : keyloClient.listPlatformAuditEvents({ ...params, page, page_size: 20 }, signal),
        scopeVersion,
        organizationId ? '/organization/audit' : '/platform/audit',
      ),
    enabled: !organizationId || can('organization.audit.read'),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retryOnMount: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  function search() {
    if (seconds) {
      return
    }
    const result = buildAuditFilters(draft)
    if (result.invalid) {
      setInvalid(result.invalid)
      document.getElementById(`audit-${result.invalid}`)?.focus()
      return
    }
    setInvalid(undefined)
    if (window.location.search) {
      navigate(organizationId ? '/organization/audit' : '/platform/audit', true)
    }
    if (page === 1 && JSON.stringify(params) === JSON.stringify(result.params)) {
      void query.refetch()
    } else {
      setParams(result.params)
      setPage(1)
    }
  }
  function clear() {
    if (seconds) {
      return
    }
    setDraft(emptyAuditDraft)
    setInvalid(undefined)
    setParams({})
    setPage(1)
    if (window.location.search) {
      navigate(organizationId ? '/organization/audit' : '/platform/audit', true)
    }
  }
  return (
    <div className="grid min-w-0 gap-6">
      <PageHeader title={title} description={m.keylo_audit_description()} />
      <AuditFilters
        draft={draft}
        setDraft={(next) => {
          setDraft(next)
          setInvalid(undefined)
        }}
        invalid={invalid}
        onSearch={search}
        onClear={clear}
        disabled={Boolean(seconds)}
      />
      {query.isPending && <p role="status">{m.keylo_loading()}</p>}
      {query.error && (
        <div className="grid justify-items-start gap-3">
          <ErrorNotice error={query.error} seconds={seconds} />
          <Button
            variant="outline"
            disabled={Boolean(seconds)}
            onClick={() => void query.refetch()}
          >
            {m.keylo_retry()}
          </Button>
        </div>
      )}
      {!query.isError &&
        query.data &&
        (query.data.items.length ? (
          <>
            <AuditTable events={query.data.items} />
            <Pagination
              pagination={query.data.pagination}
              onPageChange={setPage}
              disabled={query.isFetching || Boolean(seconds)}
            />
          </>
        ) : (
          <p className="text-muted-foreground">{m.keylo_audit_empty()}</p>
        ))}
    </div>
  )
}
