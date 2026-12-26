import { Button } from '@/components/ui/button'
import { AuthFrame } from '@/features/auth/auth-frame'
import { m } from '@/paraglide/messages.js'
import { lazy, Suspense, useEffect, useLayoutEffect } from 'react'

import { AcceptInvitationPage } from './accept-invitation'
import { AccountArea } from './account'
import { currentBusinessScope } from './business-access'
import { BusinessRoute } from './business-route'
import { ConsoleLayout } from './console-layout'
import { consoleRoutes, isConsolePath, type ConsolePath } from './console-routes'
import { ErrorNotice } from './feedback'
import { navigate, PageLink, signInPath, useLocation } from './navigation'
import { OrganizationRoute } from './org-route'
import { isProtectedPath, safeReturn } from './recovery'
import { SetupPage } from './setup'
import { SignInPage } from './sign-in'
import { useKeylo } from './store'

const MembersPage = lazy(() =>
  import('./members').then((module) => ({ default: module.MembersPage })),
)
const RolesPage = lazy(() => import('./roles').then((module) => ({ default: module.RolesPage })))
const AuditPage = lazy(() => import('./audit').then((module) => ({ default: module.AuditPage })))
const DictionariesPage = lazy(() =>
  import('./dictionaries').then((module) => ({ default: module.DictionariesPage })),
)
const FilesPage = lazy(() => import('./files').then((module) => ({ default: module.FilesPage })))
const DictionaryJobsPage = lazy(() =>
  import('./dictionary-jobs').then((module) => ({ default: module.DictionaryJobsPage })),
)
const ApprovalsPage = lazy(() =>
  import('./approvals').then((module) => ({ default: module.ApprovalsPage })),
)
const ApprovalWorkflowPage = lazy(() =>
  import('./approval-workflow').then((module) => ({ default: module.ApprovalWorkflowPage })),
)
const ParametersPage = lazy(() =>
  import('./parameters').then((module) => ({ default: module.ParametersPage })),
)
const AnnouncementsPage = lazy(() =>
  import('./announcements').then((module) => ({ default: module.AnnouncementsPage })),
)
const PublishedAnnouncementsPage = lazy(() =>
  import('./published-announcements').then((module) => ({
    default: module.PublishedAnnouncementsPage,
  })),
)

function AuthLoading({ siteName }: { siteName: string }) {
  return (
    <AuthFrame siteName={siteName}>
      <p
        role="status"
        className="pointer-events-none absolute inset-0 grid place-items-center text-center"
      >
        {m.keylo_loading()}
      </p>
    </AuthFrame>
  )
}

function AuthFailure({
  siteName,
  error,
  unavailable,
  retry,
}: {
  siteName: string
  error: unknown
  unavailable: boolean
  retry: () => void
}) {
  return (
    <AuthFrame siteName={siteName}>
      <div className="grid gap-4">
        {unavailable ? <p role="alert">{m.keylo_unavailable()}</p> : <ErrorNotice error={error} />}
        <Button onClick={retry}>{m.keylo_retry()}</Button>
      </div>
    </AuthFrame>
  )
}

const organizationPages = {
  '/organization/members': {
    permission: 'organization.members.read',
    title: m.keylo_members_page,
    Page: MembersPage,
  },
  '/organization/roles': {
    permission: 'organization.roles.read',
    title: m.keylo_roles_page,
    Page: RolesPage,
  },
  '/organization/audit': {
    permission: 'organization.audit.read',
    title: m.keylo_audit_page,
    Page: AuditPage,
  },
} as const

function isOrganizationPath(path: string): path is keyof typeof organizationPages {
  return Object.hasOwn(organizationPages, path)
}

function OrganizationArea({
  path,
  organizationId,
}: {
  path: keyof typeof organizationPages
  organizationId: string
}) {
  const { permission, title, Page } = organizationPages[path]
  return (
    <ConsoleLayout>
      <OrganizationRoute permission={permission} title={title()}>
        <Suspense
          fallback={
            <p role="status" className="text-center">
              {m.keylo_loading()}
            </p>
          }
        >
          <Page organizationId={organizationId} />
        </Suspense>
      </OrganizationRoute>
    </ConsoleLayout>
  )
}

function ResourceArea({ path, organizationId }: { path: ConsolePath; organizationId?: string }) {
  const scope =
    consoleRoutes[path].scope === 'organization' && organizationId
      ? { type: 'organization' as const, organizationId }
      : { type: 'platform' as const }
  let page
  switch (path) {
    case '/organization/dictionaries':
    case '/platform/dictionaries':
      page = <DictionariesPage scope={scope} />
      break
    case '/organization/files':
      page = <FilesPage scope={scope} />
      break
    case '/organization/dictionary-jobs':
      page = <DictionaryJobsPage scope={scope} />
      break
    case '/organization/approvals':
      page = <ApprovalsPage scope={scope} />
      break
    case '/organization/approval-workflow':
      page = <ApprovalWorkflowPage scope={scope} />
      break
    case '/organization/parameters':
    case '/platform/parameters':
      page = <ParametersPage scope={scope} />
      break
    case '/organization/announcements':
    case '/platform/announcements':
      page = <AnnouncementsPage scope={scope} />
      break
    case '/platform/audit':
      page = <AuditPage />
      break
    default:
      return null
  }
  return (
    <ConsoleLayout>
      <BusinessRoute key={path} path={path}>
        <Suspense fallback={<p role="status">{m.keylo_loading()}</p>}>{page}</Suspense>
      </BusinessRoute>
    </ConsoleLayout>
  )
}

