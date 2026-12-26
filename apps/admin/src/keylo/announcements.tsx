import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { useAnnouncementApproval } from './announcement-approval'
import {
  announcementExpired,
  announcementTransitions,
  validAnnouncementTimes,
} from './announcement-logic'
import { type BusinessScope } from './business-access'
import {
  announcementWriteSchema,
  type Announcement,
  type AnnouncementStatus,
  type AnnouncementWrite,
} from './business-contracts'
import {
  BusinessDialog,
  BusinessField,
  BusinessPage,
  BusinessTable,
  useBusinessAccess,
  useBusinessDetail,
  useBusinessList,
} from './business-ui'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { KeyloError, keyloClient } from './client'
import { ErrorNotice } from './feedback'

const emptyAnnouncement = (): AnnouncementWrite => ({
  title: '',
  body: '',
  audience: 'all',
  starts_at: null,
  ends_at: null,
})

function statusLabel(status: AnnouncementStatus) {
  switch (status) {
    case 'draft':
      return m.business_draft()
    case 'published':
      return m.business_published()
    case 'withdrawn':
      return m.business_withdrawn()
    case 'archived':
      return m.business_archived()
  }
}

function actionLabel(status: AnnouncementStatus) {
  switch (status) {
    case 'draft':
      return m.business_to_draft()
    case 'published':
      return m.business_publish()
    case 'withdrawn':
      return m.business_withdraw()
    case 'archived':
      return m.business_archive()
  }
}

function AnnouncementEditor({
  value,
  change,
}: {
  value: AnnouncementWrite
  change: (value: AnnouncementWrite) => void
}) {
  return (
    <div className="grid min-w-0 gap-4">
      <BusinessField id="announcement-title" label={m.business_title()}>
        <Input
          id="announcement-title"
          value={value.title}
          onChange={(event) => change({ ...value, title: event.target.value })}
        />
      </BusinessField>
      <BusinessField id="announcement-body" label={m.business_body()}>
        <textarea
          id="announcement-body"
          className="border-input bg-background min-h-32 rounded-md border p-3"
          value={value.body}
          onChange={(event) => change({ ...value, body: event.target.value })}
        />
      </BusinessField>
      <BusinessField id="announcement-audience" label={m.business_audience()}>
        <select
          id="announcement-audience"
          className="border-input bg-background h-10 rounded-md border px-3"
          value={value.audience}
          onChange={(event) =>
            change({ ...value, audience: event.target.value === 'managers' ? 'managers' : 'all' })
          }
        >
          <option value="all">{m.business_all()}</option>
          <option value="managers">{m.business_managers()}</option>
        </select>
      </BusinessField>
      {(['starts_at', 'ends_at'] as const).map((field) => (
        <BusinessField
          key={field}
          id={field}
          label={field === 'starts_at' ? m.business_start() : m.business_end()}
        >
          <Input
            id={field}
            value={value[field] ?? ''}
            placeholder="2026-12-26T12:00:00.000001Z"
            aria-describedby="announcement-time-hint"
            onChange={(event) => change({ ...value, [field]: event.target.value || null })}
          />
        </BusinessField>
      ))}
      <p id="announcement-time-hint" className="text-muted-foreground text-sm">
        {m.business_utc_hint()}
      </p>
    </div>
  )
}

export function AnnouncementContents({ value }: { value: Announcement }) {
  return (
    <dl className="grid min-w-0 gap-2 wrap-anywhere">
      <dt>{m.business_title()}</dt>
      <dd>{value.title}</dd>
      <dt>{m.business_body()}</dt>
      <dd className="whitespace-pre-wrap">{value.body}</dd>
      <dt>{m.business_audience()}</dt>
      <dd>{value.audience === 'all' ? m.business_all() : m.business_managers()}</dd>
      <dt>{m.business_status()}</dt>
      <dd>{statusLabel(value.status)}</dd>
      <dt>{m.business_start()}</dt>
      <dd>{value.starts_at ?? '—'}</dd>
      <dt>{m.business_end()}</dt>
      <dd>{value.ends_at ?? '—'}</dd>
    </dl>
  )
}

function writeAnnouncement(
  scope: BusinessScope,
  request: {
    mode: 'detail' | 'edit' | 'create' | 'status' | undefined
    id: string | undefined
    target: AnnouncementStatus | undefined
    etag: string
    body: AnnouncementWrite | undefined
  },
  operationId: string,
  proof?: string,
) {
  const { mode, id, target, etag, body } = request
  if (mode === 'status' && id && target) {
    return scope.type === 'platform'
      ? keyloClient.setPlatformAnnouncementStatus(id, { status: target }, etag, operationId, proof)
      : keyloClient.setOrganizationAnnouncementStatus(
          scope.organizationId,
          id,
          { status: target },
          etag,
          operationId,
          proof,
        )
  }
  if (!body) {
    throw new Error('公告输入无效')
  }
  if (mode === 'create') {
    return scope.type === 'platform'
      ? keyloClient.createPlatformAnnouncement(body, operationId, proof)
      : keyloClient.createOrganizationAnnouncement(scope.organizationId, body, operationId, proof)
  }
  if (!id) {
    throw new Error('缺少公告标识')
  }
  return scope.type === 'platform'
    ? keyloClient.replacePlatformAnnouncement(id, body, etag, operationId, proof)
    : keyloClient.replaceOrganizationAnnouncement(
        scope.organizationId,
        id,
        body,
        etag,
        operationId,
        proof,
      )
}

