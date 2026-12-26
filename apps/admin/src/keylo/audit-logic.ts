import { hasControl } from './account-validation'
import { operationIdSchema, type AuditParams } from './contracts'

export type AuditDraft = {
  operation: string
  request: string
  actor: string
  target: string
  from: string
  to: string
}

export const emptyAuditDraft: AuditDraft = {
  operation: '',
  request: '',
  actor: '',
  target: '',
  from: '',
  to: '',
}

/** 深链只读取唯一且符合接口格式的操作 ID。其余条件由用户填写。 */
export function initialAuditOperation(search: string) {
  const values = new URLSearchParams(search).getAll('operation_id')
  return values.length === 1 && operationIdSchema.safeParse(values[0]).success ? values[0]! : ''
}

/** 将本地时间转换为带时区的查询值。起点包含，终点不包含。 */
export function buildAuditFilters(
  draft: AuditDraft,
): { params: AuditParams; invalid?: never } | { invalid: keyof AuditDraft; params?: never } {
  const params: AuditParams = {}
  const ids = [
    ['operation', 'operation_id'],
    ['request', 'request_id'],
    ['actor', 'actor_id'],
    ['target', 'target_id'],
  ] as const
  for (const [field, key] of ids) {
    if (hasControl(draft[field])) {
      return { invalid: field }
    }
    const value = draft[field].trim()
    if (field === 'operation' && value && !operationIdSchema.safeParse(value).success) {
      return { invalid: field }
    }
    if (value) {
      params[key] = value
    }
  }
  for (const field of ['from', 'to'] as const) {
    if (draft[field]) {
      const time = new Date(draft[field])
      if (!Number.isFinite(time.getTime())) {
        return { invalid: field }
      }
      params[field] = time.toISOString()
    }
  }
  if (params.from && params.to && params.from >= params.to) {
    return { invalid: 'to' }
  }
  return { params }
}
