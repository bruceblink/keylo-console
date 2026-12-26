import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { type BusinessScope } from './business-access'
import {
  BusinessDialog,
  BusinessField,
  BusinessPage,
  BusinessTable,
  useBusinessDetail,
  useBusinessList,
} from './business-ui'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { ErrorNotice, useFeedback } from './feedback'
import { useOperationScope } from './member-write'
import { useKeylo } from './store'
import { fileUploadInput } from './transfer-logic'
import { useTransferAccess, useTransferDownload } from './transfer-ui'

export function FilesPage({ scope }: { scope: BusinessScope }) {
  const version = useKeylo((state) => state.scopeVersion)
  const access = useTransferAccess(scope)
  if (scope.type !== 'organization' || !access.can('organization.files.read')) {
    return null
  }
  return (
    <OrganizationFiles
      key={`${scope.organizationId}:${version}`}
      scope={scope}
      org={scope.organizationId}
    />
  )
}

function OrganizationFiles({ scope, org }: { scope: BusinessScope; org: string }) {
  const access = useTransferAccess(scope)
  const writer = useBusinessWrite(scope, 'files')
  const [id, setId] = useState<string>()
  const [upload, setUpload] = useState(false)
  const [file, setFile] = useState<File>()
  const [invalid, setInvalid] = useState(false)
  const preparation = useFeedback()
  const begin = useOperationScope()
  const download = useTransferDownload()
  const list = useBusinessList(scope, 'files', (page, signal) =>
    keyloClient.listOrganizationFiles(org, { page, page_size: 20 }, signal),
  )
  const detail = useBusinessDetail(scope, 'files', id, (fileId, signal) =>
    keyloClient.getOrganizationFile(org, fileId, signal),
  )
  function close() {
    if (writer.feedback.busy || preparation.busy) {
      return
    }
    setId(undefined)
    setUpload(false)
    setFile(undefined)
    setInvalid(false)
    preparation.clear()
    download.feedback.clear()
  }
  function submit() {
    if (!file || !access.can('organization.files.write')) {
      return
    }
    void preparation.run(async () => {
      const operation = begin()
      try {
        const input = await fileUploadInput(file)
        operation.check()
        if (!input) {
          setInvalid(true)
          return
        }
        writer.submit(
          (operationId, proof) =>
            keyloClient.createOrganizationFile(org, input, operationId, proof),
          {
            onSuccess: () => {
              setUpload(false)
              setFile(undefined)
            },
            onVerification: () => undefined,
            onConflict: async () => undefined,
          },
        )
      } finally {
        operation.end()
      }
    })
  }
  return (
    <BusinessPage
      title={m.keylo_transfer_files()}
      description={m.keylo_transfer_files_intro()}
      actions={
        access.can('organization.files.write') && (
          <Button
            onClick={() => {
              writer.feedback.clear()
              setUpload(true)
            }}
          >
            {m.keylo_transfer_upload()}
          </Button>
        )
      }
    >
      {!upload && <BusinessWriteNotice writer={writer} />}
      <BusinessTable
        list={list}
        columns={[
          { title: m.business_name(), render: (item) => item.name },
          {
            title: m.keylo_transfer_size(),
            render: (item) => <span className="tabular-nums">{item.size_bytes}</span>,
          },
          {
            title: m.keylo_transfer_created(),
            render: (item) => (
              <span className="tabular-nums">{formatDateTime(item.created_at)}</span>
            ),
          },
        ]}
        actions={(item) => (
          <Button variant="outline" onClick={() => setId(item.id)}>
            {m.business_details()}
          </Button>
        )}
      />
      <BusinessDialog open={Boolean(id)} onClose={close} title={m.keylo_transfer_file()}>
        {detail.isPending && <p role="status">{m.keylo_loading()}</p>}
        <ErrorNotice error={detail.error} />
        {detail.data && (
          <>
            <p className="wrap-anywhere">{detail.data.name}</p>
            <p className="tabular-nums">
              {detail.data.media_type} · {detail.data.size_bytes} B ·{' '}
              {formatDateTime(detail.data.created_at)}
            </p>
            {access.can('organization.files.download') && (
              <Button
                variant="outline"
                disabled={download.feedback.busy}
                onClick={() =>
                  download.download((signal) =>
                    keyloClient.downloadOrganizationFile(org, detail.data!.id, signal),
                  )
                }
              >
                {m.keylo_transfer_download()}
              </Button>
            )}
          </>
        )}
        <ErrorNotice error={download.feedback.error} seconds={download.feedback.seconds} />
      </BusinessDialog>
      <BusinessDialog
        open={upload && !writer.verifying}
        onClose={close}
        title={m.keylo_transfer_upload()}
      >
        {upload && <BusinessWriteNotice writer={writer} />}
        <BusinessField id="keylo-file-upload" label={m.keylo_transfer_file()}>
          <Input
            id="keylo-file-upload"
            type="file"
            accept=".txt,.csv"
            onChange={(event) => {
              setFile(event.target.files?.[0])
              setInvalid(false)
            }}
          />
        </BusinessField>
        {invalid && <p role="alert">{m.keylo_transfer_file_invalid()}</p>}
        <ErrorNotice error={preparation.error} />
        <Button
          disabled={!file || preparation.busy || writer.feedback.busy || writer.blocked}
          onClick={submit}
        >
          {m.keylo_transfer_upload()}
        </Button>
      </BusinessDialog>
    </BusinessPage>
  )
}