function canSaveAnnouncement(
  mode: 'detail' | 'edit' | 'create' | 'status' | undefined,
  target: AnnouncementStatus | undefined,
  current: Announcement | undefined,
) {
  if (mode === 'status') {
    return Boolean(
      target &&
      current &&
      announcementTransitions(current.status).includes(target) &&
      !(target === 'published' && announcementExpired(current.ends_at)),
    )
  }
  return mode === 'create' || (mode === 'edit' && current?.status === 'draft')
}

function useAnnouncementRecords(scope: BusinessScope) {
  const [id, setId] = useState<string>()
  const [etag, setEtag] = useState('')
  const [latest, setLatest] = useState<{ data: Announcement; etag: string }>()
  const list = useBusinessList(scope, 'announcements', (page, signal) =>
    scope.type === 'platform'
      ? keyloClient.listPlatformAnnouncements({ page, page_size: 20 }, signal)
      : keyloClient.listOrganizationAnnouncements(
          scope.organizationId,
          { page, page_size: 20 },
          signal,
        ),
  )
  const detail = useBusinessDetail(scope, 'announcements', id, (key, signal) =>
    scope.type === 'platform'
      ? keyloClient.getPlatformAnnouncement(key, signal)
      : keyloClient.getOrganizationAnnouncement(scope.organizationId, key, signal),
  )
  return { list, detail, id, setId, etag, setEtag, latest, setLatest }
}

function useAnnouncementsPage(scope: BusinessScope) {
  const access = useBusinessAccess(scope, 'announcements')
  const writer = useBusinessWrite(scope, 'announcements')
  const [mode, setMode] = useState<'detail' | 'edit' | 'create' | 'status'>()
  const [draft, setDraft] = useState<AnnouncementWrite>(emptyAnnouncement)
  const [target, setTarget] = useState<AnnouncementStatus>()
  const [invalid, setInvalid] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const { list, detail, id, setId, etag, setEtag, latest, setLatest } =
    useAnnouncementRecords(scope)
  const { submitApproval, approvalChanged, checkingApproval, resetApproval } =
    useAnnouncementApproval({
      scope,
      id,
      etag,
      detail,
      access,
      writer,
      onSuccess: () => {
        setMode(undefined)
        setId(undefined)
        setConfirm(false)
      },
      onVerification: () => setConfirm(false),
    })
  function close() {
    if (writer.feedback.busy) {
      return
    }
    setMode(undefined)
    setId(undefined)
    setTarget(undefined)
    setLatest(undefined)
    setConfirm(false)
    setInvalid(false)
    resetApproval()
    writer.feedback.clear()
  }
  function edit() {
    if (!detail.data || detail.data.data.status !== 'draft') {
      return
    }
    const { title, body, audience, starts_at, ends_at } = detail.data.data
    setDraft({ title, body, audience, starts_at, ends_at })
    setEtag(detail.data.etag)
    setMode('edit')
  }
  function status(next: AnnouncementStatus) {
    if (!detail.data) {
      return
    }
    setEtag(detail.data.etag)
    setTarget(next)
    setMode('status')
    setConfirm(false)
    resetApproval()
  }
  function save() {
    if (!canSaveAnnouncement(mode, target, detail.data?.data)) {
      setInvalid(true)
      return
    }
    const parsed = announcementWriteSchema.safeParse(draft)
    if (
      mode !== 'status' &&
      (!parsed.success || !validAnnouncementTimes(draft.starts_at, draft.ends_at))
    ) {
      setInvalid(true)
      return
    }
    setConfirm(false)
    writer.submit(
      (operationId, proof) =>
        writeAnnouncement(
          scope,
          { mode, id, target, etag, body: parsed.success ? parsed.data : undefined },
          operationId,
          proof,
        ),
      {
        onSuccess: () => {
          setMode(undefined)
          setId(undefined)
          setConfirm(false)
        },
        onVerification: () => setConfirm(false),
        onConflict: async () => {
          const result = await detail.refetch()
          setLatest(result.data)
          setConfirm(false)
        },
      },
    )
  }
  return {
    access,
    writer,
    setId,
    mode,
    setMode,
    draft,
    setDraft,
    setEtag,
    latest,
    setLatest,
    target,
    setTarget,
    invalid,
    setInvalid,
    confirm,
    setConfirm,
    list,
    detail,
    close,
    edit,
    status,
    save,
    submitApproval,
    approvalChanged,
    checkingApproval,
  }
}

