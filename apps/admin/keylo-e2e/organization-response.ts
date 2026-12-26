import { type APIResponse, type Response } from '@playwright/test'

export type OrganizationResource = 'members' | 'roles' | 'audit-events'

// 只匹配组织 API 的集合路径，避免匹配同名网页或成员角色详情。
export function isOrganizationPath(path: string, resource: OrganizationResource) {
  const segments = path.split('/')
  return (
    segments.length === 6 &&
    segments[0] === '' &&
    segments[1] === 'api' &&
    segments[2] === 'v1' &&
    segments[3] === 'organizations' &&
    segments[4].length > 0 &&
    segments[5] === resource
  )
}

export async function readJson<T>(response: Response | APIResponse): Promise<T> {
  const contentType = new Headers(response.headers())
    .get('content-type')
    ?.split(';', 1)[0]
    .trim()
    .toLowerCase()
  if (contentType !== 'application/json' && !contentType?.endsWith('+json')) {
    throw new Error('组织接口未返回 JSON')
  }
  return (await response.json()) as T
}
