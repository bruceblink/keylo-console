import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useForm } from '@tanstack/react-form'
import { LoaderCircle } from 'lucide-react'
import { useState, type InputHTMLAttributes } from 'react'

import { KeyloError, keyloClient } from './client'
import { type PendingVerification } from './contracts'
import {
  codeProps,
  ErrorNotice,
  Field,
  usernameProps,
  useFeedback,
  useFieldFocus,
  useRetrySeconds,
} from './feedback'
import { navigate, PageLink } from './navigation'
import { safeReturn } from './recovery'
import { useKeylo } from './store'
import { usePageTitle } from './title'

type LoginField = 'username' | 'password' | 'code'

function loginIssues(
  value: { username: string; password: string; code: string },
  verifying: boolean,
) {
  const issues: Partial<Record<LoginField, string>> = {}
  if (verifying) {
    if (!/^[0-9]{6}$/.test(value.code)) {
      issues.code = m.keylo_bad_code()
    }
  } else {
    if (!value.username) {
      issues.username = m.keylo_required()
    }
    if (!value.password) {
      issues.password = m.keylo_required()
    }
  }
  return issues
}

function useSignIn(available: boolean) {
  const setSession = useKeylo((state) => state.setSession)
  const setBootstrap = useKeylo((state) => state.setBootstrap)
  const feedback = useFeedback()
  const focusField = useFieldFocus()
  const [pending, setPending] = useState<PendingVerification>()
  usePageTitle(pending ? m.keylo_verify_title() : m.keylo_login_title())
  const form = useForm({
    defaultValues: { username: '', password: '', code: '' },
    onSubmit: async ({ value }) => {
      await feedback.run(async () => {
        try {
          if (pending) {
            return complete(await keyloClient.verifyLogin(pending.verification_id, value.code))
          }
          const result = await keyloClient.login({
            username: value.username,
            password: value.password,
          })
          if (result.kind === 'session') {
            return complete(result.session)
          }
          form.setFieldValue('password', '')
          setPending(result)
          focusField('code')
        } catch (error) {
          if (error instanceof KeyloError) {
            let first: LoginField | undefined
            for (const issue of error.issues ?? []) {
              const name = issue.path.at(-1)
              if (name === 'username' || name === 'password' || name === 'code') {
                setIssue(name, m.keylo_invalid_input())
                first ??= name
              }
            }
            focusField(first)
            if (error.status === 403 || (pending && error.code === 'unauthenticated')) {
              setPending(undefined)
              form.setFieldValue('code', '')
              setBootstrap(await keyloClient.bootstrap())
            }
          }
          throw error
        }
      })
    },
  })

  function complete(session: Parameters<typeof setSession>[0]) {
    form.setFieldValue('password', '')
    form.setFieldValue('code', '')
    setSession(session)
    navigate(safeReturn(new URLSearchParams(window.location.search).get('return')), true)
  }
  function setIssue(name: LoginField, message?: string) {
    form.setFieldMeta(name, (meta) => ({
      ...meta,
      errorMap: { ...meta.errorMap, onMount: message },
    }))
  }
  function submit() {
    if (!available) {
      return
    }
    const value = form.state.values
    const issues = loginIssues(value, Boolean(pending))
    const names = Object.keys(issues) as LoginField[]
    for (const name of names) {
      setIssue(name, issues[name])
    }
    if (names.length) {
      return focusField(names[0])
    }
    void form.handleSubmit()
  }
  function field(name: LoginField, label: string, props: InputHTMLAttributes<HTMLInputElement>) {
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
                const value = event.target.value
                if (name === 'code' ? /^[0-9]{6}$/.test(value) : Boolean(value)) {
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
  function backToLogin() {
    setPending(undefined)
    form.setFieldValue('code', '')
    feedback.clear()
    focusField('username')
  }
  return { pending, feedback, submit, field, backToLogin }
}

function EntryError({ error, retry }: { error: unknown; retry: () => void }) {
  const [failedAt] = useState(Date.now)
  const seconds = useRetrySeconds(error, failedAt)
  return (
    <div className="grid gap-3">
      <ErrorNotice error={error} seconds={seconds} />
      <Button type="button" variant="outline" disabled={Boolean(seconds)} onClick={retry}>
        {m.keylo_retry()}
      </Button>
    </div>
  )
}

export function SignInPage({
  available,
  checking = false,
  error,
  unavailable,
  retry,
}: {
  available: boolean
  checking?: boolean
  error?: unknown
  unavailable?: boolean
  retry: () => void
}) {
  const { pending, feedback, submit, field, backToLogin } = useSignIn(available)
  const invitations = useKeylo(
    (state) =>
      state.phase === 'ready' &&
      state.bootstrap?.installation === 'ready' &&
      state.bootstrap.modules.includes('organization-management'),
  )
  return (
    <div className="grid gap-5">
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold tracking-tight focus:outline-none">
          {pending ? m.keylo_verify_title() : m.keylo_login_title()}
        </h1>
        <p className="text-muted-foreground text-sm">
          {pending ? m.keylo_verify_hint() : m.keylo_login_intro()}
        </p>
      </header>
      {Boolean(error) && <EntryError error={error} retry={retry} />}
      {unavailable && (
        <div className="grid gap-3">
          <p role="alert">{m.keylo_unavailable()}</p>
          <Button type="button" variant="outline" onClick={retry}>
            {m.keylo_retry()}
          </Button>
        </div>
      )}
      <ErrorNotice error={feedback.error} seconds={feedback.seconds} />
      <form
        method="post"
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <fieldset disabled={feedback.busy || Boolean(feedback.seconds)} className="grid gap-4">
          {pending ? (
            field('code', m.keylo_code(), { ...codeProps, required: true })
          ) : (
            <>
              {field('username', m.keylo_username(), { ...usernameProps, required: true })}
              {field('password', m.keylo_password(), {
                type: 'password',
                autoComplete: 'current-password',
                required: true,
              })}
            </>
          )}
          <Button
            type="submit"
            className="h-11"
            disabled={!available}
            aria-busy={checking || undefined}
          >
            {checking && <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />}
            {feedback.busy ? m.keylo_working() : pending ? m.keylo_verify_login() : m.keylo_login()}
          </Button>
          {pending && (
            <Button type="button" variant="outline" onClick={backToLogin}>
              {m.keylo_return_login()}
            </Button>
          )}
        </fieldset>
      </form>
      {!pending && checking && <div aria-hidden="true" className="min-h-5" />}
      {!pending && available && invitations && (
        <PageLink
          href="/accept-invitation"
          className="text-muted-foreground hover:text-foreground w-fit text-sm underline underline-offset-4 focus-visible:outline-2"
        >
          {m.keylo_accept_title()}
        </PageLink>
      )}
    </div>
  )
}
