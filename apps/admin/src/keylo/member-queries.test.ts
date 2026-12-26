import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

import { invalidateMemberQueries, organizationKey } from './member-queries'

describe('成员操作后的查询刷新', () => {
  it.each([
    ['invitation', ['audit-events']],
    ['roles', ['audit-events', 'members', 'member-roles']],
  ] as const)('%s 只重新读取受影响的组织数据', async (kind, expected) => {
    const client = new QueryClient()
    const keys = ['audit-events', 'members', 'member-roles', 'roles']
    const reads = keys.map((key) => {
      const read = vi.fn<() => Promise<string>>(async () => 'updated')
      const observer = new QueryObserver(client, {
        queryKey: [...organizationKey('org'), key],
        queryFn: read,
        initialData: 'initial',
        staleTime: Infinity,
      })
      const unsubscribe = observer.subscribe(() => undefined)
      return { key, read, unsubscribe }
    })
    const otherRead = vi.fn<() => Promise<string>>(async () => 'updated')
    const other = new QueryObserver(client, {
      queryKey: [...organizationKey('other'), 'audit-events'],
      queryFn: otherRead,
      initialData: 'initial',
      staleTime: Infinity,
    })
    const stopOther = other.subscribe(() => undefined)
    await invalidateMemberQueries(client, 'org', kind)
    for (const { key, read, unsubscribe } of reads) {
      expect(read).toHaveBeenCalledTimes(expected.some((item) => item === key) ? 1 : 0)
      unsubscribe()
    }
    expect(otherRead).not.toHaveBeenCalled()
    stopOther()
    client.clear()
  })
})
