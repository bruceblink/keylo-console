import { KeyloError, keyloClient } from './client'
import { navigate, signInPath } from './navigation'
import { cancelStepUp } from './step-up-state'
import { useKeylo } from './store'

// 会话请求共用防伪令牌。串行执行可避免旧响应覆盖切换后的令牌。
let sessionTail: Promise<unknown> = Promise.resolve()
let refreshTask: { version: number; promise: Promise<void> } | undefined

function queueSession<T>(action: () => Promise<T>): Promise<T> {
  const result = sessionTail.then(action)
  // 队列继续处理后续任务。调用方仍收到原任务的失败结果。
  sessionTail = result.then(
    () => true,
    () => false,
  )
  return result
}

async function expireSession() {
  const target = signInPath(window.location.pathname)
  cancelStepUp()
  const reset = useKeylo.getState().resetAnonymous()
  navigate(target, true)
  await reset
}

function isStatus(error: unknown, status: number) {
  return error instanceof KeyloError && error.status === status
}

function uncertain(error: unknown) {
  return !(error instanceof KeyloError) || error.status === 0 || error.status >= 500
}

/** 仅同一会话范围可接收刷新结果。手动刷新可重新打开已拒绝的页面。 */
export function refreshSession(preserveDenied = false): Promise<void> {
  const version = useKeylo.getState().scopeVersion
  if (refreshTask?.version === version) {
    return refreshTask.promise
  }
  const promise = queueSession(async () => {
    const current = useKeylo.getState()
    if (current.scopeVersion !== version || !current.session || current.transitioning) {
      return
    }
    try {
      const next = await keyloClient.session()
      if (useKeylo.getState().scopeVersion !== version) {
        return
      }
      current.setSession(next)
      current.setLogoutUncertain(false)
      current.setOrganizationUncertain(false)
      if (!preserveDenied) {
        current.clearDenied()
      }
    } catch (error) {
      if (isStatus(error, 401) && useKeylo.getState().scopeVersion === version) {
        await expireSession()
      }
      throw error
    }
  })
  refreshTask = { version, promise }
  function clearRefresh() {
    if (refreshTask?.promise === promise) {
      refreshTask = undefined
    }
  }
  void promise.then(clearRefresh, clearRefresh)
  return promise
}

/** 拒绝当前页面并刷新权限。刷新失败时保持组织操作关闭，等待人工刷新。 */
export async function handleOrganizationError(error: unknown, version: number, path: string) {
  const current = useKeylo.getState()
  if (current.scopeVersion !== version || current.transitioning || !current.session) {
    return
  }
  if (isStatus(error, 401)) {
    await queueSession(async () => {
      if (useKeylo.getState().scopeVersion === version) {
        await expireSession()
      }
    })
  } else if (isStatus(error, 403) && !current.deniedPaths.includes(path)) {
    cancelStepUp()
    current.denyPath(path)
    const deniedVersion = useKeylo.getState().scopeVersion
    try {
      await refreshSession(true)
      const next = useKeylo.getState()
      if (
        next.session?.user.id === current.session.user.id &&
        next.session.active_organization_id === current.session.active_organization_id
      ) {
        next.denyPath(path)
      }
    } catch {
      if (useKeylo.getState().scopeVersion !== deniedVersion) {
        return
      }
      current.setOrganizationUncertain(true)
    }
  }
}

/** 切换期间关闭组织页面。结果不明时先读取会话，避免使用旧组织。 */
export async function selectOrganization(id: string) {
  const state = useKeylo.getState()
  if (state.transitioning || state.logoutUncertain || state.organizationUncertain) {
    return
  }
  state.beginTransition()
  cancelStepUp()
  try {
    await queueSession(async () => {
      try {
        const next = await keyloClient.selectOrganization(id)
        state.setSession(next)
      } catch (error) {
        if (isStatus(error, 401)) {
          await expireSession()
        } else if (uncertain(error)) {
          try {
            const next = await keyloClient.session()
            state.setSession(next)
            if (next.active_organization_id === id) {
              return
            }
          } catch (checkError) {
            if (isStatus(checkError, 401)) {
              await expireSession()
            } else {
              state.setOrganizationUncertain(true)
              throw new KeyloError(0, { code: 'session_unknown', message: '', request_id: '' })
            }
          }
        }
        throw error
      }
    })
  } finally {
    state.endTransition()
  }
}

/** 退出结果未知时只读取会话，禁止重复退出和组织操作。 */
export async function logoutSession() {
  const state = useKeylo.getState()
  if (state.transitioning || state.logoutUncertain || state.organizationUncertain) {
    return
  }
  state.beginTransition()
  cancelStepUp()
  try {
    await queueSession(async () => {
      try {
        await keyloClient.logout()
      } catch (error) {
        if (isStatus(error, 401)) {
          await expireSession()
          return
        }
        if (!uncertain(error)) {
          throw error
        }
        try {
          const current = await keyloClient.session()
          state.setSession(current)
        } catch (checkError) {
          if (isStatus(checkError, 401)) {
            await expireSession()
            return
          }
          state.setLogoutUncertain(true)
          throw new KeyloError(0, { code: 'logout_unknown', message: '', request_id: '' })
        }
        throw new KeyloError(0, { code: 'logout_active', message: '', request_id: '' })
      }
      const reset = state.resetAnonymous()
      navigate('/sign-in', true)
      await reset
    })
  } finally {
    state.endTransition()
  }
}
