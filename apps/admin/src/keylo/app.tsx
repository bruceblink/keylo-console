import { Button } from '@/components/ui/button'
import { AuthFrame } from '@/features/auth/auth-frame'
import { m } from '@/paraglide/messages.js'
import { useEffect, useLayoutEffect } from 'react'

import { AcceptInvitationPage } from './accept-invitation'
import { AccountArea } from './account'
import { AuditPage } from './audit'
import { ConsoleLayout } from './console-layout'
import { ErrorNotice } from './feedback'
import { MembersPage } from './members'
import { navigate, PageLink, signInPath, useLocation } from './navigation'
import { OrganizationRoute } from './org-route'
import { isProtectedPath, safeReturn } from './recovery'
import { RolesPage } from './roles'
import { SetupPage } from './setup'
import { SignInPage } from './sign-in'
import { useKeylo } from './store'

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
        <Page organizationId={organizationId} />
      </OrganizationRoute>
    </ConsoleLayout>
  )
}

export function KeyloApp() {
  const location = useLocation()
  const path = location.split('?')[0]
  const { phase, bootstrap, session, error, initialize, reload } = useKeylo()
  const siteName =
    !bootstrap || bootstrap.site_name === 'Keylo' ? 'Keylo Console' : bootstrap.site_name
  let destination: string | undefined
  if (phase === 'ready' && bootstrap) {
    if (bootstrap.installation === 'setup_required' && path !== '/setup') {
      destination = '/setup'
    } else if (bootstrap.installation === 'ready') {
      if (path === '/') {
        destination = session ? '/setup/admin' : '/sign-in'
      } else if (path === '/setup') {
        destination = session ? '/setup/admin' : '/sign-in'
      } else if (isProtectedPath(path) && !session) {
        destination = signInPath(path)
      } else if (path === '/sign-in' && session) {
        destination = safeReturn(new URLSearchParams(window.location.search).get('return'))
      } else if (path === '/accept-invitation' && session) {
        destination = '/setup/admin'
      } else if (!isProtectedPath(path) && !['/sign-in', '/accept-invitation'].includes(path)) {
        destination = session ? '/setup/admin' : '/sign-in'
      }
    }
  }
  useEffect(() => {
    void initialize()
  }, [initialize])
  useEffect(() => {
    if (destination) {
      navigate(destination, true)
    }
  }, [destination])
  useLayoutEffect(() => {
    const heading = document.querySelector('main h1')
    if (phase !== 'ready' || destination) {
      document.title = siteName
    }
    if (heading instanceof HTMLElement) {
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
    }
  }, [location, phase, siteName, destination])

  if (phase === 'idle' || phase === 'loading' || destination) {
    return (
      <AuthFrame siteName={siteName}>
        <p role="status">{m.keylo_loading()}</p>
      </AuthFrame>
    )
  }
  if (phase === 'error') {
    return (
      <AuthFrame siteName={siteName}>
        <div className="grid gap-4">
          <ErrorNotice error={error} />
          <Button onClick={() => void reload()}>{m.keylo_retry()}</Button>
        </div>
      </AuthFrame>
    )
  }
  if (bootstrap?.installation === 'unavailable') {
    return (
      <AuthFrame siteName={siteName}>
        <div className="grid gap-4">
          <p role="alert">{m.keylo_unavailable()}</p>
          <Button onClick={() => void reload()}>{m.keylo_retry()}</Button>
        </div>
      </AuthFrame>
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
  if (session && (path === '/setup/admin' || path === '/setup/account')) {
    return <AccountArea key={path} account={path === '/setup/account'} />
  }
  return (
    <AuthFrame siteName={siteName}>
      <SignInPage />
    </AuthFrame>
  )
}
