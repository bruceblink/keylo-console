import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useForm } from '@tanstack/react-form'
import { useState, type InputHTMLAttributes } from 'react'

import { KeyloError, keyloClient } from './client'
import { ErrorNotice, Field, usernameProps, useFeedback, useFieldFocus } from './feedback'
import { navigate } from './navigation'
import { installAndCheck } from './recovery'
import { useKeylo } from './store'
import { usePageTitle } from './title'

type SetupField = 'installation_credential' | 'organization_name' | 'username' | 'password'

function validPassword(value: string) {
  const bytes = new TextEncoder().encode(value).length
  return (
    bytes >= 8 &&
    bytes <= 72 &&
    /[A-Z]/.test(value) &&
    /[a-z]/.test(value) &&
    /[0-9]/.test(value) &&
    /[!@#$%^&*()_+\-=[\]{}|;':",./<>?]/.test(value)
  )
}

function hasControl(value: string) {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0)
    return code < 32 || (code >= 127 && code <= 159)
  })
}

function validateStep(step: number, value: Record<SetupField, string>) {
  const issues: Partial<Record<SetupField, string>> = {}
  if (step === 1) {
    if (!value.installation_credential) {
      issues.installation_credential = m.keylo_required()
    }
    if (!value.organization_name.trim()) {
      issues.organization_name = m.keylo_required()
    } else if (
      Array.from(value.organization_name).length > 200 ||
      hasControl(value.organization_name)
    ) {
      issues.organization_name = m.keylo_invalid_input()
    }
  } else {
    if (!value.username) {
      issues.username = m.keylo_required()
    } else if (
      value.username.trim() !== value.username ||
      hasControl(value.username) ||
      new TextEncoder().encode(value.username).length > 255
    ) {
      issues.username = m.keylo_invalid_input()
    }
    if (!value.password) {
      issues.password = m.keylo_required()
    } else if (!validPassword(value.password)) {
      issues.password = m.keylo_password_hint()
    }
  }
  return issues
}

function applySetupIssues(
  error: KeyloError,
  setIssue: (name: SetupField, message?: string) => void,
) {
  let first: SetupField | undefined
  for (const issue of error.issues ?? []) {
    const name = issue.path.at(-1)
    if (
      name === 'installation_credential' ||
      name === 'organization_name' ||
      name === 'username' ||
      name === 'password'
    ) {
      setIssue(name, m.keylo_invalid_input())
      first ??= name
    }
  }
  return first
}

function useSetup() {
  const setBootstrap = useKeylo((state) => state.setBootstrap)
  const feedback = useFeedback()
  const focusField = useFieldFocus()
  const [step, setStep] = useState(1)
  const [unknown, setUnknown] = useState(false)
  const [notInstalled, setNotInstalled] = useState(false)
  usePageTitle(`${m.keylo_setup_title()} · ${m.keylo_step({ step })}`)
  const form = useForm({
    defaultValues: {
      installation_credential: '',
      organization_name: '',
      username: '',
      password: '',
    },
    onSubmit: async ({ value }) => {
      await feedback.run(async () => {
        try {
          const result = await installAndCheck(keyloClient, {
            installation_credential: value.installation_credential,
            organization_name: value.organization_name,
            administrator: { username: value.username, password: value.password },
          })
          setBootstrap(result.bootstrap)
          clearSecrets()
          if (result.bootstrap.installation === 'ready') {
            navigate('/sign-in', true)
          } else if (result.bootstrap.installation === 'unavailable') {
            setUnknown(true)
          } else {
            setNotInstalled(true)
            setStep(1)
          }
        } catch (error) {
          if (error instanceof KeyloError) {
            const first = applySetupIssues(error, setIssue)
            if (first === 'organization_name' || first === 'installation_credential') {
              setStep(1)
            }
            if (first) {
              focusField(first)
            }
            if (error.code === 'installation_unknown') {
              setUnknown(true)
              clearSecrets()
            }
            if (error.status === 403) {
              clearSecrets()
              setStep(1)
              const refreshed = await keyloClient.bootstrap()
              setBootstrap(refreshed)
              focusField('installation_credential')
              if (refreshed.installation === 'ready') {
                navigate('/sign-in', true)
              }
            }
          }
          throw error
        }
      })
    },
  })

  function setIssue(name: SetupField, message?: string) {
    form.setFieldMeta(name, (meta) => ({
      ...meta,
      errorMap: { ...meta.errorMap, onMount: message },
    }))
  }
  function clearSecrets() {
    form.setFieldValue('installation_credential', '')
    form.setFieldValue('password', '')
  }
  function submitStep() {
    const issues = validateStep(step, form.state.values)
    const names = Object.keys(issues) as SetupField[]
    for (const name of names) {
      setIssue(name, issues[name])
    }
    if (names.length) {
      return focusField(names[0])
    }
    feedback.clear()
    setNotInstalled(false)
    if (step === 1) {
      setStep(2)
      focusField('username')
    } else {
      void form.handleSubmit()
    }
  }
  function check() {
    void feedback.run(async () => {
      const refreshed = await keyloClient.bootstrap()
      setBootstrap(refreshed)
      if (refreshed.installation === 'ready') {
        navigate('/sign-in', true)
      } else if (refreshed.installation === 'setup_required') {
        setUnknown(false)
        setStep(1)
      }
    })
  }
  return {
    step,
    setStep,
    unknown,
    notInstalled,
    feedback,
    submitStep,
    check,
    form,
    setIssue,
    focusField,
  }
}

