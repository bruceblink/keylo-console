import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { type BusinessScope } from './business-access'
import { dictionarySchema, type Dictionary, type PublishedDictionary } from './business-contracts'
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
import { keyloClient } from './client'
import { DictionaryTransferDialog } from './dictionary-transfer'
import { ErrorNotice } from './feedback'
import { useOrgAccess } from './org-access'
import { useKeylo } from './store'
import { useTransferAccess } from './transfer-ui'

const emptyDictionary = (): Dictionary => ({
  code: '',
  name: '',
  enabled: true,
  is_public: false,
  items: [],
})

function moveItem(items: Dictionary['items'], from: number, to: number) {
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

function DictionaryEditor({
  value,
  change,
  creating,
}: {
  value: Dictionary
  change: (value: Dictionary) => void
  creating: boolean
}) {
  return (
    <div className="grid gap-4">
      <BusinessField id="dictionary-code" label={m.business_code()}>
        <Input
          id="dictionary-code"
          value={value.code}
          disabled={!creating}
          onChange={(event) => change({ ...value, code: event.target.value })}
        />
      </BusinessField>
      <BusinessField id="dictionary-name" label={m.business_name()}>
        <Input
          id="dictionary-name"
          value={value.name}
          onChange={(event) => change({ ...value, name: event.target.value })}
        />
      </BusinessField>
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={value.enabled}
            onChange={(event) => change({ ...value, enabled: event.target.checked })}
          />
          {m.business_enabled()}
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={value.is_public}
            onChange={(event) => change({ ...value, is_public: event.target.checked })}
          />
          {m.business_public()}
        </label>
      </div>
      <DictionaryItems value={value} change={change} />
    </div>
  )
}

function DictionaryItems({
  value,
  change,
}: {
  value: Dictionary
  change: (value: Dictionary) => void
}) {
  function updateItem(index: number, patch: Partial<Dictionary['items'][number]>) {
    change({
      ...value,
      items: value.items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    })
  }
  return (
    <fieldset className="grid min-w-0 gap-3">
      <legend className="font-medium">{m.business_items()}</legend>
      {value.items.map((item, index) => (
        <div key={index} className="grid min-w-0 gap-2 rounded-lg border p-3">
          <BusinessField id={`item-value-${index}`} label={m.business_value()}>
            <Input
              id={`item-value-${index}`}
              value={item.value}
              onChange={(event) => updateItem(index, { value: event.target.value })}
            />
          </BusinessField>
          <BusinessField id={`item-label-${index}`} label={m.business_label()}>
            <Input
              id={`item-label-${index}`}
              value={item.label}
              onChange={(event) => updateItem(index, { label: event.target.value })}
            />
          </BusinessField>
          <div className="flex flex-wrap gap-3">
            <label>
              <input
                type="checkbox"
                checked={item.enabled}
                onChange={(e) => updateItem(index, { enabled: e.target.checked })}
              />{' '}
              {m.business_enabled()}
            </label>
            <label>
              <input
                type="checkbox"
                checked={item.is_public}
                onChange={(e) => updateItem(index, { is_public: e.target.checked })}
              />{' '}
              {m.business_public()}
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={index === 0}
              onClick={() => change({ ...value, items: moveItem(value.items, index, index - 1) })}
            >
              {m.business_up()}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={index === value.items.length - 1}
              onClick={() => change({ ...value, items: moveItem(value.items, index, index + 1) })}
            >
              {m.business_down()}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => change({ ...value, items: value.items.filter((_, i) => i !== index) })}
            >
              {m.business_remove()}
            </Button>
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={value.items.length >= 100}
        onClick={() =>
          change({
            ...value,
            items: [...value.items, { value: '', label: '', enabled: true, is_public: true }],
          })
        }
      >
        {m.business_add()}
      </Button>
    </fieldset>
  )
}

function DictionaryContents({ value }: { value: Dictionary | PublishedDictionary }) {
  return (
    <div className="grid min-w-0 gap-2 wrap-anywhere">
      <p>
        {value.code} · {value.name}
      </p>
      <ol className="grid gap-1 ps-5">
        {value.items.map((item) => (
          <li key={item.value}>
            {item.value} · {item.label}
            {'enabled' in item &&
              ` · ${m.business_enabled()}: ${item.enabled ? '✓' : '–'} · ${m.business_public()}: ${item.is_public ? '✓' : '–'}`}
          </li>
        ))}
      </ol>
    </div>
  )
}

function DictionaryLatest({
  latest,
  accept,
}: {
  latest: { data: Dictionary; etag: string }
  accept: () => void
}) {
  return (
    <div className="grid gap-2">
      <p>{m.business_latest()}</p>
      <DictionaryContents value={latest.data} />
      <Button variant="outline" onClick={accept}>
        {m.business_confirm()}
      </Button>
    </div>
  )
}

function useDictionaryPreview(scope: BusinessScope, code: string | undefined, enabled: boolean) {
  const { handleError } = useOrgAccess()
  return useQuery({
    queryKey: [
      'keylo',
      'business',
      scope.type,
      scope.type === 'organization' ? scope.organizationId : '',
      'dictionary-preview',
      code,
    ],
    enabled: enabled && Boolean(code),
    queryFn: async ({ signal }) => {
      if (!code) {
        throw new Error('缺少字典编码')
      }
      try {
        return scope.type === 'platform'
          ? await keyloClient.getPublicDictionary(code, signal)
          : await keyloClient.getPublishedOrganizationDictionary(scope.organizationId, code, signal)
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
  })
}

function useDictionariesPage(scope: BusinessScope) {
  const access = useBusinessAccess(scope, 'dictionaries')
  const writer = useBusinessWrite(scope, 'dictionaries')
  const [code, setCode] = useState<string>()
  const [mode, setMode] = useState<'detail' | 'edit' | 'create' | 'preview'>()
  const [draft, setDraft] = useState<Dictionary>(emptyDictionary)
  const [etag, setEtag] = useState('')
  const [latest, setLatest] = useState<{ data: Dictionary; etag: string }>()
  const [invalid, setInvalid] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const list = useBusinessList(scope, 'dictionaries', (page, signal) =>
    scope.type === 'platform'
      ? keyloClient.listPlatformDictionaries({ page, page_size: 20 }, signal)
      : keyloClient.listOrganizationDictionaries(
          scope.organizationId,
          { page, page_size: 20 },
          signal,
        ),
  )
  const detail = useBusinessDetail(scope, 'dictionaries', code, (id, signal) =>
    scope.type === 'platform'
      ? keyloClient.getPlatformDictionary(id, signal)
      : keyloClient.getOrganizationDictionary(scope.organizationId, id, signal),
  )
  const preview = useDictionaryPreview(scope, code, mode === 'preview')
  function close() {
    if (writer.feedback.busy) {
      return
    }
    setMode(undefined)
    setCode(undefined)
    setConfirm(false)
    setInvalid(false)
    setLatest(undefined)
    writer.feedback.clear()
  }
  function edit() {
    if (!detail.data) {
      return
    }
    setDraft(detail.data.data)
    setEtag(detail.data.etag)
    setMode('edit')
  }
  function save() {
    const parsed = dictionarySchema.safeParse(draft)
    if (!parsed.success) {
      setInvalid(true)
      return
    }
    const body = parsed.data
    setConfirm(false)
    writer.submit(
      (id, proof) => {
        if (mode === 'create') {
          return scope.type === 'platform'
            ? keyloClient.createPlatformDictionary(body, id, proof)
            : keyloClient.createOrganizationDictionary(scope.organizationId, body, id, proof)
        }
        return scope.type === 'platform'
          ? keyloClient.replacePlatformDictionary(body.code, body, etag, id, proof)
          : keyloClient.replaceOrganizationDictionary(
              scope.organizationId,
              body.code,
              body,
              etag,
              id,
              proof,
            )
      },
      {
        onSuccess: () => {
          setMode(undefined)
          setCode(undefined)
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
    code,
    setCode,
    mode,
    setMode,
    draft,
    setDraft,
    etag,
    setEtag,
    latest,
    setLatest,
    invalid,
    setInvalid,
    confirm,
    setConfirm,
    list,
    detail,
    preview,
    close,
    edit,
    save,
  }
}

export function DictionariesPage({ scope }: { scope: BusinessScope }) {
  const version = useKeylo((state) => state.scopeVersion)
  const key = scope.type === 'organization' ? scope.organizationId : 'platform'
  return <ScopedDictionariesPage key={`${key}:${version}`} scope={scope} />
}

function ScopedDictionariesPage({ scope }: { scope: BusinessScope }) {
  const model = useDictionariesPage(scope)
  const [transfer, setTransfer] = useState<{ code: string; kind: 'import' | 'export' }>()
  const { access, writer, setCode, setMode, setDraft, setInvalid, setLatest, mode, list } = model
  return (
    <BusinessPage
      title={m.business_dictionaries()}
      description={m.business_dictionary_intro()}
      actions={
        access.can('write') && (
          <Button
            onClick={() => {
              setCode(undefined)
              setDraft(emptyDictionary())
              setInvalid(false)
              setLatest(undefined)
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
          { title: m.business_code(), render: (item) => item.code },
          { title: m.business_name(), render: (item) => item.name },
          {
            title: m.business_status(),
            render: (item) =>
              `${m.business_enabled()}: ${item.enabled ? '✓' : '–'} · ${m.business_public()}: ${item.is_public ? '✓' : '–'}`,
          },
        ]}
        actions={(item) => (
          <Button
            variant="outline"
            onClick={() => {
              setCode(item.code)
              setMode('detail')
            }}
          >
            {m.business_details()}
          </Button>
        )}
      />
      <DictionaryDialog
        model={model}
        scope={scope}
        transfer={(code, kind) => {
          model.close()
          setTransfer({ code, kind })
        }}
      />
      {transfer && scope.type === 'organization' && (
        <DictionaryTransferDialog
          scope={scope}
          code={transfer.code}
          kind={transfer.kind}
          close={() => setTransfer(undefined)}
        />
      )}
    </BusinessPage>
  )
}

function DictionaryDialog({
  model,
  scope,
  transfer,
}: {
  model: ReturnType<typeof useDictionariesPage>
  scope: BusinessScope
  transfer: (code: string, kind: 'import' | 'export') => void
}) {
  const transferAccess = useTransferAccess(scope)
  const {
    writer,
    mode,
    draft,
    setDraft,
    setEtag,
    latest,
    setLatest,
    invalid,
    setInvalid,
    confirm,
    setConfirm,
    detail,
    preview,
    close,
    edit,
    save,
    access,
    setMode,
  } = model
  const editing = mode === 'edit' || mode === 'create'
  return (
    <BusinessDialog
      open={Boolean(mode) && !writer.verifying}
      onClose={close}
      title={
        editing
          ? m.business_edit()
          : mode === 'preview'
            ? m.business_preview()
            : m.business_dictionary()
      }
    >
      <BusinessWriteNotice writer={writer} />
      {mode === 'detail' && (
        <>
          {detail.isPending && <p role="status">{m.keylo_loading()}</p>}
          <ErrorNotice error={detail.error} />
          {detail.data && (
            <>
              <DictionaryContents value={detail.data.data} />
              <div className="flex flex-wrap gap-2">
                {access.can('write') && <Button onClick={edit}>{m.business_edit()}</Button>}
                {scope.type === 'organization' && transferAccess.exportAllowed && (
                  <Button
                    variant="outline"
                    onClick={() => transfer(detail.data!.data.code, 'export')}
                  >
                    {m.keylo_transfer_export()}
                  </Button>
                )}
                {scope.type === 'organization' && transferAccess.importAllowed && (
                  <Button
                    variant="outline"
                    onClick={() => transfer(detail.data!.data.code, 'import')}
                  >
                    {m.keylo_transfer_import()}
                  </Button>
                )}
                {(scope.type === 'organization' ||
                  (detail.data.data.enabled && detail.data.data.is_public)) && (
                  <Button variant="outline" onClick={() => setMode('preview')}>
                    {m.business_preview()}
                  </Button>
                )}
              </div>
            </>
          )}
        </>
      )}
      {mode === 'preview' && (
        <>
          {preview.isPending && <p role="status">{m.keylo_loading()}</p>}
          <ErrorNotice error={preview.error} />
          {preview.data && <DictionaryContents value={preview.data} />}
          <Button variant="outline" onClick={() => setMode('detail')}>
            {m.keylo_back()}
          </Button>
        </>
      )}
      {editing && (
        <>
          <DictionaryEditor
            value={draft}
            creating={mode === 'create'}
            change={(value) => {
              setDraft(value)
              setConfirm(false)
              setInvalid(false)
            }}
          />
          {invalid && <p role="alert">{m.business_invalid()}</p>}
          {latest && (
            <DictionaryLatest
              latest={latest}
              accept={() => {
                setEtag(latest.etag)
                setLatest(undefined)
              }}
            />
          )}
          {confirm ? (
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
                const valid = dictionarySchema.safeParse(draft).success
                setInvalid(!valid)
                if (valid) {
                  setConfirm(true)
                }
              }}
            >
              {m.business_save()}
            </Button>
          )}
        </>
      )}
    </BusinessDialog>
  )
}
