import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'

import { keyloClient } from './client'
import type { Member } from './contracts'
import { ErrorNotice, useRetrySeconds } from './feedback'
import type { MemberNotice, RoleResume } from './member-operation'
import { organizationKey, readOrganization, readRoleCatalog } from './member-queries'
import { useRoleDraft, useRoleSubmission, type DraftData } from './member-role-editor-state'
import { RoleChoices, RoleReview } from './member-role-fields'
import { useOrgAccess } from './org-access'

function RoleEditor({
  organizationId,
  member,
  initial,
  editable,
  resume,
  reload,
  retrySeconds,
  onClose,
  publish,
}: {
  organizationId: string
  member: Member
  initial: DraftData
  editable: boolean
  resume?: { draft: RoleResume; error: unknown }
  reload: () => Promise<DraftData>
  retrySeconds: number
  onClose: () => void
  publish: (notice: MemberNotice) => void
}) {
  const draft = useRoleDraft(initial, reload, resume?.draft)
  const [open, setOpen] = useState(true)
  const [restoredError, setRestoredError] = useState(resume?.error)
  const { feedback, confirm, retryRefresh } = useRoleSubmission({
    organizationId,
    member,
    draft,
    onClose,
    publish,
    setOpen,
  })
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !feedback.busy) {
          onClose()
        }
      }}
    >
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{m.keylo_member_roles_title()}</DialogTitle>
          <DialogDescription>{m.keylo_member_roles_description()}</DialogDescription>
        </DialogHeader>
        <p className="font-medium wrap-anywhere">{member.name}</p>
        {resume && (
          <p role="status" className="text-muted-foreground text-sm">
            {m.keylo_member_draft_restored()}
          </p>
        )}
        {draft.conflict && (
          <p role="alert" className="text-muted-foreground text-sm">
            {m.keylo_member_conflict()}
          </p>
        )}
        {draft.blocked && (
          <p role="alert" className="text-destructive text-sm">
            {m.keylo_member_blocked()}
          </p>
        )}
        <ErrorNotice error={feedback.error ?? restoredError} seconds={feedback.seconds} />
        {draft.needsRefresh || draft.incomplete ? (
          <Button
            variant="outline"
            disabled={feedback.busy || Boolean(retrySeconds)}
            onClick={retryRefresh}
          >
            {m.keylo_member_reload()}
          </Button>
        ) : draft.review ? (
          <RoleReview current={draft.binding.data} selected={draft.selected} roles={draft.roles} />
        ) : (
          <RoleChoices
            current={draft.binding.data}
            selected={draft.selected}
            roles={draft.roles}
            editable={editable}
            onToggle={draft.toggle}
          />
        )}
        <DialogFooter>
          <Button
            variant="outline"
            disabled={feedback.busy}
            onClick={draft.review ? () => draft.setReview(false) : onClose}
          >
            {draft.review ? m.keylo_member_back() : m.keylo_cancel()}
          </Button>
          {editable &&
            !draft.needsRefresh &&
            !draft.incomplete &&
            (draft.review ? (
              draft.changed && (
                <Button disabled={feedback.busy || Boolean(feedback.seconds)} onClick={confirm}>
                  {m.keylo_member_confirm()}
                </Button>
              )
            ) : (
              <Button
                disabled={feedback.busy}
                onClick={() => {
                  setRestoredError(undefined)
                  draft.setReview(true)
                }}
              >
                {m.keylo_member_review()}
              </Button>
            ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function MemberRolesDialog({
  organizationId,
  member,
  allowEdit,
  resume,
  onClose,
  publish,
}: {
  organizationId: string
  member: Member
  allowEdit: boolean
  resume?: { draft: RoleResume; error: unknown }
  onClose: () => void
  publish: (notice: MemberNotice) => void
}) {
  const { can, handleError } = useOrgAccess()
  const dialogId = useId()
  const canReadCatalog = can('organization.roles.read')
  const binding = useQuery({
    queryKey: [...organizationKey(organizationId), 'member-roles', member.id, dialogId],
    queryFn: ({ signal }) =>
      readOrganization(
        () => keyloClient.getMemberRoles(organizationId, member.id, signal),
        handleError,
      ),
    enabled: can('organization.members.roles.read'),
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const catalog = useQuery({
    queryKey: [...organizationKey(organizationId), 'roles', 'catalog', dialogId],
    queryFn: ({ signal }) =>
      readOrganization(() => readRoleCatalog(organizationId, signal), handleError),
    enabled: canReadCatalog,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const bindingSeconds = useRetrySeconds(binding.error, binding.errorUpdatedAt)
  const catalogSeconds = useRetrySeconds(catalog.error, catalog.errorUpdatedAt)
  const seconds = Math.max(bindingSeconds, catalogSeconds)

  async function reload(): Promise<DraftData> {
    const [nextBinding, nextCatalog] = await Promise.all([
      binding.refetch({ throwOnError: true }),
      canReadCatalog ? catalog.refetch({ throwOnError: true }) : Promise.resolve(undefined),
    ])
    if (!nextBinding.data || (canReadCatalog && !nextCatalog?.data)) {
      throw new Error('角色数据不可用')
    }
    return { binding: nextBinding.data, roles: nextCatalog?.data ?? [] }
  }

  if (binding.data && (!canReadCatalog || catalog.data)) {
    return (
      <RoleEditor
        organizationId={organizationId}
        member={member}
        initial={{ binding: binding.data, roles: catalog.data ?? [] }}
        editable={allowEdit && canReadCatalog && can('organization.members.roles.write')}
        resume={resume}
        reload={reload}
        retrySeconds={seconds}
        onClose={onClose}
        publish={publish}
      />
    )
  }
  const error = binding.error ?? catalog.error
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) {
          onClose()
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.keylo_member_roles_title()}</DialogTitle>
          <DialogDescription>{m.keylo_member_roles_description()}</DialogDescription>
        </DialogHeader>
        {error ? (
          <>
            <ErrorNotice error={error} seconds={seconds} />
            <Button
              variant="outline"
              disabled={Boolean(seconds) || binding.isFetching || catalog.isFetching}
              onClick={() => {
                void binding.refetch()
                if (canReadCatalog) {
                  void catalog.refetch()
                }
              }}
            >
              {m.keylo_retry()}
            </Button>
          </>
        ) : (
          <p role="status">{m.keylo_loading()}</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {m.keylo_cancel()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
