import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { Fragment, type ReactNode } from 'react'

import { type OrganizationPermission } from './contracts'
import { ErrorNotice, useFeedback } from './feedback'
import { PageLink, useLocation } from './navigation'
import { getOrganizationRouteAccess } from './org-access-policy'
import { PageHeader } from './org-ui'
import { refreshSession } from './session-actions'
import { useKeylo } from './store'
import { usePageTitle } from './title'

export function AccessNotice({
  title,
  message,
  canRefresh,
}: {
  title: string
  message: string
  canRefresh: boolean
}) {
  const feedback = useFeedback()
  usePageTitle(title)
  return (
    <>
      <PageHeader title={title} description={message} />
      <ErrorNotice error={feedback.error} seconds={feedback.seconds} />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" render={<PageLink href="/setup/account" />}>
          {m.keylo_account()}
        </Button>
        <Button variant="outline" render={<PageLink href="/setup/admin" />}>
          {m.keylo_back_overview()}
        </Button>
        {canRefresh && (
          <Button
            disabled={feedback.busy || Boolean(feedback.seconds)}
            onClick={() => void feedback.run(() => refreshSession())}
          >
            {m.keylo_refresh()}
          </Button>
        )}
      </div>
    </>
  )
}

/** 未通过检查时不挂载业务页面，避免发起请求或保留旧抽屉。 */
export function OrganizationRoute({
  permission,
  title,
  children,
}: {
  permission: OrganizationPermission
  title: string
  children: ReactNode
}) {
  const {
    bootstrap,
    session,
    scopeVersion,
    transitioning,
    logoutUncertain,
    organizationUncertain,
    deniedPaths,
  } = useKeylo()
  const path = useLocation().split('?')[0]
  if (transitioning) {
    return <p role="status">{m.keylo_session_transition()}</p>
  }
  const access = getOrganizationRouteAccess(
    bootstrap,
    session,
    permission,
    deniedPaths.includes(path),
  )
  if (logoutUncertain || organizationUncertain) {
    return <AccessNotice title={title} message={m.keylo_session_unknown()} canRefresh />
  }
  if (access === 'access-changed') {
    return <AccessNotice title={title} message={m.keylo_access_changed()} canRefresh />
  }
  if (access === 'module-disabled') {
    return <AccessNotice title={title} message={m.keylo_module_disabled()} canRefresh={false} />
  }
  if (access === 'no-organization') {
    return <AccessNotice title={title} message={m.keylo_no_org()} canRefresh />
  }
  if (access === 'forbidden') {
    return <AccessNotice title={title} message={m.keylo_access_denied()} canRefresh />
  }
  return <Fragment key={scopeVersion}>{children}</Fragment>
}
