import { QueryClient } from '@tanstack/react-query'
import { create } from 'zustand'

import { KeyloError, keyloClient } from './client'
import { type Bootstrap, type Session } from './contracts'

export const keyloQueries = new QueryClient({ defaultOptions: { queries: { retry: false } } })

interface KeyloState {
  phase: 'idle' | 'loading' | 'ready' | 'error'
  bootstrap?: Bootstrap
  session?: Session
  error?: unknown
  logoutUncertain: boolean
  organizationUncertain: boolean
  transitioning: boolean
  scopeVersion: number
  deniedPaths: string[]
  initialize: () => Promise<void>
  reload: () => Promise<void>
  setBootstrap: (bootstrap: Bootstrap) => void
  resetAnonymous: () => Promise<void>
  setSession: (session?: Session) => void
  setLogoutUncertain: (uncertain: boolean) => void
  setOrganizationUncertain: (uncertain: boolean) => void
  beginTransition: () => void
  endTransition: () => void
  denyPath: (path: string) => void
  clearDenied: () => void
}

function clearQueries() {
  void keyloQueries.cancelQueries()
  keyloQueries.clear()
}

function sameScope(previous: Session | undefined, next: Session | undefined) {
  if (!previous || !next) {
    return previous === next
  }
  return (
    previous.user.id === next.user.id &&
    previous.active_organization_id === next.active_organization_id &&
    previous.csrf_token === next.csrf_token &&
    previous.organizations.some((org) => org.id === previous.active_organization_id) ===
      next.organizations.some((org) => org.id === next.active_organization_id) &&
    JSON.stringify([...previous.permissions].sort()) ===
      JSON.stringify([...next.permissions].sort()) &&
    JSON.stringify([...previous.platform_permissions].sort()) ===
      JSON.stringify([...next.platform_permissions].sort())
  )
}

export const useKeylo = create<KeyloState>((set, get) => ({
  phase: 'idle',
  logoutUncertain: false,
  organizationUncertain: false,
  transitioning: false,
  scopeVersion: 0,
  deniedPaths: [],
  initialize: async () => {
    if (get().phase === 'idle') {
      await get().reload()
    }
  },
  reload: async () => {
    set({ phase: 'loading', error: undefined })
    try {
      const bootstrap = await keyloClient.bootstrap()
      let session: Session | undefined
      if (bootstrap.installation === 'ready') {
        try {
          session = await keyloClient.session()
        } catch (error) {
          if (!(error instanceof KeyloError) || error.status !== 401) {
            throw error
          }
        }
      }
      clearQueries()
      set({
        phase: 'ready',
        bootstrap,
        session,
        error: undefined,
        logoutUncertain: false,
        organizationUncertain: false,
        transitioning: false,
        deniedPaths: [],
        scopeVersion: get().scopeVersion + 1,
      })
    } catch (error) {
      clearQueries()
      set({ phase: 'error', session: undefined, error, scopeVersion: get().scopeVersion + 1 })
    }
  },
  setBootstrap: (bootstrap) => set({ bootstrap, phase: 'ready', error: undefined }),
  resetAnonymous: async () => {
    clearQueries()
    keyloClient.clear()
    set({
      phase: 'loading',
      session: undefined,
      scopeVersion: get().scopeVersion + 1,
      deniedPaths: [],
      logoutUncertain: false,
      organizationUncertain: false,
    })
    try {
      const bootstrap = await keyloClient.bootstrap()
      set({ phase: 'ready', bootstrap, error: undefined })
    } catch (error) {
      set({ phase: 'error', error })
    }
  },
  setSession: (session) => {
    const previous = get().session
    const changed = !sameScope(previous, session)
    if (changed) {
      clearQueries()
    }
    set({
      session,
      ...(changed && { scopeVersion: get().scopeVersion + 1, deniedPaths: [] }),
      ...(!session && { logoutUncertain: false, organizationUncertain: false }),
    })
  },
  setLogoutUncertain: (logoutUncertain) => set({ logoutUncertain }),
  setOrganizationUncertain: (organizationUncertain) => set({ organizationUncertain }),
  beginTransition: () => {
    clearQueries()
    set({ transitioning: true, scopeVersion: get().scopeVersion + 1 })
  },
  endTransition: () => set({ transitioning: false }),
  denyPath: (path) => {
    if (get().deniedPaths.includes(path)) {
      return
    }
    clearQueries()
    set({ deniedPaths: [...get().deniedPaths, path], scopeVersion: get().scopeVersion + 1 })
  },
  clearDenied: () => set({ deniedPaths: [] }),
}))
