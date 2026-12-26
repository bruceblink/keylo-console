import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { KeyloError } from './client'
import type { Invitation, Member, MemberRoles, OperationCompleted } from './contracts'
import { ErrorNotice, useFeedback, useRetrySeconds } from './feedback'
import { invalidateMemberQueries } from './member-queries'
import { readScopedOperation, useOperationScope } from './member-write'
import { navigate } from './navigation'
import { recoverOperation, type OperationRecovery } from './operation'
import { Can, useOrgAccess } from './org-access'
import { keyloQueries, useKeylo } from './store'

export type MemberNotice = {
  kind: 'roles' | 'invitation'
  operationId: string
  status: 'success' | 'delivery_failed' | 'unknown' | 'failed'
  memberUserId?: string
  expiresAt?: string
  error?: unknown
  reason?: 'not_found' | 'expired' | 'unknown' | 'processing' | 'rate_limited'
  retryAfter?: number
  checkedAt?: number
  resume?: RoleResume
}

export type RoleResume = { member: Member; original: MemberRoles; selected: string[] }

export function invitationNotice(operationId: string, invitation: Invitation): MemberNotice {
  return {
    kind: 'invitation',
    operationId,
    status: invitation.delivery_status === 'sent' ? 'success' : 'delivery_failed',
    expiresAt: invitation.expires_at,
  }
}

/** 回执不包含邀请邮箱或到期时间，只展示服务实际返回的交付状态。 */
function completedNotice(notice: MemberNotice, operation: OperationCompleted): MemberNotice {
  if (notice.kind === 'invitation' && !operation.delivery_status) {
    return { ...notice, status: 'unknown' }
  }
  return {
    ...notice,
    status: operation.delivery_status === 'failed' ? 'delivery_failed' : 'success',
  }
}

export function recoveryNotice(notice: MemberNotice, result: OperationRecovery): MemberNotice {
  switch (result.status) {
    case 'completed':
      return completedNotice({ ...notice, resume: undefined, reason: undefined }, result.operation)
    case 'failed':
      return { ...notice, status: 'failed', error: new KeyloError(409, result.operation.error) }
    case 'processing':
      return { ...notice, status: 'unknown', reason: 'processing' }
    case 'unavailable':
      return { ...notice, status: 'unknown', reason: result.reason }
    case 'rate_limited':
      return {
        ...notice,
        status: 'unknown',
        reason: 'rate_limited',
        retryAfter: result.retryAfter,
        checkedAt: Date.now(),
      }
  }
}

export function useMemberNotice(organizationId: string) {
  const [notice, setNotice] = useState<MemberNotice>()
  const [acknowledged, setAcknowledged] = useState(false)
  const { refreshSession } = useOrgAccess()

  function publish(next: MemberNotice) {
    setNotice(next)
    setAcknowledged(false)
    if (next.status === 'success' || next.status === 'delivery_failed') {
      void invalidateMemberQueries(keyloQueries, organizationId, next.kind)
      if (next.kind === 'roles' && next.memberUserId === useKeylo.getState().session?.user.id) {
        const version = useKeylo.getState().scopeVersion
        void refreshSession().catch((error: unknown) => {
          const state = useKeylo.getState()
          if (state.scopeVersion === version && state.session) {
            state.setOrganizationUncertain(true)
            void keyloQueries.cancelQueries()
            keyloQueries.clear()
            setNotice({ ...next, error })
          }
        })
      }
    }
  }
  return { notice, publish, acknowledged, acknowledge: () => setAcknowledged(true) }
}

function noticeMessage(notice: MemberNotice) {
  if (notice.status === 'unknown') {
    switch (notice.reason) {
      case 'expired':
        return m.keylo_operation_expired()
      case 'not_found':
        return m.keylo_operation_not_found()
      case 'rate_limited':
        return m.keylo_operation_rate_limited()
      default:
        return m.keylo_operation_unknown()
    }
  }
  if (notice.status === 'failed') {
    return m.keylo_operation_failed()
  }
  if (notice.status === 'delivery_failed') {
    return m.keylo_invite_failed()
  }
  return notice.kind === 'roles' ? m.keylo_member_updated() : m.keylo_invite_sent()
}

function CopyOperationId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={() => {
        void navigator.clipboard
          .writeText(id)
          .then(() => setCopied(true))
          .catch(() => setCopied(false))
      }}
    >
      {copied ? m.keylo_operation_copied() : m.keylo_operation_copy()}
    </Button>
  )
}

export function MemberOperationNotice({
  notice,
  publish,
  acknowledged,
  acknowledge,
  onResume,
  canResume,
}: {
  notice: MemberNotice
  publish: (notice: MemberNotice) => void
  acknowledged: boolean
  acknowledge: () => void
  onResume: (resume: RoleResume, error: unknown, trigger: HTMLButtonElement) => void
  canResume: boolean
}) {
  const { handleError, can } = useOrgAccess()
  const feedback = useFeedback()
  const begin = useOperationScope()
  const rateError =
    notice.reason === 'rate_limited'
      ? new KeyloError(
          429,
          { code: 'rate_limited', message: '', request_id: '' },
          notice.retryAfter,
        )
      : undefined
  const retrySeconds = useRetrySeconds(rateError, notice.checkedAt ?? 0)
  function query() {
    void feedback.run(async () => {
      const scope = begin()
      try {
        const result = await recoverOperation(notice.operationId, readScopedOperation(scope), {
          signal: scope.signal,
        })
        scope.check()
        publish(recoveryNotice(notice, result))
      } catch (error) {
        if (scope.signal.aborted) {
          return
        }
        await handleError(error)
        throw error
      } finally {
        scope.end()
      }
    })
  }
  return (
    <section className="bg-card grid min-w-0 gap-3 rounded-xl border p-4">
      <p role={notice.status === 'success' ? 'status' : 'alert'} className="font-medium">
        {noticeMessage(notice)}
      </p>
      {notice.expiresAt && (
        <p className="text-muted-foreground text-sm tabular-nums">
          {m.keylo_invite_expiry({ time: formatDateTime(notice.expiresAt) })}
        </p>
      )}
      {retrySeconds > 0 && (
        <p className="text-muted-foreground text-sm">{m.keylo_wait({ seconds: retrySeconds })}</p>
      )}
      <ErrorNotice error={notice.error ?? feedback.error} seconds={feedback.seconds} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{m.keylo_operation_id()}</span>
        <span className="break-all tabular-nums">{notice.operationId}</span>
        <CopyOperationId id={notice.operationId} />
        {notice.status === 'unknown' && notice.reason !== 'expired' && (
          <Button
            type="button"
            variant="outline"
            onClick={query}
            disabled={feedback.busy || Boolean(feedback.seconds) || Boolean(retrySeconds)}
          >
            {m.keylo_operation_query()}
          </Button>
        )}
        {notice.status === 'failed' && notice.resume && canResume && (
          <Button
            type="button"
            variant="outline"
            onClick={(event) => {
              if (notice.resume) {
                onResume(notice.resume, notice.error, event.currentTarget)
              }
            }}
          >
            {m.keylo_member_restore_draft()}
          </Button>
        )}
        {notice.status === 'unknown' && !acknowledged && (
          <Button type="button" variant="outline" onClick={acknowledge}>
            {m.keylo_operation_acknowledge()}
          </Button>
        )}
        {can('organization.audit.read') && (
          <Can permission="organization.audit.read">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                navigate(
                  `/organization/audit?operation_id=${encodeURIComponent(notice.operationId)}`,
                )
              }
            >
              {m.keylo_operation_audit()}
            </Button>
          </Can>
        )}
      </div>
    </section>
  )
}
