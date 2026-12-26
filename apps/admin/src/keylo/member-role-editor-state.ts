import { useState } from 'react'

import { KeyloError, keyloClient } from './client'
import type { Member, MemberRoles, Role } from './contracts'
import { useFeedback } from './feedback'
import { recoveryNotice, type MemberNotice, type RoleResume } from './member-operation'
import { rebaseRoleDraft, roleChanges, toggleRole } from './member-role-logic'
import { readScopedOperation, scopedProtectedWrite, useOperationScope } from './member-write'
import { createOperationId, executeOperation } from './operation'
import { useOrgAccess } from './org-access'

export type DraftData = { binding: { data: MemberRoles; etag: string }; roles: Role[] }

export function useRoleDraft(
  initial: DraftData,
  reload: () => Promise<DraftData>,
  resume?: RoleResume,
) {
  const restored =
    resume && rebaseRoleDraft(resume.original, resume.selected, initial.binding.data, initial.roles)
  const [binding, setBinding] = useState(initial.binding)
  const [roles, setRoles] = useState(initial.roles)
  const [selected, setSelected] = useState(restored?.selected ?? initial.binding.data.role_ids)
  const [review, setReview] = useState(false)
  const [needsRefresh, setNeedsRefresh] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [blocked, setBlocked] = useState(Boolean(restored?.blocked.length))
  const changes = roleChanges(binding.data, selected)
  const changed = Boolean(changes.granted.length || changes.removed.length)
  const incomplete = selected.some((id) => !roles.some((role) => role.id === id && role.grantable))

  async function refreshDraft(check: () => void) {
    setNeedsRefresh(true)
    const latest = await reload()
    check()
    const rebased = rebaseRoleDraft(binding.data, selected, latest.binding.data, latest.roles)
    setBinding(latest.binding)
    setRoles(latest.roles)
    setSelected(rebased.selected)
    setBlocked(rebased.blocked.length > 0)
    setConflict(true)
    setNeedsRefresh(false)
    setReview(false)
  }

  return {
    binding,
    roles,
    selected,
    review,
    setReview,
    needsRefresh,
    conflict,
    blocked,
    changed,
    incomplete,
    refreshDraft,
    toggle: (id: string) => setSelected((old) => toggleRole(binding.data, old, roles, id)),
  }
}

export function useRoleSubmission({
  organizationId,
  member,
  draft,
  onClose,
  publish,
  setOpen,
}: {
  organizationId: string
  member: Member
  draft: ReturnType<typeof useRoleDraft>
  onClose: () => void
  publish: (notice: MemberNotice) => void
  setOpen: (open: boolean) => void
}) {
  const feedback = useFeedback()
  const begin = useOperationScope()
  const { handleError } = useOrgAccess()

  function retryRefresh() {
    void feedback.run(async () => {
      const scope = begin()
      try {
        await draft.refreshDraft(scope.check)
      } finally {
        scope.end()
      }
    })
  }

  function confirm() {
    const operationId = createOperationId()
    const input = { role_ids: [...draft.selected] }
    const etag = draft.binding.etag
    void feedback.run(async () => {
      const scope = begin()
      try {
        const result = await executeOperation(
          operationId,
          () =>
            scopedProtectedWrite(
              scope,
              (proof) =>
                keyloClient.replaceMemberRoles(
                  organizationId,
                  member.id,
                  input,
                  etag,
                  operationId,
                  proof,
                ),
              () => setOpen(false),
            ),
          readScopedOperation(scope),
          { signal: scope.signal },
        )
        scope.check()
        if (result.status === 'failed') {
          const failure = result.operation.error
          const status = ['precondition_failed', 'version_conflict'].includes(failure.code)
            ? 412
            : 409
          throw new KeyloError(status, failure)
        }
        const notice: MemberNotice = {
          kind: 'roles',
          operationId,
          status: 'success',
          memberUserId: member.user_id,
          resume: { member, original: draft.binding.data, selected: [...draft.selected] },
        }
        publish(result.status === 'written' ? notice : recoveryNotice(notice, result))
        onClose()
      } catch (error) {
        if (scope.signal.aborted) {
          return
        }
        if (error instanceof KeyloError && error.status === 410) {
          publish({
            kind: 'roles',
            operationId,
            status: 'unknown',
            reason: 'expired',
            memberUserId: member.user_id,
          })
          onClose()
          return
        }
        setOpen(true)
        draft.setReview(false)
        if (error instanceof KeyloError && (error.status === 409 || error.status === 412)) {
          publish({ kind: 'roles', operationId, status: 'failed', error })
        }
        if (error instanceof KeyloError && error.status === 412) {
          await draft.refreshDraft(scope.check)
          return
        }
        if (error instanceof KeyloError && error.code === 'step_up_cancelled') {
          return
        }
        await handleError(error)
        throw error
      } finally {
        scope.end()
      }
    })
  }

  return { feedback, confirm, retryRefresh }
}
