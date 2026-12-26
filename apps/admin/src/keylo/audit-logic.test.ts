import { expect, it } from 'vitest'

import { buildAuditFilters, initialAuditOperation } from './audit-logic'

const empty = { operation: '', request: '', actor: '', target: '', from: '', to: '' }

it('深链只接受一个有效操作 ID，不读取其他参数', () => {
  const id = 'operation-1234567890123'
  expect(initialAuditOperation(`?operation_id=${id}&password=secret`)).toBe(id)
  expect(initialAuditOperation(`?operation_id=${id}&operation_id=${id}`)).toBe('')
  expect(initialAuditOperation('?operation_id=short')).toBe('')
})

it('筛选值按接口字段发送，空值不发送', () => {
  expect(
    buildAuditFilters({ ...empty, operation: 'operation-1234567890123', actor: ' actor-1 ' }),
  ).toEqual({ params: { operation_id: 'operation-1234567890123', actor_id: 'actor-1' } })
  expect(buildAuditFilters({ ...empty, operation: 'bad' })).toEqual({ invalid: 'operation' })
  expect(buildAuditFilters({ ...empty, request: 'abc\nxyz' })).toEqual({ invalid: 'request' })
})

it('时间转换为带时区的半开区间并拒绝空区间', () => {
  const from = '2026-12-01T10:00'
  const to = '2026-12-01T11:00'
  expect(buildAuditFilters({ ...empty, from, to })).toEqual({
    params: { from: new Date(from).toISOString(), to: new Date(to).toISOString() },
  })
  expect(buildAuditFilters({ ...empty, from, to: from })).toEqual({ invalid: 'to' })
  expect(buildAuditFilters({ ...empty, from: 'invalid' })).toEqual({ invalid: 'from' })
})
