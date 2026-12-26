import type { QueryClient } from '@tanstack/react-query'

import { keyloClient } from './client'
import type { Role } from './contracts'

export function organizationKey(organizationId: string) {
  return ['keylo', 'organization', organizationId] as const
}

/** 邀请只改变审计记录，角色变更还影响成员和角色绑定。 */
export function invalidateMemberQueries(
  client: QueryClient,
  organizationId: string,
  kind: 'roles' | 'invitation',
) {
  const organization = organizationKey(organizationId)
  const keys = kind === 'roles' ? ['audit-events', 'members', 'member-roles'] : ['audit-events']
  return Promise.all(
    keys.map((key) => client.invalidateQueries({ queryKey: [...organization, key] })),
  )
}

/** 查询失败时先交给会话处理权限变化，再保留原错误供页面显示。 */
export async function readOrganization<T>(
  read: () => Promise<T>,
  handleError: (error: unknown) => Promise<void>,
) {
  try {
    return await read()
  } catch (error) {
    await handleError(error)
    throw error
  }
}

/** 编辑角色前读取所有可见页，避免遗漏当前绑定或可授予的角色。 */
export async function readRoleCatalog(organizationId: string, signal: AbortSignal) {
  const roles: Role[] = []
  async function readPage(page: number): Promise<void> {
    const result = await keyloClient.listOrganizationRoles(
      organizationId,
      { page, page_size: 100 },
      signal,
    )
    roles.push(...result.items)
    if (page < result.pagination.total_pages) {
      await readPage(page + 1)
    }
  }
  await readPage(1)
  return roles
}
