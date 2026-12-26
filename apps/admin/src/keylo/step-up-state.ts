import { create } from 'zustand'

import { KeyloError } from './client'

interface Prompt {
  id: string
  resolve: (proof: string) => void
  reject: (error: unknown) => void
}

export const usePrompt = create<{ pending?: Prompt }>(() => ({}))
export type { Prompt }

export function stepUpCancelled() {
  return new KeyloError(0, { code: 'step_up_cancelled', message: '', request_id: '' })
}

export function cancelStepUp() {
  const pending = usePrompt.getState().pending
  usePrompt.setState({ pending: undefined })
  pending?.reject(stepUpCancelled())
}
