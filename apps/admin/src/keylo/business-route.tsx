import { m } from '@/paraglide/messages.js'
import { Fragment, type ReactNode } from 'react'

import { consoleRoutes, getConsoleAccess, type ConsolePath } from './console-routes'
import { AccessNotice } from './org-route'
import { useKeylo } from './store'

/** 资源权限变化后卸载页面，避免继续显示旧范围的数据。 */
export function BusinessRoute({ path, children }: { path: ConsolePath; children: ReactNode }) {
  const {
    bootstrap,
    session,
    scopeVersion,
    transitioning,
    logoutUncertain,
    organizationUncertain,
    deniedPaths,
  } = useKeylo()
  const title = consoleRoutes[path].title()
  if (transitioning) {
    return <p role="status">{m.keylo_session_transition()}</p>
  }
  if (logoutUncertain || organizationUncertain) {
    return <AccessNotice title={title} message={m.keylo_session_unknown()} canRefresh />
  }
  const access = getConsoleAccess(bootstrap, session, path)
  if (access === 'module-disabled') {
    return <AccessNotice title={title} message={m.keylo_workbench_disabled()} canRefresh={false} />
  }
  if (access === 'no-organization') {
    return <AccessNotice title={title} message={m.keylo_no_org()} canRefresh />
  }
  if (access === 'forbidden') {
    return <AccessNotice title={title} message={m.keylo_access_denied()} canRefresh />
  }
  if (deniedPaths.includes(path)) {
    return <AccessNotice title={title} message={m.keylo_access_changed()} canRefresh />
  }
  return <Fragment key={scopeVersion}>{children}</Fragment>
}
