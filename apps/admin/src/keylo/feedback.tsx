import { PasswordInput } from '@/components/password-input'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useEffect, useLayoutEffect, useState, type InputHTMLAttributes } from 'react'

import { KeyloError } from './client'

export function useFeedback() {
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const [until, setUntil] = useState(0)
  const [now, setNow] = useState(Date.now)
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  useEffect(() => {
    if (!until) {
      return
    }
    const timer = window.setInterval(() => {
      const time = Date.now()
      setNow(time)
      if (time >= until) {
        setUntil(0)
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [until])

  function fail(cause: unknown) {
    setError(cause)
    if (cause instanceof KeyloError) {
      if (cause.retryAfter) {
        setNow(Date.now())
        setUntil(Date.now() + cause.retryAfter * 1000)
      }
    }
  }
  function clear() {
    setError(undefined)
  }
  async function run(action: () => Promise<void>) {
    if (busy || seconds) {
      return
    }
    clear()
    setBusy(true)
    try {
      await action()
    } catch (cause) {
      fail(cause)
    } finally {
      setBusy(false)
    }
  }
  return { error, busy, seconds, clear, run }
}

/** 查询限流按服务给出的重试时间倒计时。到期或卸载后停止计时。 */
export function useRetrySeconds(error: unknown, updatedAt: number): number {
  const until =
    error instanceof KeyloError && error.retryAfter && updatedAt > 0
      ? updatedAt + error.retryAfter * 1000
      : 0
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!until) {
      return
    }
    let timer: number
    function tick() {
      const time = Date.now()
      setNow(time)
      if (time < until) {
        timer = window.setTimeout(tick, Math.min(1000, until - time))
      }
    }
    // 缓存可能在组件挂载前已过期。立即更新时钟并停止计时。
    timer = window.setTimeout(tick, Math.min(1000, Math.max(0, until - Date.now())))
    return () => window.clearTimeout(timer)
  }, [until])
  return until ? Math.max(0, Math.ceil((until - Math.max(now, updatedAt)) / 1000)) : 0
}

function errorMessage(error: unknown) {
  if (!(error instanceof KeyloError)) {
    return m.keylo_failure()
  }
  switch (error.code) {
    case 'installation_unknown':
      return m.keylo_install_unknown()
    case 'logout_unknown':
      return m.keylo_logout_unknown()
    case 'logout_active':
      return m.keylo_logout_active()
    case 'invalid_response':
      return m.keylo_invalid_response()
    case 'network_error':
      return m.keylo_network()
    case 'timeout':
      return m.keylo_timeout()
    case 'invalid_credentials':
      return m.keylo_invalid_credentials()
    case 'last_admin':
      return m.keylo_error_last_admin()
    case 'version_conflict':
    case 'precondition_failed':
      return m.keylo_error_version()
    case 'idempotency_conflict':
      return m.keylo_error_idempotency()
    case 'step_up_required':
      return m.keylo_error_stepup()
    case 'step_up_cancelled':
      return m.keylo_error_stepup_cancelled()
    case 'step_up_expired':
      return m.keylo_error_stepup_expired()
    case 'invitation_unavailable':
      return m.keylo_error_invitation()
    case 'account_exists':
      return m.keylo_error_account_exists()
    case 'operation_unknown':
    case 'operation_expired':
      return m.keylo_error_unknown()
    case 'not_found':
      return m.keylo_error_not_found()
    case 'unauthenticated':
      return m.keylo_expired()
    default:
      if (error.status === 429) {
        return m.keylo_rate()
      }
      if (error.status === 403) {
        return m.keylo_forbidden()
      }
      if (error.status >= 500) {
        return m.keylo_unavailable()
      }
      if (error.status === 400) {
        return m.keylo_invalid_input()
      }
      return m.keylo_failure()
  }
}

export function ErrorNotice({
  error,
  seconds = 0,
  message,
}: {
  error: unknown
  seconds?: number
  message?: string
}) {
  const [copied, setCopied] = useState(false)
  if (!error) {
    return null
  }
  const id =
    error instanceof KeyloError && /^[a-zA-Z0-9_-]{1,128}$/.test(error.request_id)
      ? error.request_id
      : ''
  return (
    <div
      role="alert"
      className="border-destructive/40 bg-destructive/5 text-foreground grid gap-2 rounded-lg border p-3 text-sm"
    >
      <p>{message ?? errorMessage(error)}</p>
      {seconds > 0 && <p>{m.keylo_wait({ seconds })}</p>}
      {id && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="break-all tabular-nums">{id}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void navigator.clipboard
                .writeText(id)
                .then(() => setCopied(true))
                .catch(() => setCopied(false))
            }}
          >
            {copied ? m.keylo_copied() : m.keylo_copy_id()}
          </Button>
        </div>
      )}
    </div>
  )
}

export function Field({
  label,
  error,
  type,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; name: string; error?: string }) {
  const id = `keylo-${props.name}`
  const accessibility = {
    id,
    'aria-invalid': Boolean(error),
    'aria-describedby':
      [props['aria-describedby'], error ? `${id}-error` : undefined].filter(Boolean).join(' ') ||
      undefined,
  }
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {type === 'password' && props.name === 'password' ? (
        <PasswordInput
          {...props}
          {...accessibility}
          className="[&_input[aria-invalid=true]]:border-destructive [&_input]:h-11 [&_input]:pe-10"
        />
      ) : (
        <Input {...props} {...accessibility} type={type} className="h-11" />
      )}
      {error && (
        <p id={`${id}-error`} className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  )
}

export const usernameProps = {
  autoCapitalize: 'none',
  autoCorrect: 'off',
  spellCheck: false,
  autoComplete: 'username',
} as const
export const codeProps = {
  type: 'text',
  inputMode: 'numeric',
  autoComplete: 'one-time-code',
  pattern: '[0-9]{6}',
  maxLength: 6,
} as const

/** 在字段提交到 DOM 且可用后聚焦。用户已移到其他输入框时取消请求。 */
export function useFieldFocus(initial?: string) {
  const [target, setTarget] = useState<{ name: string; previous: Element | null } | null>(
    initial ? { name: initial, previous: null } : null,
  )
  useLayoutEffect(() => {
    if (!target) {
      return
    }
    const element = document.getElementById(`keylo-${target.name}`)
    const active = document.activeElement
    if (active instanceof HTMLInputElement && active !== target.previous && active !== element) {
      setTarget(null)
      return
    }
    if (element && !element.matches(':disabled')) {
      element.focus()
      setTarget(null)
    }
  })
  return (name: string | undefined) => {
    if (name) {
      setTarget({ name, previous: document.activeElement })
    }
  }
}
