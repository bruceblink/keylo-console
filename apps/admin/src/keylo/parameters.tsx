import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { type BusinessScope } from './business-access'
import { type Parameter } from './business-contracts'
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
import { ErrorNotice } from './feedback'
import { parameterInput, platformParameterInput } from './parameters-logic'

type VersionedParameter = { data: Parameter; etag: string }
type ParameterMode = 'detail' | 'edit' | 'reset'

type ParameterSave = {
  scope: BusinessScope
  writer: ReturnType<typeof useBusinessWrite>
  parameter?: Parameter
  key?: string
  etag: string
  blocked: boolean
  writable: boolean
  mode?: ParameterMode
  text: string
  checked: boolean
  overridable: boolean
  invalid: () => void
  onSuccess: () => void
  onVerification: () => void
  onConflict: () => Promise<void>
}

function saveParameter(options: ParameterSave) {
  const { scope, writer, parameter, key, etag, blocked, writable, mode } = options
  if (!parameter || !key || !etag || blocked || !writable) {
    return
  }
  const value = parameterInput(parameter, options.text, options.checked)
  const platform = platformParameterInput(
    parameter,
    options.text,
    options.checked,
    options.overridable,
  )
  if (mode !== 'reset' && (value === undefined || !platform)) {
    options.invalid()
    return
  }
  writer.submit(
    (operationId, proof) => {
      if (scope.type === 'platform' && platform) {
        return keyloClient.replacePlatformParameter(key, platform, etag, operationId, proof)
      }
      if (scope.type === 'organization' && (mode === 'reset' || value !== undefined)) {
        return keyloClient.replaceOrganizationParameter(
          scope.organizationId,
          key,
          { value: mode === 'reset' ? null : value! },
          etag,
          operationId,
          proof,
        )
      }
      throw new Error('参数输入无效')
    },
    {
      onSuccess: options.onSuccess,
      onVerification: options.onVerification,
      onConflict: options.onConflict,
    },
  )
}

function displayValue(value: string | number | boolean) {
  if (typeof value === 'boolean') {
    return value ? m.business_enabled() : '—'
  }
  return String(value)
}

function ParameterContents({ value, platform }: { value: Parameter; platform: boolean }) {
  return (
    <dl className="grid min-w-0 gap-2 text-sm wrap-anywhere">
      <div>
        <dt className="font-medium">{m.business_code()}</dt>
        <dd>{value.key}</dd>
      </div>
      <div>
        <dt className="font-medium">{m.business_value()}</dt>
        <dd>{displayValue(value.value)}</dd>
      </div>
      <div>
        <dt className="font-medium">{m.business_default()}</dt>
        <dd>{displayValue(value.default_value)}</dd>
      </div>
      <div>
        <dt className="font-medium">{m.business_overridable()}</dt>
        <dd>{value.overridable ? '✓' : '—'}</dd>
      </div>
      {!platform && (
        <div>
          <dt className="font-medium">{m.business_status()}</dt>
          <dd>{value.overridden ? m.business_overridden() : m.business_inherited()}</dd>
        </div>
      )}
    </dl>
  )
}

