import { Button } from '@/components/ui/button'
import { AuthFrame } from '@/features/auth/auth-frame'
import { m } from '@/paraglide/messages.js'
import { useEffect, useLayoutEffect } from 'react'

import { AccountArea } from './account'
import { ErrorNotice } from './feedback'
import { navigate, signInPath, useLocation } from './navigation'
import { safeReturn } from './recovery'
import { SetupPage } from './setup'
import { SignInPage } from './sign-in'
import { useKeylo } from './store'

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
      } else if ((path === '/setup/admin' || path === '/setup/account') && !session) {
        destination = signInPath(path)
      } else if (path === '/sign-in' && session) {
        destination = safeReturn(new URLSearchParams(window.location.search).get('return'))
      } else if (!['/sign-in', '/setup/admin', '/setup/account'].includes(path)) {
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
  if (session && (path === '/setup/admin' || path === '/setup/account')) {
    return <AccountArea key={path} account={path === '/setup/account'} />
  }
  return (
    <AuthFrame siteName={siteName}>
      <SignInPage />
    </AuthFrame>
  )
}
