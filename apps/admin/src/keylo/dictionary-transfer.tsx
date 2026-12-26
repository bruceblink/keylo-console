import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { type BusinessScope } from './business-access'
import { BusinessDialog, BusinessTable, useBusinessDetail, useBusinessList } from './business-ui'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { KeyloError, keyloClient } from './client'
import { ErrorNotice, useFeedback } from './feedback'
import { useOperationScope } from './member-write'
import { PageLink } from './navigation'
import { useOrgAccess } from './org-access'
import { useTransferAccess } from './transfer-ui'

type OrganizationScope = Extract<BusinessScope, { type: 'organization' }>
type TransferKind = 'import' | 'export'
type Preview = Awaited<ReturnType<typeof keyloClient.previewOrganizationDictionaryImport>>

function ImportFiles({
  scope,
  org,
  selected,
  select,
  disabled,
}: {
  scope: OrganizationScope
  org: string
  selected?: string
  select: (id: string) => void
  disabled: boolean
}) {
  const list = useBusinessList(scope, 'files', (page, signal) =>
    keyloClient.listOrganizationFiles(org, { page, page_size: 20 }, signal),
  )
  return (
    <>
      <p className="font-medium">{m.keylo_transfer_select_file()}</p>
      <BusinessTable
        list={list}
        columns={[
          { title: m.business_name(), render: (file) => file.name },
          { title: m.keylo_transfer_size(), render: (file) => file.size_bytes },
        ]}
        actions={(file) =>
          file.media_type === 'text/csv' ? (
            <Button
              variant="outline"
              disabled={disabled}
              aria-pressed={selected === file.id}
              onClick={() => select(file.id)}
            >
              {selected === file.id ? m.filter_selected() : m.keylo_transfer_select_file()}
            </Button>
          ) : null
        }
      />
    </>
  )
}

function PreviewContents({ preview }: { preview: Preview }) {
  return (
    <section
      className="grid gap-3 rounded-lg border p-3 text-sm"
      aria-label={m.keylo_transfer_preview()}
    >
      <div className="grid gap-1">
        <h3 className="font-medium">{m.keylo_transfer_current()}</h3>
        <p>
          {preview.current.name} · {m.business_items()}: {preview.current.item_count}
        </p>
        <p>
          {m.business_enabled()}: {preview.current.enabled ? '✓' : '–'} · {m.business_public()}:{' '}
          {preview.current.is_public ? '✓' : '–'}
        </p>
      </div>
      <div className="grid gap-1">
        <h3 className="font-medium">{m.keylo_transfer_incoming()}</h3>
        <p>
          {preview.incoming.name} · {m.business_items()}: {preview.incoming.item_count}
        </p>
        <p>
          {m.business_enabled()}: {preview.incoming.enabled ? '✓' : '–'} · {m.business_public()}:{' '}
          {preview.incoming.is_public ? '✓' : '–'}
        </p>
      </div>
      <dl className="grid gap-1">
        <div>
          {m.keylo_transfer_added()}: {preview.added_items}
        </div>
        <div>
          {m.keylo_transfer_removed()}: {preview.removed_items}
        </div>
        <div>
          {m.keylo_transfer_changed()}: {preview.changed_items}
        </div>
        <div>
          {m.keylo_transfer_order_changed()}: {preview.order_changed ? '✓' : '–'}
        </div>
      </dl>
    </section>
  )
}

function ImportIssues({ error }: { error: unknown }) {
  if (!(error instanceof KeyloError) || error.code !== 'invalid_import_file') {
    return null
  }
  return (
    <div role="alert" className="grid gap-1">
      <p>{m.keylo_transfer_invalid_import()}</p>
      {error.issues?.map((issue, index) => {
        const record = issue.path[0] === 'file_id' ? issue.path[1] : undefined
        return record ? <p key={index}>{m.keylo_transfer_record({ record })}</p> : null
      })}
    </div>
  )
}

