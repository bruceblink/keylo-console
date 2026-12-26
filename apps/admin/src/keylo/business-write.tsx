import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { type BusinessScope } from './business-access'
import {
  finishBusinessReceipt,
  protectedReceiptRead,
  ReceiptAccessError,
  receiptKey,
  receiptOwner,
  useBusinessReceipts,
  type PendingReceipt,
} from './business-receipts'
import { KeyloError } from './client'
import { ErrorNotice, useFeedback } from './feedback'
import { readScopedOperation, useOperationScope, scopedProtectedWrite } from './member-write'
import { PageLink } from './navigation'
import {
  createOperationId,
  executeOperation,
  recoverOperation,
  type OperationRecovery,
} from './operation'
import { useOrgAccess } from './org-access'
import { keyloQueries, useKeylo } from './store'

export type BusinessResource =
  | 'dictionaries'
  | 'parameters'
  | 'announcements'
  | 'files'
  | 'jobs'
  | 'approvals'
  | 'approval-workflow'

export function businessKey(scope: BusinessScope, resource: BusinessResource) {
  return [
    'keylo',
    'business',
    scope.type,
    scope.type === 'organization' ? scope.organizationId : '',
    resource,
  ] as const
}

function refreshBusiness(scope: BusinessScope, resource: BusinessResource) {
  return keyloQueries.invalidateQueries({
    predicate: ({ queryKey }) => {
      if (queryKey[0] !== 'keylo') {
        return false
      }
      if (queryKey[1] === 'business') {
        const related =
          queryKey[4] === resource ||
          (resource === 'approvals' && queryKey[4] === 'announcements') ||
          (resource === 'announcements' && queryKey[4] === 'approvals') ||
          (resource === 'jobs' && queryKey[4] === 'dictionaries')
        return (
          related &&
          (scope.type === 'platform' ||
            (queryKey[2] === 'organization' && queryKey[3] === scope.organizationId))
        )
      }
      if (queryKey[1] === 'workbench' || queryKey[1] === 'published-announcements') {
        return (
          scope.type === 'platform' ||
          (queryKey[2] === 'organization' && queryKey[3] === scope.organizationId)
        )
      }
      return false
    },
  })
}

type Notice = { id: string; result: OperationRecovery | { status: 'written' } }
type WriteOptions = {
  onSuccess: () => void
  onConflict: () => Promise<unknown>
  onVerification: () => void
}

function pendingReceipt(id: string, result?: OperationRecovery): PendingReceipt {
  if (result?.status === 'processing') {
    return { id, reason: 'processing' }
  }
  if (result?.status === 'unavailable') {
    return { id, reason: result.reason }
  }
  if (result?.status === 'rate_limited') {
    return { id, reason: 'rate_limited', retryAfter: result.retryAfter }
  }
  return { id, reason: 'unknown' }
}

function receiptNotice(receipt: PendingReceipt): Notice {
  const { id, reason, retryAfter } = receipt
  if (reason === 'processing') {
    return { id, result: { status: 'processing', operation_id: id } }
  }
  if (reason === 'rate_limited') {
    return { id, result: { status: 'rate_limited', operation_id: id, retryAfter } }
  }
  return { id, result: { status: 'unavailable', operation_id: id, reason } }
}

function useReceiptQuery(
  notice: Notice | undefined,
  receiptId: string | undefined,
  successAction: (() => void) | undefined,
  completed: (id: string, action?: () => void) => void,
  setNotice: (notice?: Notice) => void,
  feedback: ReturnType<typeof useFeedback>,
) {
  const begin = useOperationScope()
  const { handleError } = useOrgAccess()
  function query() {
    if (!notice || !receiptId) {
      return
    }
    void feedback.run(async () => {
      const scopeTask = begin()
      try {
        const result = await recoverOperation(notice.id, readScopedOperation(scopeTask), {
          signal: scopeTask.signal,
        })
        scopeTask.check()
        if (result.status === 'completed') {
          completed(notice.id, successAction)
        } else if (result.status === 'failed') {
          useBusinessReceipts.getState().remove(receiptId)
          setNotice({ id: notice.id, result })
        } else {
          useBusinessReceipts.getState().put(receiptId, pendingReceipt(notice.id, result))
        }
      } catch (error) {
        if (!scopeTask.signal.aborted) {
          await handleError(error)
          throw error
        }
      } finally {
        scopeTask.end()
      }
    })
  }
  return query
}

