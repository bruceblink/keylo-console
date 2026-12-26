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
import { create } from 'zustand'

import { KeyloError, keyloClient, withStepUp } from './client'
import { codeProps, ErrorNotice, Field, useFeedback, useFieldFocus } from './feedback'

interface Prompt {
  id: string
  resolve: (proof: string) => void
  reject: () => void
}
const usePrompt = create<{ pending?: Prompt }>(() => ({}))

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
          pending: {
            id,
            resolve,
            reject: () =>
              reject(
                new KeyloError(0, {
                  code: 'step_up_cancelled',
                  message: '',
                  request_id: '',
                }),
              ),
          },
        })
      }),
  )
}

export function cancelStepUp() {
  const pending = usePrompt.getState().pending
  usePrompt.setState({ pending: undefined })
  pending?.reject()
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
      const proof = await keyloClient.stepUp(prompt.id, code)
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
