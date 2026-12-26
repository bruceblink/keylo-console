import { useSyncExternalStore, type AnchorHTMLAttributes } from 'react'

import { safeReturn } from './recovery'

function subscribe(listener: () => void) {
  window.addEventListener('popstate', listener)
  return () => window.removeEventListener('popstate', listener)
}

export function navigate(path: string, replace = false) {
  if (replace) {
    window.history.replaceState(null, '', path)
  } else {
    window.history.pushState(null, '', path)
  }
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export function useLocation() {
  return useSyncExternalStore(subscribe, () => window.location.pathname + window.location.search)
}

export function PageLink({
  href,
  onClick,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a
      href={href}
      {...props}
      onClick={(event) => {
        onClick?.(event)
        if (
          !event.defaultPrevented &&
          event.button === 0 &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey &&
          !props.target
        ) {
          event.preventDefault()
          navigate(href)
        }
      }}
    />
  )
}

export function signInPath(path: string) {
  const target = safeReturn(path)
  return `/sign-in?return=${encodeURIComponent(target)}`
}