/** 保留原操作 ID。结果不明时只查询回执，冲突后刷新记录并等待用户确认。 */
export function useBusinessWrite(scope: BusinessScope, resource: BusinessResource) {
  const feedback = useFeedback()
  const { handleError } = useOrgAccess()
  const begin = useOperationScope()
  const session = useKeylo((state) => state.session)
  const receiptId = receiptKey(session, scope, resource)
  const pending = useBusinessReceipts((state) =>
    receiptId ? state.receipts[receiptId] : undefined,
  )
  const [localNotice, setLocalNotice] = useState<{ owner: string; notice: Notice }>()
  const setNotice = (next?: Notice) =>
    setLocalNotice(
      next ? { owner: receiptOwner(useKeylo.getState().session), notice: next } : undefined,
    )
  const notice = receiptId
    ? ((localNotice?.owner === receiptOwner(session) ? localNotice.notice : undefined) ??
      (pending ? receiptNotice(pending) : undefined))
    : undefined
  const [conflict, setConflict] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [successAction, setSuccessAction] = useState<() => void>()

  function completed(id: string, action?: () => void) {
    setNotice({ id, result: { status: 'written' } })
    void refreshBusiness(scope, resource)
    if (receiptId) {
      finishBusinessReceipt(receiptId, action)
    }
  }

  function submit<T>(write: (id: string, proof?: string) => Promise<T>, options: WriteOptions) {
    if (!receiptId || pending) {
      return
    }
    void feedback.run(async () => {
      const scopeTask = begin()
      const id = createOperationId()
      setConflict(false)
      setNotice(undefined)
      setSuccessAction(() => options.onSuccess)
      try {
        scopeTask.check()
        useBusinessReceipts.getState().put(receiptId, pendingReceipt(id))
        const result = await executeOperation(
          id,
          () =>
            scopedProtectedWrite(
              scopeTask,
              (proof) => write(id, proof),
              () => {
                setVerifying(true)
                options.onVerification()
              },
            ),
          protectedReceiptRead(readScopedOperation(scopeTask)),
          { signal: scopeTask.signal },
        )
        scopeTask.check()
        if (result.status === 'written' || result.status === 'completed') {
          completed(id, options.onSuccess)
        } else if (result.status === 'failed') {
          useBusinessReceipts.getState().remove(receiptId)
          setNotice({ id, result })
        } else {
          useBusinessReceipts.getState().put(receiptId, pendingReceipt(id, result))
        }
      } catch (error) {
        if (scopeTask.signal.aborted) {
          return
        }
        if (error instanceof ReceiptAccessError) {
          await handleError(error.failure)
          throw error.failure
        }
        useBusinessReceipts.getState().remove(receiptId)
        if (
          error instanceof KeyloError &&
          (error.status === 412 || error.code === 'version_conflict')
        ) {
          setConflict(true)
          await options.onConflict()
        }
        await handleError(error)
        throw error
      } finally {
        setVerifying(false)
        scopeTask.end()
      }
    })
  }

  const query = useReceiptQuery(notice, receiptId, successAction, completed, setNotice, feedback)

  return {
    submit,
    query,
    notice,
    conflict,
    feedback,
    verifying,
    blocked: Boolean(pending),
    scope,
    refresh: () => refreshBusiness(scope, resource),
  }
}

function businessErrorHint(error: unknown) {
  if (!(error instanceof KeyloError)) {
    return undefined
  }
  switch (error.code) {
    case 'dictionary_exists':
      return m.business_dictionary_exists()
    case 'override_disabled':
      return m.business_override_disabled()
    case 'invalid_transition':
      return m.business_invalid_transition()
    case 'announcement_expired':
      return m.business_announcement_expired()
    case 'idempotency_conflict':
      return m.keylo_error_idempotency()
    default:
      return undefined
  }
}

function CopyReceiptId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      type="button"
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

export function BusinessWriteNotice({ writer }: { writer: ReturnType<typeof useBusinessWrite> }) {
  const { notice, conflict, feedback } = writer
  const session = useKeylo((state) => state.session)
  const auditAllowed =
    writer.scope.type === 'platform'
      ? session?.platform_permissions.includes('platform.audit.read')
      : session?.active_organization_id === writer.scope.organizationId &&
        session.permissions.includes('organization.audit.read')
  const hint = businessErrorHint(feedback.error)
  return (
    <>
      {conflict && <p role="alert">{m.business_conflict()}</p>}
      {hint && <p role="alert">{hint}</p>}
      <ErrorNotice error={feedback.error} seconds={feedback.seconds} />
      {notice && (
        <section className="bg-card grid min-w-0 gap-2 rounded-xl border p-4">
          <p role={notice.result.status === 'written' ? 'status' : 'alert'}>
            {notice.result.status === 'written'
              ? m.business_saved()
              : notice.result.status === 'unavailable' && notice.result.reason === 'expired'
                ? m.keylo_operation_expired()
                : notice.result.status === 'failed'
                  ? m.keylo_operation_failed()
                  : m.keylo_operation_unknown()}
          </p>
          <p className="text-sm break-all">
            {m.keylo_operation_id()} · {notice.id}
          </p>
          <CopyReceiptId id={notice.id} />
          {notice.result.status === 'unavailable' && notice.result.reason === 'expired' && (
            <Button type="button" variant="outline" onClick={() => void writer.refresh()}>
              {m.keylo_data_refresh()}
            </Button>
          )}
          {writer.blocked && (
            <div className="flex flex-wrap gap-2">
              {auditAllowed && (
                <Button
                  variant="outline"
                  render={
                    <PageLink
                      href={`${writer.scope.type === 'platform' ? '/platform/audit' : '/organization/audit'}?operation_id=${encodeURIComponent(notice.id)}`}
                    />
                  }
                >
                  {m.keylo_operation_audit()}
                </Button>
              )}
            </div>
          )}
          {notice.result.status !== 'written' && notice.result.status !== 'failed' && (
            <Button type="button" variant="outline" disabled={feedback.busy} onClick={writer.query}>
              {m.keylo_operation_query()}
            </Button>
          )}
        </section>
      )}
    </>
  )
}
