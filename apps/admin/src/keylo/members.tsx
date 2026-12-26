import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw, UserPlus } from 'lucide-react'
import { useRef, useState } from 'react'

import { keyloClient } from './client'
import type { Member, MemberPage } from './contracts'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { MemberInviteDialog } from './member-invite-dialog'
import { MemberOperationNotice, useMemberNotice, type RoleResume } from './member-operation'
import { organizationKey, readOrganization } from './member-queries'
import { MemberRolesDialog } from './member-roles-dialog'
import { Can, useOrgAccess } from './org-access'
import { PageHeader, Pagination } from './org-ui'
import { useKeylo } from './store'
import { usePageTitle } from './title'

function MemberList({
  members,
  canManage,
  onOpen,
}: {
  members: Member[]
  canManage: boolean
  onOpen: (member: Member, trigger: HTMLButtonElement) => void
}) {
  return (
    <div className="overflow-hidden rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{m.keylo_member_name()}</TableHead>
            <TableHead>{m.keylo_member_status()}</TableHead>
            <TableHead>{m.keylo_member_actions()}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => (
            <TableRow key={member.id}>
              <TableCell className="font-medium wrap-anywhere whitespace-normal">
                {member.name}
              </TableCell>
              <TableCell>
                {member.status === 'active' ? m.keylo_member_active() : m.keylo_member_disabled()}
              </TableCell>
              <TableCell>
                <Can permission="organization.members.roles.read">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={(event) => onOpen(member, event.currentTarget)}
                  >
                    {canManage ? m.keylo_member_manage_roles() : m.keylo_member_view_roles()}
                  </Button>
                </Can>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function MemberResults({
  data,
  error,
  pending,
  fetching,
  seconds,
  canManage,
  onRefresh,
  onPage,
  onOpen,
}: {
  data?: MemberPage
  error: unknown
  pending: boolean
  fetching: boolean
  seconds: number
  canManage: boolean
  onRefresh: () => void
  onPage: (page: number) => void
  onOpen: (member: Member, trigger: HTMLButtonElement) => void
}) {
  return (
    <>
      {pending && <p role="status">{m.keylo_loading()}</p>}
      {Boolean(error) && (
        <div className="grid justify-items-start gap-3">
          <ErrorNotice error={error} seconds={seconds} />
          <Button variant="outline" disabled={Boolean(seconds)} onClick={onRefresh}>
            {m.keylo_retry()}
          </Button>
        </div>
      )}
      {data && (
        <>
          {data.items.length ? (
            <MemberList members={data.items} canManage={canManage} onOpen={onOpen} />
          ) : (
            <p className="text-muted-foreground">{m.keylo_member_empty()}</p>
          )}
          <Pagination
            pagination={data.pagination}
            onPageChange={onPage}
            disabled={fetching || Boolean(seconds)}
          />
        </>
      )}
    </>
  )
}

function MembersContent({ organizationId }: { organizationId: string }) {
  const [page, setPage] = useState(1)
  const [invite, setInvite] = useState(false)
  const [member, setMember] = useState<Member>()
  const [resume, setResume] = useState<{ draft: RoleResume; error: unknown }>()
  const trigger = useRef<HTMLButtonElement | null>(null)
  const { can, handleError } = useOrgAccess()
  const session = useKeylo((state) => state.session)
  const organizationName =
    session?.organizations.find((org) => org.id === organizationId)?.name ?? organizationId
  const { notice, publish, acknowledged, acknowledge } = useMemberNotice(organizationId)
  const locked = notice?.status === 'unknown' && !acknowledged
  const canManage =
    can('organization.members.roles.write') && can('organization.roles.read') && !locked
  const query = useQuery({
    queryKey: [...organizationKey(organizationId), 'members', page],
    queryFn: ({ signal }) =>
      readOrganization(
        () => keyloClient.listOrganizationMembers(organizationId, { page, page_size: 20 }, signal),
        handleError,
      ),
    enabled: can('organization.members.read'),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)

  function close() {
    setInvite(false)
    setMember(undefined)
    setResume(undefined)
    const button = trigger.current
    requestAnimationFrame(() => {
      if (button?.isConnected) {
        button.focus()
      }
    })
  }

  return (
    <div className="grid min-w-0 gap-6">
      <PageHeader
        title={m.keylo_members_page()}
        description={m.keylo_members_description()}
        actions={
          <>
            <Button
              variant="outline"
              disabled={query.isFetching || Boolean(seconds)}
              onClick={() => void query.refetch()}
            >
              <RefreshCw aria-hidden="true" />
              {m.keylo_data_refresh()}
            </Button>
            <Can permission="organization.invitations.create">
              <Button
                disabled={locked}
                onClick={(event) => {
                  trigger.current = event.currentTarget
                  setInvite(true)
                }}
              >
                <UserPlus aria-hidden="true" />
                {m.keylo_invite_title()}
              </Button>
            </Can>
          </>
        }
      />
      {notice && (
        <MemberOperationNotice
          key={notice.operationId}
          notice={notice}
          publish={publish}
          acknowledged={acknowledged}
          acknowledge={acknowledge}
          canResume={canManage}
          onResume={(draft, error, button) => {
            trigger.current = button
            setResume({ draft, error })
            setMember(draft.member)
          }}
        />
      )}
      <MemberResults
        data={query.data}
        error={query.error}
        pending={query.isPending}
        fetching={query.isFetching}
        seconds={seconds}
        canManage={canManage}
        onRefresh={() => void query.refetch()}
        onPage={setPage}
        onOpen={(item, button) => {
          trigger.current = button
          setMember(item)
        }}
      />
      {invite && can('organization.invitations.create') && (
        <MemberInviteDialog
          organizationId={organizationId}
          organizationName={organizationName}
          onClose={close}
          publish={publish}
        />
      )}
      {member && can('organization.members.roles.read') && (
        <MemberRolesDialog
          organizationId={organizationId}
          member={member}
          allowEdit={canManage}
          resume={resume}
          onClose={close}
          publish={publish}
        />
      )}
    </div>
  )
}

export function MembersPage({ organizationId }: { organizationId: string }) {
  usePageTitle(m.keylo_members_page())
  const version = useKeylo((state) => state.scopeVersion)
  return <MembersContent key={`${organizationId}:${version}`} organizationId={organizationId} />
}
