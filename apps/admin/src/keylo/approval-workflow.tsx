import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { reviewerEligible } from './approval-logic'
import { type BusinessScope } from './business-access'
import { BusinessField, BusinessPage } from './business-ui'
import { businessKey, BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import type { Member } from './contracts'
import { ErrorNotice } from './feedback'
import { readRoleCatalog } from './member-queries'
import { useOrgAccess } from './org-access'
import { useKeylo } from './store'

async function eligibleReviewers(org: string, signal: AbortSignal) {
  const roles = await readRoleCatalog(org, signal)
  async function readMembers(members: Member[]): Promise<Member[]> {
    if (!members.length) {
      return []
    }
    const batch = await Promise.all(
      members.slice(0, 10).map(async (member) => {
        if (member.status !== 'active') {
          return undefined
        }
        const { data: binding } = await keyloClient.getMemberRoles(org, member.id, signal)
        const assigned = [
          ...roles.filter((role) => binding.role_ids.includes(role.id)),
          ...binding.protected_roles,
        ]
        return reviewerEligible(
          member.status,
          assigned.flatMap((role) => role.permissions),
        )
          ? member
          : undefined
      }),
    )
    const eligible = batch.filter((member): member is Member => member !== undefined)
    return [...eligible, ...(await readMembers(members.slice(10)))]
  }
  async function readPage(page: number): Promise<Member[]> {
    const result = await keyloClient.listOrganizationMembers(org, { page, page_size: 100 }, signal)
    const members = await readMembers(result.items)
    if (page < result.pagination.total_pages) {
      return [...members, ...(await readPage(page + 1))]
    }
    return members
  }
  return readPage(1)
}

export function ApprovalWorkflowPage({ scope }: { scope: BusinessScope }) {
  if (scope.type !== 'organization') {
    return null
  }
  return <OrganizationWorkflow key={scope.organizationId} scope={scope} />
}

function useWorkflowReads(scope: Extract<BusinessScope, { type: 'organization' }>) {
  const { can, handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const canManage = can('organization.approvals.manage')
  const canReadMembers =
    can('organization.members.read') &&
    can('organization.members.roles.read') &&
    can('organization.roles.read')
  const query = useQuery({
    queryKey: [...businessKey(scope, 'approval-workflow'), version, 'workflow'],
    enabled: canManage,
    queryFn: async ({ signal }) => {
      try {
        return await keyloClient.getAnnouncementApprovalWorkflow(scope.organizationId, signal)
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
  })
  const members = useQuery({
    queryKey: [...businessKey(scope, 'approval-workflow'), version, 'reviewers'],
    enabled: canManage && canReadMembers,
    queryFn: async ({ signal }) => {
      try {
        return await eligibleReviewers(scope.organizationId, signal)
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
  })
  return { canReadMembers, canManage, query, members }
}

function useOrganizationWorkflow({
  scope,
}: {
  scope: Extract<BusinessScope, { type: 'organization' }>
}) {
  const { canReadMembers, canManage, query, members } = useWorkflowReads(scope)
  const [selected, setSelected] = useState<string>()
  const [confirmation, setConfirmation] = useState<{
    action: 'publish' | 'deactivate'
    etag: string
  }>()
  const writer = useBusinessWrite(scope, 'approval-workflow')
  const workflow = query.data?.data
  const reviewer = selected ?? workflow?.draft?.reviewer_member_id ?? ''
  const changed = reviewer !== (workflow?.draft?.reviewer_member_id ?? '')
  const ready = Boolean(
    canManage && query.data && !query.isFetching && !writer.feedback.busy && !writer.blocked,
  )

  function save() {
    if (!ready || !query.data || !reviewer || !changed) {
      return
    }
    const etag = query.data.etag
    writer.submit(
      (operation, proof) =>
        keyloClient.replaceAnnouncementApprovalDraft(
          scope.organizationId,
          { reviewer_member_id: reviewer },
          etag,
          operation,
          proof,
        ),
      {
        onSuccess: () => setSelected(undefined),
        onVerification: () => undefined,
        onConflict: async () => {
          setSelected(undefined)
          setConfirmation(undefined)
          return query.refetch()
        },
      },
    )
  }

  function confirm() {
    if (!ready || !query.data || !confirmation || confirmation.etag !== query.data.etag) {
      return
    }
    const etag = query.data.etag
    const action = confirmation.action
    if (action === 'publish' && (!workflow?.draft || changed)) {
      return
    }
    if (action === 'deactivate' && !workflow?.active) {
      return
    }
    writer.submit(
      (operation, proof) =>
        action === 'publish'
          ? keyloClient.publishAnnouncementApprovalWorkflow(
              scope.organizationId,
              etag,
              operation,
              proof,
            )
          : keyloClient.deactivateAnnouncementApprovalWorkflow(
              scope.organizationId,
              etag,
              operation,
              proof,
            ),
      {
        onSuccess: () => {
          setConfirmation(undefined)
          setSelected(undefined)
        },
        onVerification: () => undefined,
        onConflict: async () => {
          setConfirmation(undefined)
          setSelected(undefined)
          return query.refetch()
        },
      },
    )
  }

  return {
    canReadMembers,
    query,
    members,
    writer,
    workflow,
    reviewer,
    changed,
    ready,
    selected,
    setSelected,
    confirmation,
    setConfirmation,
    save,
    confirm,
  }
}

function OrganizationWorkflow({
  scope,
}: {
  scope: Extract<BusinessScope, { type: 'organization' }>
}) {
  const {
    canReadMembers,
    query,
    members,
    writer,
    workflow,
    reviewer,
    changed,
    ready,
    setSelected,
    confirmation,
    setConfirmation,
    save,
    confirm,
  } = useOrganizationWorkflow({ scope })

  return (
    <BusinessPage
      title={m.keylo_approval_workflow_page()}
      description={m.keylo_approval_workflow_description()}
    >
      <BusinessWriteNotice writer={writer} />
      {query.isPending && <p role="status">{m.keylo_loading()}</p>}
      <ErrorNotice error={query.error} />
      {query.isError && (
        <Button variant="outline" onClick={() => void query.refetch()}>
          {m.keylo_retry()}
        </Button>
      )}
      {workflow && (
        <section className="bg-card grid gap-4 rounded-xl border p-4">
          <p role="status">
            {workflow.active
              ? `${m.keylo_approval_workflow_active()} · ${m.keylo_approval_version()} ${workflow.active.version} · ${workflow.active.reviewer_member_id}`
              : m.keylo_approval_workflow_inactive()}
          </p>
          <p>
            {m.keylo_approval_workflow_draft()} · {workflow.draft?.reviewer_member_id ?? '—'}
          </p>
          <BusinessField
            id="approval-reviewer"
            label={
              canReadMembers
                ? m.keylo_approval_workflow_select()
                : m.keylo_approval_workflow_manual()
            }
          >
            {canReadMembers ? (
              <select
                id="approval-reviewer"
                className="border-input bg-background h-10 rounded-md border px-3"
                value={reviewer}
                disabled={!ready || members.isPending || members.isError}
                onChange={(event) => {
                  setSelected(event.target.value)
                  setConfirmation(undefined)
                }}
              >
                <option value="">—</option>
                {reviewer && !members.data?.some((member) => member.id === reviewer) && (
                  <option value={reviewer}>{reviewer}</option>
                )}
                {members.data?.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name} · {member.id}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                id="approval-reviewer"
                value={reviewer}
                onChange={(event) => setSelected(event.target.value)}
              />
            )}
          </BusinessField>
          {canReadMembers && members.isPending && <p role="status">{m.keylo_loading()}</p>}
          {canReadMembers && <ErrorNotice error={members.error} />}
          {canReadMembers && members.isError && (
            <Button variant="outline" onClick={() => void members.refetch()}>
              {m.keylo_retry()}
            </Button>
          )}
          <p className="text-muted-foreground text-sm">{m.keylo_approval_workflow_hint()}</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={!ready || !changed || !reviewer.trim()} onClick={save}>
              {m.keylo_approval_workflow_save()}
            </Button>
            <Button
              variant="outline"
              disabled={!ready || !workflow.draft || changed}
              onClick={() =>
                query.data && setConfirmation({ action: 'publish', etag: query.data.etag })
              }
            >
              {m.keylo_approval_workflow_publish()}
            </Button>
            <Button
              variant="outline"
              disabled={!ready || !workflow.active}
              onClick={() =>
                query.data && setConfirmation({ action: 'deactivate', etag: query.data.etag })
              }
            >
              {m.keylo_approval_workflow_deactivate()}
            </Button>
          </div>
          {confirmation && (
            <div className="flex flex-wrap items-center gap-2">
              <p>
                {confirmation.action === 'publish'
                  ? m.keylo_approval_workflow_publish()
                  : m.keylo_approval_workflow_deactivate()}
              </p>
              <Button disabled={!ready || confirmation.etag !== query.data?.etag} onClick={confirm}>
                {m.keylo_approval_confirm()}
              </Button>
              <Button variant="outline" onClick={() => setConfirmation(undefined)}>
                {m.keylo_cancel()}
              </Button>
            </div>
          )}
        </section>
      )}
    </BusinessPage>
  )
}