function getDestination(
  path: string,
  location: string,
  {
    phase,
    bootstrap,
    session,
  }: Pick<ReturnType<typeof useKeylo.getState>, 'phase' | 'bootstrap' | 'session'>,
) {
  let destination: string | undefined
  if (path === '/') {
    destination = '/sign-in'
  } else if (phase === 'ready' && bootstrap) {
    if (bootstrap.installation === 'setup_required' && path !== '/setup') {
      destination = '/setup'
    } else if (bootstrap.installation === 'ready') {
      if (path === '/setup') {
        destination = session ? '/setup/admin' : '/sign-in'
      } else if (isProtectedPath(path) && !session) {
        destination = signInPath(path)
      } else if (path === '/sign-in' && session) {
        destination = safeReturn(new URLSearchParams(location.split('?')[1]).get('return'))
      } else if (path === '/accept-invitation' && session) {
        destination = '/setup/admin'
      } else if (!isProtectedPath(path) && !['/sign-in', '/accept-invitation'].includes(path)) {
        destination = session ? '/setup/admin' : '/sign-in'
      }
    }
  }
  return destination
}

export function KeyloApp() {
  const location = useLocation()
  const path = location.split('?')[0]
  const loginEntry = path === '/' || path === '/sign-in'
  const { phase, bootstrap, session, error, initialize, reload } = useKeylo()
  const siteName =
    !bootstrap || bootstrap.site_name === 'Keylo' ? 'Keylo Console' : bootstrap.site_name
  const destination = getDestination(path, location, { phase, bootstrap, session })
  useEffect(() => {
    void initialize()
  }, [initialize])
  useEffect(() => {
    if (destination) {
      navigate(destination, true)
    }
  }, [destination])
  useLayoutEffect(() => {
    if (loginEntry) {
      return
    }
    const heading = document.querySelector('main h1')
    if (phase !== 'ready' || destination) {
      document.title = siteName
    }
    if (heading instanceof HTMLElement) {
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
    }
  }, [location, phase, siteName, destination, loginEntry])

  if (loginEntry && (!destination || path === '/')) {
    return (
      <AuthFrame siteName={siteName}>
        <SignInPage
          available={
            path === '/sign-in' &&
            phase === 'ready' &&
            bootstrap?.installation === 'ready' &&
            !session
          }
          checking={phase === 'idle' || phase === 'loading'}
          error={phase === 'error' ? error : undefined}
          unavailable={phase === 'ready' && bootstrap?.installation === 'unavailable'}
          retry={() => void reload()}
        />
      </AuthFrame>
    )
  }

  if (phase === 'idle' || phase === 'loading' || destination) {
    return <AuthLoading siteName={siteName} />
  }
  if (phase === 'error' || bootstrap?.installation === 'unavailable') {
    return (
      <AuthFailure
        siteName={siteName}
        error={error}
        unavailable={phase !== 'error'}
        retry={() => void reload()}
      />
    )
  }
  if (path === '/setup') {
    return (
      <AuthFrame siteName={siteName}>
        <SetupPage />
      </AuthFrame>
    )
  }
  if (path === '/accept-invitation' && !session) {
    return (
      <AuthFrame siteName={siteName}>
        {bootstrap?.modules.includes('organization-management') ? (
          <AcceptInvitationPage />
        ) : (
          <div className="grid gap-4">
            <p role="alert">{m.keylo_module_disabled()}</p>
            <PageLink href="/sign-in" className="text-primary underline">
              {m.keylo_return_login()}
            </PageLink>
          </div>
        )}
      </AuthFrame>
    )
  }
  if (session && isOrganizationPath(path)) {
    return <OrganizationArea path={path} organizationId={session.active_organization_id ?? ''} />
  }
  if (session && isConsolePath(path)) {
    const scope = currentBusinessScope(session)
    return (
      <ResourceArea
        path={path}
        organizationId={scope.type === 'organization' ? scope.organizationId : undefined}
      />
    )
  }
  if (session && path === '/announcements') {
    return (
      <ConsoleLayout>
        <Suspense fallback={<p role="status">{m.keylo_loading()}</p>}>
          <PublishedAnnouncementsPage />
        </Suspense>
      </ConsoleLayout>
    )
  }
  if (session && (path === '/setup/admin' || path === '/setup/account')) {
    return <AccountArea key={path} account={path === '/setup/account'} />
  }
  return <AuthLoading siteName={siteName} />
}