/** 使用字典详情返回的强 ETag 预检和提交。版本变化后必须重新预检。 */
export function DictionaryTransferDialog({
  scope,
  code,
  kind,
  close,
}: {
  scope: OrganizationScope
  code: string
  kind: TransferKind
  close: () => void
}) {
  const org = scope.organizationId
  const access = useTransferAccess(scope)
  const writer = useBusinessWrite(scope, 'jobs')
  const feedback = useFeedback()
  const begin = useOperationScope()
  const { handleError } = useOrgAccess()
  const [fileId, setFileId] = useState<string>()
  const [preview, setPreview] = useState<{ data: Preview; etag: string; fileId: string }>()
  const [done, setDone] = useState(false)
  const detail = useBusinessDetail(scope, 'dictionaries', code, (id, signal) =>
    keyloClient.getOrganizationDictionary(org, id, signal),
  )
  const allowed = kind === 'import' ? access.importAllowed : access.exportAllowed

  function checkFile() {
    if (!fileId || !detail.data?.etag || !allowed) {
      return
    }
    const etag = detail.data.etag
    void feedback.run(async () => {
      const operation = begin()
      try {
        const result = await keyloClient.previewOrganizationDictionaryImport(
          org,
          {
            file_id: fileId,
            dictionary_code: code,
          },
          etag,
          operation.signal,
        )
        operation.check()
        setPreview({ data: result, etag, fileId })
      } catch (error) {
        if (!operation.signal.aborted) {
          if (error instanceof KeyloError && error.status === 412) {
            setPreview(undefined)
            await detail.refetch()
          }
          await handleError(error)
          throw error
        }
      } finally {
        operation.end()
      }
    })
  }
  function submit() {
    if (
      !allowed ||
      !detail.data?.etag ||
      (kind === 'import' &&
        (!fileId || !preview || preview.fileId !== fileId || preview.etag !== detail.data.etag))
    ) {
      return
    }
    const etag = kind === 'import' && preview ? preview.etag : detail.data.etag
    const input =
      kind === 'import' && fileId
        ? {
            kind: 'dictionary_csv_import' as const,
            dictionary_code: code,
            file_id: fileId,
            confirmed: true as const,
          }
        : { kind: 'dictionary_csv_export' as const, dictionary_code: code }
    writer.submit(
      (operationId, proof) =>
        keyloClient.createOrganizationJob(org, input, etag, operationId, proof),
      {
        onSuccess: () => setDone(true),
        onVerification: () => undefined,
        onConflict: async () => {
          setPreview(undefined)
          await detail.refetch()
        },
      },
    )
  }
  return (
    <BusinessDialog
      open={!writer.verifying}
      onClose={() => {
        if (!writer.feedback.busy && !feedback.busy) {
          close()
        }
      }}
      title={kind === 'import' ? m.keylo_transfer_import() : m.keylo_transfer_export()}
    >
      <p className="wrap-anywhere">{code}</p>
      {detail.isPending && <p role="status">{m.keylo_loading()}</p>}
      <ErrorNotice error={detail.error} />
      <BusinessWriteNotice writer={writer} />
      <ErrorNotice error={feedback.error} seconds={feedback.seconds} />
      <ImportIssues error={feedback.error} />
      {kind === 'import' && !done && (
        <>
          <ImportFiles
            scope={scope}
            org={org}
            selected={fileId}
            disabled={feedback.busy || writer.feedback.busy}
            select={(id) => {
              setFileId(id)
              setPreview(undefined)
              feedback.clear()
            }}
          />
          <Button
            variant="outline"
            disabled={!fileId || !detail.data || feedback.busy || !allowed}
            onClick={checkFile}
          >
            {m.keylo_transfer_preview()}
          </Button>
          {preview && <PreviewContents preview={preview.data} />}
        </>
      )}
      {!done && (kind === 'export' || preview) && (
        <Button
          disabled={
            !detail.data ||
            writer.feedback.busy ||
            writer.blocked ||
            feedback.busy ||
            !allowed ||
            (kind === 'import' && preview?.etag !== detail.data.etag)
          }
          onClick={submit}
        >
          {m.business_confirm()}
        </Button>
      )}
      {done && (
        <Button variant="outline" render={<PageLink href="/organization/dictionary-jobs" />}>
          {m.keylo_transfer_jobs()}
        </Button>
      )}
    </BusinessDialog>
  )
}
