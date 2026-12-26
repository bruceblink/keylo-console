import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'

import { currentBusinessScope, resourcesEnabled } from './business-access'
import { type Workbench } from './business-contracts'
import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { PageLink } from './navigation'
import { PublishedAnnouncementCard } from './published-announcement'
import { useKeylo } from './store'

function activityLabel(action: Workbench['recent_activity'][number]['action']) {
  switch (action) {
    case 'dictionary.create':
      return m.keylo_workbench_action_dictionary_create()
    case 'dictionary.replace':
      return m.keylo_workbench_action_dictionary_replace()
    case 'parameter.replace':
      return m.keylo_workbench_action_parameter_replace()
    case 'parameter.reset':
      return m.keylo_workbench_action_parameter_reset()
    case 'announcement.create':
      return m.keylo_workbench_action_announcement_create()
    case 'announcement.replace':
      return m.keylo_workbench_action_announcement_replace()
    case 'announcement.publish':
      return m.keylo_workbench_action_announcement_publish()
    case 'announcement.withdraw':
      return m.keylo_workbench_action_announcement_withdraw()
    case 'announcement.reopen':
      return m.keylo_workbench_action_announcement_reopen()
    case 'announcement.archive':
      return m.keylo_workbench_action_announcement_archive()
    case 'member.roles.replace':
      return m.keylo_audit_action_roles()
    case 'invitation.create':
      return m.keylo_audit_action_invite()
  }
}

function WorkbenchContent({ data }: { data: Workbench }) {
  const { session } = useKeylo()
  const organization =
    data.scope === 'organization'
      ? session?.organizations.find((item) => item.id === data.organization_id)?.name
      : undefined
  const audit =
    data.scope === 'organization'
      ? session?.permissions.includes('organization.audit.read')
      : session?.platform_permissions.includes('platform.audit.read')
  const auditPath = data.scope === 'organization' ? '/organization/audit' : '/platform/audit'
  const counts = [
    [
      'members',
      m.keylo_workbench_members(),
      data.scope === 'organization' ? data.counts.members : undefined,
    ],
    ['dictionaries', m.keylo_workbench_dictionaries(), data.counts.dictionaries],
    ['parameters', m.keylo_workbench_parameters(), data.counts.parameters],
    ['announcements', m.keylo_workbench_announcements(), data.counts.announcements],
  ] as const
  return (
    <>
      <p className="text-muted-foreground text-sm wrap-anywhere">
        {data.scope === 'organization'
          ? `${m.keylo_current_org()}: ${organization ?? data.organization_id}`
          : m.keylo_scope_platform()}
      </p>
      <p className="text-sm wrap-anywhere whitespace-pre-wrap">
        {data.welcome_message || m.keylo_workbench_welcome_default()}
      </p>
      {counts.some(([, , count]) => count !== undefined) && (
        <section className="grid gap-3">
          <h3 className="font-semibold">{m.keylo_workbench_counts()}</h3>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {counts.map(
              ([key, label, count]) =>
                count !== undefined && (
                  <div key={key} className="bg-card grid min-w-0 gap-1 rounded-xl border p-4">
                    <dt className="text-muted-foreground text-sm">{label}</dt>
                    <dd className="text-2xl font-semibold tabular-nums">{count}</dd>
                  </div>
                ),
            )}
          </dl>
        </section>
      )}
      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{m.keylo_workbench_announcements()}</h3>
          <PageLink
            href="/announcements"
            className="text-primary text-sm underline underline-offset-4"
          >
            {m.keylo_published_page()}
          </PageLink>
        </div>
        {data.announcements.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {data.announcements.map((item) => (
              <PublishedAnnouncementCard key={`${item.scope}:${item.id}`} announcement={item} />
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">{m.keylo_published_empty()}</p>
        )}
      </section>
      {data.show_activity && (
        <section className="grid gap-3">
          <h3 className="font-semibold">{m.keylo_workbench_activity()}</h3>
          {data.recent_activity.length ? (
            <ul className="divide-y rounded-xl border">
              {data.recent_activity.map((item) => (
                <li key={item.id} className="grid gap-1 p-3 text-sm">
                  <span className="font-medium">{activityLabel(item.action)}</span>
                  <span className="text-muted-foreground wrap-anywhere tabular-nums">
                    {formatDateTime(item.occurred_at)} · {item.target_id}
                  </span>
                  {audit ? (
                    <PageLink
                      href={`${auditPath}?operation_id=${encodeURIComponent(item.operation_id)}`}
                      className="text-primary w-fit wrap-anywhere underline"
                    >
                      {item.operation_id}
                    </PageLink>
                  ) : (
                    <span className="wrap-anywhere tabular-nums">{item.operation_id}</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">{m.keylo_workbench_no_activity()}</p>
          )}
        </section>
      )}
    </>
  )
}

export function WorkbenchPanel() {
  const {
    bootstrap,
    session,
    scopeVersion,
    transitioning,
    logoutUncertain,
    organizationUncertain,
    deniedPaths,
  } = useKeylo()
  const scope = currentBusinessScope(session)
  const organizationId = scope.type === 'organization' ? scope.organizationId : ''
  const enabled =
    Boolean(session) &&
    resourcesEnabled(bootstrap) &&
    !transitioning &&
    !logoutUncertain &&
    !organizationUncertain &&
    !deniedPaths.includes('/setup/admin')
  const query = useQuery({
    queryKey: ['keylo', 'workbench', scope.type, organizationId, scopeVersion],
    queryFn: ({ signal }) =>
      readBusinessScope<Workbench>(
        () =>
          scope.type === 'organization'
            ? keyloClient.getOrganizationWorkbench(organizationId, signal)
            : keyloClient.getWorkbench(signal),
        scopeVersion,
        '/setup/admin',
      ),
    enabled,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  return (
    <section className="grid min-w-0 gap-4">
      <header className="grid gap-1">
        <h2 className="text-xl font-semibold">{m.keylo_workbench_page()}</h2>
        <p className="text-muted-foreground text-sm">{m.keylo_workbench_description()}</p>
      </header>
      {!enabled ? (
        <p role="status" className="text-muted-foreground text-sm">
          {resourcesEnabled(bootstrap) ? m.keylo_session_unknown() : m.keylo_workbench_disabled()}
        </p>
      ) : (
        <>
          {query.isPending && <p role="status">{m.keylo_loading()}</p>}
          {query.isError && (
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
          {!query.isError && query.data && <WorkbenchContent data={query.data} />}
        </>
      )}
    </section>
  )
}
