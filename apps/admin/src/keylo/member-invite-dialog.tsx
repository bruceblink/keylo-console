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

import { KeyloError, keyloClient } from './client'
import { invitationRecipientSchema } from './contracts'
import { ErrorNotice, Field, useFeedback } from './feedback'
import { invitationNotice, recoveryNotice, type MemberNotice } from './member-operation'
import { readScopedOperation, scopedProtectedWrite, useOperationScope } from './member-write'
import { createOperationId, executeOperation } from './operation'
import { useOrgAccess } from './org-access'

export function MemberInviteDialog({
  organizationId,
  organizationName,
  onClose,
  publish,
}: {
  organizationId: string
  organizationName: string
  onClose: () => void
  publish: (notice: MemberNotice) => void
}) {
  const [open, setOpen] = useState(true)
  const [recipient, setRecipient] = useState('')
  const [invalid, setInvalid] = useState(false)
  const feedback = useFeedback()
  const begin = useOperationScope()
  const { handleError } = useOrgAccess()

  function submit() {
    const email = recipient.trim().toLowerCase()
    if (!invitationRecipientSchema.safeParse(email).success) {
      setInvalid(true)
      return
    }
    const operationId = createOperationId()
    void feedback.run(async () => {
      const scope = begin()
      try {
        const result = await executeOperation(
          operationId,
          () =>
            scopedProtectedWrite(
              scope,
              (proof) =>
                keyloClient.inviteMember(organizationId, { recipient: email }, operationId, proof),
              () => setOpen(false),
            ),
          readScopedOperation(scope),
          { signal: scope.signal },
        )
        scope.check()
        publish(
          result.status === 'written'
            ? invitationNotice(operationId, result.data)
            : recoveryNotice({ kind: 'invitation', operationId, status: 'unknown' }, result),
        )
        onClose()
      } catch (error) {
        if (scope.signal.aborted) {
          return
        }
        if (error instanceof KeyloError && error.status === 410) {
          publish({ kind: 'invitation', operationId, status: 'unknown', reason: 'expired' })
          onClose()
          return
        }
        setOpen(true)
        if (error instanceof KeyloError && error.code === 'step_up_cancelled') {
          return
        }
        await handleError(error)
        throw error
      } finally {
        scope.end()
      }
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !feedback.busy) {
          onClose()
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.keylo_invite_title()}</DialogTitle>
          <DialogDescription>{m.keylo_invite_description()}</DialogDescription>
        </DialogHeader>
        <p className="min-w-0 text-sm font-medium wrap-anywhere">{organizationName}</p>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <Field
            label={m.keylo_invite_recipient()}
            name="invite_recipient"
            type="email"
            autoComplete="email"
            value={recipient}
            error={invalid ? m.keylo_invite_invalid() : undefined}
            onChange={(event) => {
              setRecipient(event.target.value)
              setInvalid(false)
            }}
          />
          <ErrorNotice error={feedback.error} seconds={feedback.seconds} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={feedback.busy} onClick={onClose}>
              {m.keylo_cancel()}
            </Button>
            <Button type="submit" disabled={feedback.busy || Boolean(feedback.seconds)}>
              {m.keylo_invite_send()}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
