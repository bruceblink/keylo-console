import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { currentBusinessScope, resourcesEnabled } from './business-access'
import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { AccessNotice } from './org-route'
import { PageHeader, Pagination } from './org-ui'
import { PublishedAnnouncementCard } from './published-announcement'
import { useKeylo } from './store'
import { usePageTitle } from './title'

export function PublishedAnnouncementsPage() {
  const { scopeVersion } = useKeylo()
  return <PublishedAnnouncementsContent key={scopeVersion} />
}

function PublishedAnnouncementsContent() {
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
  const scopeLabel =
    scope.type === 'organization'
      ? `${m.keylo_current_org()}: ${session?.organizations.find((org) => org.id === organizationId)?.name ?? organizationId}`
      : m.keylo_scope_platform()
  const [page, setPage] = useState(1)
  usePageTitle(m.keylo_published_page())
  const enabled =
    resourcesEnabled(bootstrap) &&
    !transitioning &&
    !logoutUncertain &&
    !organizationUncertain &&
    !deniedPaths.includes('/announcements')
  const query = useQuery({
    queryKey: ['keylo', 'published-announcements', scope.type, organizationId, scopeVersion, page],
    queryFn: ({ signal }) =>
      readBusinessScope(
        () =>
          scope.type === 'organization'
            ? keyloClient.listPublishedOrganizationAnnouncements(
                organizationId,
                { page, page_size: 20 },
                signal,
              )
            : keyloClient.listPublishedAnnouncements({ page, page_size: 20 }, signal),
        scopeVersion,
        '/announcements',
      ),
    enabled,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  if (transitioning) {
    return <p role="status">{m.keylo_session_transition()}</p>
  }
  if (!enabled) {
    return (
      <AccessNotice
        title={m.keylo_published_page()}
        message={
          resourcesEnabled(bootstrap) ? m.keylo_access_changed() : m.keylo_workbench_disabled()
        }
        canRefresh={resourcesEnabled(bootstrap)}
      />
    )
  }
  return (
    <div className="grid min-w-0 gap-6">
      <PageHeader title={m.keylo_published_page()} description={m.keylo_published_description()} />
      <p className="text-muted-foreground text-sm wrap-anywhere">{scopeLabel}</p>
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
      {!query.isError &&
        query.data &&
        (query.data.items.length ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {query.data.items.map((item) => (
                <PublishedAnnouncementCard key={`${item.scope}:${item.id}`} announcement={item} />
              ))}
            </div>
            <Pagination
              pagination={query.data.pagination}
              onPageChange={setPage}
              disabled={query.isFetching || Boolean(seconds)}
            />
          </>
        ) : (
          <p className="text-muted-foreground">{m.keylo_published_empty()}</p>
        ))}
    </div>
  )
}
