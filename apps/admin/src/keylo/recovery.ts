import { KeyloError } from './client'
import { type Bootstrap, type InstallationRequest } from './contracts'

export function safeReturn(value: string | null | undefined): '/setup/admin' | '/setup/account' {
  return value === '/setup/account' ? value : '/setup/admin'
}

interface InstallationClient {
  install(input: InstallationRequest): Promise<unknown>
  bootstrap(): Promise<Bootstrap>
}

/** 安装只提交一次。成功或结果可能未知时，读取入口确认实际状态。 */
export async function installAndCheck(client: InstallationClient, input: InstallationRequest) {
  try {
    await client.install(input)
  } catch (error) {
    if (
      !(error instanceof KeyloError) ||
      (error.status > 0 && error.status < 500 && error.status !== 409)
    ) {
      throw error
    }
  }
  try {
    return { kind: 'checked' as const, bootstrap: await client.bootstrap() }
  } catch {
    throw new KeyloError(0, { code: 'installation_unknown', message: '', request_id: '' })
  }
}
