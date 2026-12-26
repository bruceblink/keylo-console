import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { KeyloError, keyloClient, withStepUp } from './client'
import { codeProps, ErrorNotice, Field, useFeedback, useFieldFocus } from './feedback'
import { refreshSession } from './session-actions'
import { cancelStepUp, type Prompt, usePrompt } from './step-up-state'
import { useKeylo } from './store'

export { cancelStepUp } from './step-up-state'

/** 调用方应闭包保留原请求正文、版本和幂等键。复验取消时不重发。 */
export function protectedWrite<T>(write: (proof?: string) => Promise<T>) {
  return withStepUp(
    write,
    (id) =>
      new Promise<string>((resolve, reject) => {
        if (usePrompt.getState().pending) {
          reject(new Error('复验正在进行。'))
          return
        }
        usePrompt.setState({
          pending: { id, resolve, reject },
        })
      }),
  )
}

function Verification({ prompt }: { prompt: Prompt }) {
  const feedback = useFeedback()
  const [code, setCode] = useState('')
  const [invalid, setInvalid] = useState(false)
  const focusField = useFieldFocus('stepup_code')
  function submit() {
    if (!/^[0-9]{6}$/.test(code)) {
      setInvalid(true)
      focusField('stepup_code')
      return
    }
    void feedback.run(async () => {
      let proof: string
      try {
        proof = await keyloClient.stepUp(prompt.id, code)
      } catch (error) {
        if (
          !(error instanceof KeyloError) ||
          error.status !== 401 ||
          error.code !== 'unauthenticated'
        ) {
          throw error
        }
        if (usePrompt.getState().pending !== prompt) {
          return
        }
        usePrompt.setState({ pending: undefined })
        // 复验请求可能过期，也可能是会话失效。读取会话后由用户重新确认。
        try {
          await refreshSession()
        } catch (sessionError) {
          if (!(sessionError instanceof KeyloError) || sessionError.status !== 401) {
            useKeylo.getState().setOrganizationUncertain(true)
          }
        }
        prompt.reject(
          new KeyloError(0, { code: 'step_up_expired', message: '', request_id: error.request_id }),
        )
        return
      }
      if (usePrompt.getState().pending !== prompt) {
        return
      }
      usePrompt.setState({ pending: undefined })
      prompt.resolve(proof)
    })
  }
  return (
    <DialogContent showCloseButton={false}>
      <DialogHeader>
        <DialogTitle>{m.keylo_stepup()}</DialogTitle>
        <DialogDescription>{m.keylo_verify_hint()}</DialogDescription>
      </DialogHeader>
      <form
        method="post"
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <Field
          label={m.keylo_code()}
          name="stepup_code"
          {...codeProps}
          required
          value={code}
          onChange={(event) => {
            setCode(event.target.value)
            setInvalid(false)
          }}
          error={invalid ? m.keylo_bad_code() : undefined}
        />
        <ErrorNotice error={feedback.error} seconds={feedback.seconds} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={cancelStepUp}>
            {m.keylo_cancel()}
          </Button>
          <Button type="submit" disabled={feedback.busy || Boolean(feedback.seconds)}>
            {m.keylo_verify()}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}

export function StepUpDialog() {
  const prompt = usePrompt((state) => state.pending)
  return (
    <Dialog
      open={Boolean(prompt)}
      onOpenChange={(open) => {
        if (!open) {
          cancelStepUp()
        }
      }}
    >
      {prompt && <Verification prompt={prompt} />}
    </Dialog>
  )
}
