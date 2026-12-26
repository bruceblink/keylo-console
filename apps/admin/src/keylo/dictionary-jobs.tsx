import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { useEffect, useState } from 'react'

import { type BusinessScope } from './business-access'
import {
  BusinessDialog,
  BusinessPage,
  BusinessTable,
  useBusinessDetail,
  useBusinessList,
} from './business-ui'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { ErrorNotice } from './feedback'
import { useKeylo } from './store'
import {
  jobErrorLabels,
  jobKindLabel,
  jobStatusLabels,
  useTransferAccess,
  useTransferDownload,
} from './transfer-ui'

export function DictionaryJobsPage({ scope }: { scope: BusinessScope }) {
  const version = useKeylo((state) => state.scopeVersion)
  const access = useTransferAccess(scope)
  if (
    scope.type !== 'organization' ||
    (!access.can('organization.dictionaries.export') &&
      !access.can('organization.dictionaries.import'))
  ) {
    return null
  }
  return (
    <OrganizationJobs
      key={`${scope.organizationId}:${version}`}
      scope={scope}
      org={scope.organizationId}
    />
  )
}

function OrganizationJobs({ scope, org }: { scope: BusinessScope; org: string }) {
  const access = useTransferAccess(scope)
  const writer = useBusinessWrite(scope, 'jobs')
  const download = useTransferDownload()
  const [id, setId] = useState<string>()
  const [confirm, setConfirm] = useState(false)
  const list = useBusinessList(scope, 'jobs', (page, signal) =>
    keyloClient.listOrganizationJobs(org, { page, page_size: 20 }, signal),
  )
  const detail = useBusinessDetail(scope, 'jobs', id, (jobId, signal) =>
    keyloClient.getOrganizationJob(org, jobId, signal),
  )
  const activeList = list.query.data?.items.some(
    (job) => job.status === 'queued' || job.status === 'running',
  )
  const activeDetail = detail.data?.status === 'queued' || detail.data?.status === 'running'
  const refetchList = list.query.refetch
  const refetchDetail = detail.refetch
  useEffect(() => {
    if (!activeList && !activeDetail) {
      return
    }
    const timer = window.setInterval(() => {
      if (activeList) {
        void refetchList()
      }
      if (activeDetail) {
        void refetchDetail()
      }
    }, 3000)
    return () => window.clearInterval(timer)
  }, [activeList, activeDetail, refetchList, refetchDetail])

  const job = detail.data
  const canManage =
    job &&
    access.can(
      job.kind === 'dictionary_csv_export'
        ? 'organization.dictionaries.export'
        : 'organization.dictionaries.import',
    )
  const canDownload =
    job?.kind === 'dictionary_csv_export' && job.status === 'succeeded' && access.exportAllowed
  function close() {
    if (writer.feedback.busy) {
      return
    }
    setId(undefined)
    setConfirm(false)
    download.feedback.clear()
  }
  function cancel() {
    if (!job || job.status !== 'queued' || !canManage || !confirm) {
      return
    }
    writer.submit((operationId) => keyloClient.cancelOrganizationJob(org, job.id, operationId), {
      onSuccess: () => {
        setConfirm(false)
        void detail.refetch()
      },
      onVerification: () => setConfirm(false),
      onConflict: async () => {
        setConfirm(false)
        await detail.refetch()
      },
    })
  }
  return (
    <BusinessPage
      title={m.keylo_transfer_jobs()}
      description={m.keylo_transfer_jobs_intro()}
      actions={
        <Button
          variant="outline"
          disabled={list.query.isFetching}
          onClick={() => void list.query.refetch()}
        >
          {m.keylo_transfer_refresh()}
        </Button>
      }
    >
      {!id && <BusinessWriteNotice writer={writer} />}
      <BusinessTable
        list={list}
        columns={[
          { title: m.business_code(), render: (item) => item.dictionary_code },
          { title: m.keylo_transfer_kind(), render: (item) => jobKindLabel(item.kind) },
          { title: m.business_status(), render: (item) => jobStatusLabels[item.status]() },
          {
            title: m.keylo_transfer_created(),
            render: (item) => (
              <span className="tabular-nums">{formatDateTime(item.created_at)}</span>
            ),
          },
        ]}
        actions={(item) => (
          <Button
            variant="outline"
            onClick={() => {
              setId(item.id)
              setConfirm(false)
            }}
          >
            {m.business_details()}
          </Button>
        )}
      />
      <BusinessDialog open={Boolean(id)} onClose={close} title={m.keylo_transfer_jobs()}>
        <BusinessWriteNotice writer={writer} />
        {detail.isPending && <p role="status">{m.keylo_loading()}</p>}
        <ErrorNotice error={detail.error} />
        {job && (
          <>
            <dl className="grid min-w-0 gap-2 text-sm wrap-anywhere">
              <div>
                <dt className="font-medium">{m.business_code()}</dt>
                <dd>{job.dictionary_code}</dd>
              </div>
              <div>
                <dt className="font-medium">{m.keylo_transfer_kind()}</dt>
                <dd>{jobKindLabel(job.kind)}</dd>
              </div>
              <div>
                <dt className="font-medium">{m.business_status()}</dt>
                <dd role="status">{jobStatusLabels[job.status]()}</dd>
              </div>
              <div>
                <dt className="font-medium">{m.keylo_transfer_attempts()}</dt>
                <dd>{job.attempt_count}</dd>
              </div>
              <div>
                <dt className="font-medium">{m.keylo_transfer_created()}</dt>
                <dd>{formatDateTime(job.created_at)}</dd>
              </div>
              <div>
                <dt className="font-medium">{m.keylo_transfer_updated()}</dt>
                <dd>{formatDateTime(job.updated_at)}</dd>
              </div>
              {job.error_code && (
                <div>
                  <dt className="font-medium">{m.business_status()}</dt>
                  <dd>{jobErrorLabels[job.error_code]()}</dd>
                </div>
              )}
              {job.applied_version !== undefined && (
                <div>
                  <dt className="font-medium">{m.keylo_transfer_version()}</dt>
                  <dd>{job.applied_version}</dd>
                </div>
              )}
            </dl>
            {canDownload && (
              <Button
                variant="outline"
                disabled={download.feedback.busy}
                onClick={() =>
                  download.download((signal) =>
                    keyloClient.downloadOrganizationJobResult(org, job.id, signal),
                  )
                }
              >
                {m.keylo_transfer_result()}
              </Button>
            )}
            {canManage &&
              job.status === 'queued' &&
              (confirm ? (
                <>
                  <p>{m.keylo_transfer_cancel_confirm()}</p>
                  <Button disabled={writer.feedback.busy || writer.blocked} onClick={cancel}>
                    {m.business_confirm()}
                  </Button>
                </>
              ) : (
                <Button
                  variant="outline"
                  disabled={writer.blocked}
                  onClick={() => setConfirm(true)}
                >
                  {m.keylo_transfer_cancel()}
                </Button>
              ))}
          </>
        )}
        <ErrorNotice error={download.feedback.error} seconds={download.feedback.seconds} />
      </BusinessDialog>
    </BusinessPage>
  )
}
