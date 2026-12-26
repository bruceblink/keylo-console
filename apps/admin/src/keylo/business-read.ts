import { KeyloError } from './client'
import { handleOrganizationError, refreshSession } from './session-actions'
import { useKeylo } from './store'

/** 范围读取返回 404 时关闭旧页面并刷新会话，避免继续显示失去访问权的数据。 */
export async function readBusinessScope<T>(
  read: () => Promise<T>,
  version: number,
  path: string,
): Promise<T> {
  try {
    return await read()
  } catch (error) {
    const current = useKeylo.getState()
    if (
      error instanceof KeyloError &&
      error.status === 404 &&
      current.scopeVersion === version &&
      !current.transitioning
    ) {
      current.denyPath(path)
      const deniedVersion = useKeylo.getState().scopeVersion
      try {
        await refreshSession(true)
      } catch {
        if (useKeylo.getState().scopeVersion === deniedVersion) {
          current.setOrganizationUncertain(true)
        }
      }
    } else {
      await handleOrganizationError(error, version, path)
    }
    throw error
  }
}