export function AnnouncementsPage({ scope }: { scope: BusinessScope }) {
  const model = useAnnouncementsPage(scope)
  const { access, writer, setId, mode, setMode, setDraft, setLatest, setInvalid, list } = model
  return (
    <BusinessPage
      title={m.business_announcements()}
      description={m.business_announcement_intro()}
      actions={
        access.can('write') && (
          <Button
            onClick={() => {
              setId(undefined)
              setDraft(emptyAnnouncement())
              setLatest(undefined)
              setInvalid(false)
              setMode('create')
            }}
          >
            {m.business_create()}
          </Button>
        )
      }
    >
      {!mode && <BusinessWriteNotice writer={writer} />}
      <BusinessTable
        list={list}
        columns={[
          { title: m.business_title(), render: (item) => item.title },
          { title: m.business_status(), render: (item) => statusLabel(item.status) },
          {
            title: m.business_audience(),
            render: (item) => (item.audience === 'all' ? m.business_all() : m.business_managers()),
          },
        ]}
        actions={(item) => (
          <Button
            variant="outline"
            onClick={() => {
              setId(item.id)
              setMode('detail')
            }}
          >
            {m.business_details()}
          </Button>
        )}
      />
      <AnnouncementDialog model={model} />
    </BusinessPage>
  )
}

function AnnouncementDetail({ model }: { model: ReturnType<typeof useAnnouncementsPage> }) {
  const { mode, detail, access, edit, status } = model
  return (
    <>
      {mode === 'detail' && (
        <>
          {detail.isPending && <p role="status">{m.keylo_loading()}</p>}
          <ErrorNotice error={detail.error} />
          {detail.data && (
            <>
              <AnnouncementContents value={detail.data.data} />
              <div className="flex flex-wrap gap-2">
                {detail.data.data.status === 'draft' && access.can('write') && (
                  <Button onClick={edit}>{m.business_edit()}</Button>
                )}
                {access.can('publish') &&
                  announcementTransitions(detail.data.data.status).map((next) => (
                    <Button
                      key={next}
                      variant="outline"
                      disabled={
                        next === 'published' && announcementExpired(detail.data!.data.ends_at)
                      }
                      onClick={() => status(next)}
                    >
                      {actionLabel(next)}
                    </Button>
                  ))}
              </div>
            </>
          )}
          {detail.data?.data.status === 'draft' &&
            announcementExpired(detail.data.data.ends_at) && (
              <p className="text-muted-foreground">{m.business_announcement_expired()}</p>
            )}
        </>
      )}
    </>
  )
}

function AnnouncementDialog({ model }: { model: ReturnType<typeof useAnnouncementsPage> }) {
  const {
    writer,
    mode,
    draft,
    setDraft,
    setEtag,
    latest,
    setLatest,
    target,
    invalid,
    setInvalid,
    confirm,
    setConfirm,
    detail,
    close,
    save,
    access,
    submitApproval,
    approvalChanged,
    checkingApproval,
  } = model
  const editing = mode === 'edit' || mode === 'create'
  const needsApproval =
    writer.scope.type === 'organization' &&
    mode === 'status' &&
    target === 'published' &&
    writer.feedback.error instanceof KeyloError &&
    writer.feedback.error.code === 'approval_required'
  return (
    <BusinessDialog
      open={Boolean(mode) && !writer.verifying}
      onClose={close}
      title={editing ? m.business_edit() : m.business_announcement()}
    >
      <BusinessWriteNotice writer={writer} />
      <AnnouncementDetail model={model} />
      {editing && (
        <AnnouncementEditor
          value={draft}
          change={(value) => {
            setDraft(value)
            setConfirm(false)
            setInvalid(false)
          }}
        />
      )}
      {mode === 'status' && target && <p>{actionLabel(target)}</p>}
      {needsApproval && access.can('read') && access.can('publish') && (
        <div className="grid gap-3">
          <p>{m.keylo_approval_submit_hint()}</p>
          {approvalChanged && <p role="alert">{m.keylo_approval_changed()}</p>}
          <Button
            disabled={
              writer.feedback.busy ||
              writer.blocked ||
              checkingApproval ||
              detail.isFetching ||
              approvalChanged
            }
            onClick={() => void submitApproval()}
          >
            {m.keylo_approval_submit()}
          </Button>
        </div>
      )}
      {invalid && <p role="alert">{m.business_invalid()}</p>}
      {latest && (
        <div className="grid gap-2">
          <p>{m.business_latest()}</p>
          <AnnouncementContents value={latest.data} />
          <Button
            variant="outline"
            onClick={() => {
              setEtag(latest.etag)
              setLatest(undefined)
            }}
          >
            {m.business_confirm()}
          </Button>
        </div>
      )}
      {!needsApproval &&
        (editing || mode === 'status') &&
        (confirm || mode === 'status' ? (
          <Button
            disabled={writer.feedback.busy || writer.blocked || Boolean(latest)}
            onClick={save}
          >
            {m.business_confirm()}
          </Button>
        ) : (
          <Button
            disabled={writer.feedback.busy || writer.blocked || Boolean(latest)}
            onClick={() => {
              const valid =
                announcementWriteSchema.safeParse(draft).success &&
                validAnnouncementTimes(draft.starts_at, draft.ends_at)
              setInvalid(!valid)
              if (valid) {
                setConfirm(true)
              }
            }}
          >
            {m.business_save()}
          </Button>
        ))}
    </BusinessDialog>
  )
}
