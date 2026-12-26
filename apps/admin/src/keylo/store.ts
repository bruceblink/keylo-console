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
  initialize: () => Promise<void>
  reload: () => Promise<void>
  setBootstrap: (bootstrap: Bootstrap) => void
  setSession: (session?: Session) => void
  setLogoutUncertain: (uncertain: boolean) => void
}

export const useKeylo = create<KeyloState>((set, get) => ({
  phase: 'idle',
  logoutUncertain: false,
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
      keyloQueries.clear()
      set({ phase: 'ready', bootstrap, session, error: undefined, logoutUncertain: false })
    } catch (error) {
      keyloQueries.clear()
      set({ phase: 'error', session: undefined, error })
    }
  },
  setBootstrap: (bootstrap) => set({ bootstrap, phase: 'ready', error: undefined }),
  setSession: (session) => {
    const previous = get().session
    if (
      !session ||
      !previous ||
      previous.user.id !== session.user.id ||
      previous.active_organization_id !== session.active_organization_id ||
      JSON.stringify(previous.permissions) !== JSON.stringify(session.permissions)
    ) {
      void keyloQueries.cancelQueries()
      keyloQueries.clear()
    }
    set({ session, ...(!session && { logoutUncertain: false }) })
  },
  setLogoutUncertain: (logoutUncertain) => set({ logoutUncertain }),
}))