function ParameterEditor({
  parameter,
  text,
  setText,
  checked,
  setChecked,
  overridable,
  setOverridable,
  platform,
}: {
  parameter: Parameter
  text: string
  setText: (value: string) => void
  checked: boolean
  setChecked: (value: boolean) => void
  overridable: boolean
  setOverridable: (value: boolean) => void
  platform: boolean
}) {
  return (
    <div className="grid gap-4">
      <BusinessField id="parameter-value" label={m.business_value()}>
        {parameter.value_type === 'boolean' ? (
          <input
            id="parameter-value"
            type="checkbox"
            checked={checked}
            onChange={(event) => setChecked(event.target.checked)}
          />
        ) : (
          <Input
            id="parameter-value"
            value={text}
            inputMode={parameter.value_type === 'integer' ? 'numeric' : 'text'}
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </BusinessField>
      {platform && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={overridable}
            onChange={(event) => setOverridable(event.target.checked)}
          />
          {m.business_overridable()}
        </label>
      )}
    </div>
  )
}

function useParameterQueries(scope: BusinessScope, key: string | undefined) {
  const list = useBusinessList(scope, 'parameters', (page, signal) =>
    scope.type === 'platform'
      ? keyloClient.listPlatformParameters({ page, page_size: 20 }, signal)
      : keyloClient.listOrganizationParameters(
          scope.organizationId,
          { page, page_size: 20 },
          signal,
        ),
  )
  const detail = useBusinessDetail(scope, 'parameters', key, (id, signal) =>
    scope.type === 'platform'
      ? keyloClient.getPlatformParameter(id, signal)
      : keyloClient.getOrganizationParameter(scope.organizationId, id, signal),
  )
  return { list, detail }
}

function useParametersPage(scope: BusinessScope) {
  const access = useBusinessAccess(scope, 'parameters')
  const writer = useBusinessWrite(scope, 'parameters')
  const [key, setKey] = useState<string>()
  const [mode, setMode] = useState<ParameterMode>()
  const [text, setText] = useState('')
  const [checked, setChecked] = useState(false)
  const [overridable, setOverridable] = useState(false)
  const [etag, setEtag] = useState('')
  const [latest, setLatest] = useState<VersionedParameter>()
  const [invalid, setInvalid] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const { list, detail } = useParameterQueries(scope, key)
  const parameter = detail.data?.data
  const writable =
    access.can('write') && (scope.type === 'platform' || Boolean(parameter?.overridable))

  function clear() {
    setMode(undefined)
    setKey(undefined)
    setLatest(undefined)
    setInvalid(false)
    setConfirm(false)
    setEtag('')
    writer.feedback.clear()
  }

  function close() {
    if (!writer.feedback.busy) {
      clear()
    }
  }

  function edit() {
    if (!detail.data || !writable) {
      return
    }
    const value = detail.data.data
    setText(String(value.value))
    setChecked(value.value === true)
    setOverridable(value.overridable)
    setEtag(detail.data.etag)
    setInvalid(false)
    setConfirm(false)
    setMode('edit')
  }

  function reset() {
    if (!detail.data || !writable || !parameter?.overridden) {
      return
    }
    setEtag(detail.data.etag)
    setConfirm(true)
    setMode('reset')
  }

  function save() {
    saveParameter({
      scope,
      writer,
      parameter,
      key,
      etag,
      blocked: Boolean(latest),
      writable,
      mode,
      text,
      checked,
      overridable,
      invalid: () => {
        setInvalid(true)
        setConfirm(false)
      },
      onSuccess: clear,
      onVerification: () => setConfirm(false),
      onConflict: async () => {
        setEtag('')
        setConfirm(false)
        const result = await detail.refetch()
        setLatest(result.isSuccess ? result.data : undefined)
      },
    })
  }

  return {
    access,
    writer,
    key,
    setKey,
    mode,
    setMode,
    text,
    setText,
    checked,
    setChecked,
    overridable,
    setOverridable,
    latest,
    setLatest,
    setEtag,
    invalid,
    setInvalid,
    confirm,
    setConfirm,
    list,
    detail,
    parameter,
    writable,
    close,
    edit,
    reset,
    save,
    etag,
  }
}

export function ParametersPage({ scope }: { scope: BusinessScope }) {
  const page = useParametersPage(scope)
  const { writer, mode } = page
  const platform = scope.type === 'platform'
  return (
    <BusinessPage title={m.business_parameters()} description={m.business_parameter_intro()}>
      {!mode && <BusinessWriteNotice writer={writer} />}
      <BusinessTable
        list={page.list}
        columns={[
          { title: m.business_code(), render: (item) => item.key },
          { title: m.business_value(), render: (item) => displayValue(item.value) },
          {
            title: platform ? m.business_overridable() : m.business_status(),
            render: (item) =>
              platform
                ? item.overridable
                  ? m.business_enabled()
                  : '—'
                : item.overridden
                  ? m.business_overridden()
                  : m.business_inherited(),
          },
        ]}
        actions={(item) => (
          <Button
            variant="outline"
            onClick={() => {
              page.setKey(item.key)
              page.setMode('detail')
            }}
          >
            {m.business_details()}
          </Button>
        )}
      />
      <ParameterDialog page={page} scope={scope} />
    </BusinessPage>
  )
}

function ParameterDialog({
  page,
  scope,
}: {
  page: ReturnType<typeof useParametersPage>
  scope: BusinessScope
}) {
  const { writer, parameter, mode, latest } = page
  const editing = mode === 'edit' || mode === 'reset'
  const platform = scope.type === 'platform'
  return (
    <BusinessDialog
      open={Boolean(mode) && !writer.verifying}
      onClose={page.close}
      title={editing ? m.business_edit() : m.business_parameter()}
    >
      <BusinessWriteNotice writer={writer} />
      {page.detail.isPending && <p role="status">{m.keylo_loading()}</p>}
      <ErrorNotice error={page.detail.error} />
      {parameter && <ParameterContents value={parameter} platform={platform} />}
      {scope.type === 'organization' && parameter && !parameter.overridable && (
        <p role="status">{m.business_override_disabled()}</p>
      )}
      {mode === 'detail' && page.writable && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={page.edit}>{m.business_edit()}</Button>
          {scope.type === 'organization' && parameter?.overridden && (
            <Button variant="outline" onClick={page.reset}>
              {m.business_reset()}
            </Button>
          )}
        </div>
      )}
      {mode === 'edit' && parameter && (
        <ParameterEditor
          parameter={parameter}
          text={page.text}
          setText={(value) => {
            page.setText(value)
            page.setConfirm(false)
          }}
          checked={page.checked}
          setChecked={(value) => {
            page.setChecked(value)
            page.setConfirm(false)
          }}
          overridable={page.overridable}
          setOverridable={(value) => {
            page.setOverridable(value)
            page.setConfirm(false)
          }}
          platform={platform}
        />
      )}
      {page.invalid && <p role="alert">{m.business_invalid()}</p>}
      {latest && (
        <div className="grid gap-2">
          <p>{m.business_latest()}</p>
          <ParameterContents value={latest.data} platform={platform} />
          <Button
            variant="outline"
            onClick={() => {
              page.setEtag(latest.etag)
              page.setLatest(undefined)
              page.setConfirm(mode === 'reset')
            }}
          >
            {m.business_confirm()}
          </Button>
        </div>
      )}
      {editing && (
        <Button
          disabled={writer.feedback.busy || Boolean(latest) || !page.etag || !page.writable}
          onClick={() => {
            if (mode === 'reset' || page.confirm) {
              page.save()
            } else if (
              parameter &&
              parameterInput(parameter, page.text, page.checked) !== undefined
            ) {
              page.setInvalid(false)
              page.setConfirm(true)
            } else {
              page.setInvalid(true)
            }
          }}
        >
          {page.confirm || mode === 'reset' ? m.business_confirm() : m.business_save()}
        </Button>
      )}
    </BusinessDialog>
  )
}