export function SetupPage() {
  const model = useSetup()
  return <SetupView model={model} />
}

function SetupView({ model }: { model: ReturnType<typeof useSetup> }) {
  const {
    step,
    setStep,
    unknown,
    notInstalled,
    feedback,
    submitStep,
    check,
    form,
    setIssue,
    focusField,
  } = model
  function field(name: SetupField, label: string, props: InputHTMLAttributes<HTMLInputElement>) {
    return (
      <form.Field name={name}>
        {(control) => {
          const issue = control.state.meta.errors[0]
          return (
            <Field
              {...props}
              name={name}
              label={label}
              value={control.state.value}
              error={typeof issue === 'string' ? issue : undefined}
              onChange={(event) => {
                control.handleChange(event.target.value)
                const stepForField =
                  name === 'installation_credential' || name === 'organization_name' ? 1 : 2
                if (
                  !validateStep(stepForField, { ...form.state.values, [name]: event.target.value })[
                    name
                  ]
                ) {
                  setIssue(name)
                }
              }}
              onBlur={control.handleBlur}
            />
          )
        }}
      </form.Field>
    )
  }
  return (
    <div className="grid gap-5">
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold tracking-tight focus:outline-none">
          {m.keylo_setup_title()}
        </h1>
        <p className="text-muted-foreground text-sm">{m.keylo_setup_intro()}</p>
      </header>
      <ErrorNotice error={feedback.error} seconds={feedback.seconds} />
      {notInstalled && <p role="status">{m.keylo_not_installed()}</p>}
      {unknown ? (
        <div className="grid gap-3">
          <p>{m.keylo_install_unknown()}</p>
          <Button disabled={feedback.busy} onClick={check}>
            {m.keylo_check()}
          </Button>
        </div>
      ) : (
        <form
          method="post"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            submitStep()
          }}
        >
          <fieldset disabled={feedback.busy || Boolean(feedback.seconds)} className="grid gap-4">
            <legend className="text-muted-foreground mb-3 text-sm" aria-live="polite">
              {m.keylo_step({ step })}
            </legend>
            {step === 1 ? (
              <>
                {field('installation_credential', m.keylo_credential(), {
                  type: 'password',
                  autoComplete: 'off',
                  required: true,
                })}
                {field('organization_name', m.keylo_organization_name(), {
                  autoComplete: 'organization',
                  required: true,
                })}
                <Button type="submit" className="h-11">
                  {m.keylo_next()}
                </Button>
              </>
            ) : (
              <>
                {field('username', m.keylo_admin_username(), { ...usernameProps, required: true })}
                {field('password', m.keylo_admin_password(), {
                  type: 'password',
                  autoComplete: 'new-password',
                  required: true,
                  'aria-describedby': 'keylo-password-hint',
                })}
                <p id="keylo-password-hint" className="text-muted-foreground text-xs">
                  {m.keylo_password_hint()}
                </p>
                <SetupActions
                  busy={feedback.busy}
                  onBack={() => {
                    feedback.clear()
                    setStep(1)
                    focusField('installation_credential')
                  }}
                />
              </>
            )}
          </fieldset>
        </form>
      )}
    </div>
  )
}

function SetupActions({ busy, onBack }: { busy: boolean; onBack: () => void }) {
  return (
    <div className="flex gap-2">
      <Button type="button" variant="outline" onClick={onBack}>
        {m.keylo_back()}
      </Button>
      <Button type="submit" className="h-11">
        {busy ? m.keylo_working() : m.keylo_install()}
      </Button>
    </div>
  )
}
