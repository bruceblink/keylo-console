import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useForm } from '@tanstack/react-form'
import { useState, type InputHTMLAttributes } from 'react'

import { KeyloError, keyloClient } from './client'
import { type AcceptInvitationRequest } from './contracts'
import { ErrorNotice, Field, usernameProps, useFeedback, useFieldFocus } from './feedback'
import { validateInvitationAccount } from './invitation-logic'
import { navigate, PageLink } from './navigation'
import { usePageTitle } from './title'

type InvitationField = keyof AcceptInvitationRequest

function useAcceptInvitation() {
  const feedback = useFeedback()
  const focusField = useFieldFocus()
  const [unknown, setUnknown] = useState(false)
  usePageTitle(m.keylo_accept_title())
  const form = useForm({
    defaultValues: { invitation_credential: '', username: '', password: '' },
    onSubmit: async ({ value }) => {
      await feedback.run(async () => {
        try {
          await keyloClient.acceptInvitation(value)
          navigate('/sign-in', true)
        } catch (error) {
          if (error instanceof KeyloError) {
            if (
              error.status >= 500 ||
              ['network_error', 'timeout', 'invalid_response'].includes(error.code)
            ) {
              setUnknown(true)
            } else {
              let first: InvitationField | undefined
              for (const issue of error.issues ?? []) {
                const name = issue.path.at(-1)
                if (
                  name === 'invitation_credential' ||
                  name === 'username' ||
                  name === 'password'
                ) {
                  setIssue(name, m.keylo_invalid_input())
                  first ??= name
                }
              }
              focusField(first ?? 'invitation_credential')
            }
          }
          throw error
        } finally {
          form.setFieldValue('invitation_credential', '')
          form.setFieldValue('password', '')
        }
      })
    },
  })

  function setIssue(name: InvitationField, message?: string) {
    form.setFieldMeta(name, (meta) => ({
      ...meta,
      errorMap: { ...meta.errorMap, onMount: message },
    }))
  }
  function submit() {
    const issues = validateInvitationAccount(form.state.values)
    const names = Object.keys(issues) as InvitationField[]
    for (const name of names) {
      const issue = issues[name]
      setIssue(
        name,
        issue === 'required'
          ? m.keylo_required()
          : issue === 'password'
            ? m.keylo_password_hint()
            : m.keylo_invalid_input(),
      )
    }
    if (names.length) {
      focusField(names[0])
      return
    }
    void form.handleSubmit()
  }
  return { form, feedback, unknown, setIssue, submit }
}

export function AcceptInvitationPage() {
  const { form, feedback, unknown, setIssue, submit } = useAcceptInvitation()
  function field(
    name: InvitationField,
    label: string,
    props: InputHTMLAttributes<HTMLInputElement>,
  ) {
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
                setIssue(name)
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
          {m.keylo_accept_title()}
        </h1>
        <p className="text-muted-foreground text-sm">{m.keylo_accept_intro()}</p>
      </header>
      <ErrorNotice
        error={feedback.error}
        seconds={feedback.seconds}
        message={unknown ? m.keylo_accept_unknown() : undefined}
      />
      {!unknown && (
        <form
          method="post"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <fieldset disabled={feedback.busy || Boolean(feedback.seconds)} className="grid gap-4">
            {field('invitation_credential', m.keylo_accept_credential(), {
              type: 'password',
              autoComplete: 'off',
              required: true,
            })}
            {field('username', m.keylo_username(), { ...usernameProps, required: true })}
            {field('password', m.keylo_accept_password(), {
              type: 'password',
              autoComplete: 'new-password',
              required: true,
              'aria-describedby': 'keylo-accept-password-hint',
            })}
            <p id="keylo-accept-password-hint" className="text-muted-foreground text-xs">
              {m.keylo_password_hint()}
            </p>
            <Button type="submit" className="h-11">
              {feedback.busy ? m.keylo_working() : m.keylo_accept_submit()}
            </Button>
          </fieldset>
        </form>
      )}
      <PageLink
        href="/sign-in"
        className="text-muted-foreground hover:text-foreground w-fit text-sm underline underline-offset-4 focus-visible:outline-2"
      >
        {m.keylo_return_login()}
      </PageLink>
    </div>
  )
}
