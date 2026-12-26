import type { AnnouncementStatus } from './business-contracts'

/** UTC 时间保留原始小数秒。比较时使用微秒，避免同毫秒内顺序丢失。 */
export function utcMicros(value: string): bigint | undefined {
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(?:Z|\+00:00)$/.exec(value)
  if (!match) {
    return undefined
  }
  const milliseconds = Date.parse(`${match[1]}Z`)
  if (
    !Number.isFinite(milliseconds) ||
    new Date(milliseconds).toISOString().slice(0, 19) !== match[1]
  ) {
    return undefined
  }
  const [, , fraction = ''] = match
  return BigInt(milliseconds) * 1000n + BigInt(fraction.padEnd(6, '0'))
}

export function announcementTransitions(status: AnnouncementStatus): AnnouncementStatus[] {
  switch (status) {
    case 'draft':
      return ['published', 'archived']
    case 'published':
      return ['withdrawn']
    case 'withdrawn':
      return ['draft', 'archived']
    case 'archived':
      return []
  }
}

export function validAnnouncementTimes(start: string | null, end: string | null) {
  const from = start === null ? undefined : utcMicros(start)
  const until = end === null ? undefined : utcMicros(end)
  return (
    (start === null || from !== undefined) &&
    (end === null || until !== undefined) &&
    (from === undefined || until === undefined || until > from)
  )
}

export function announcementExpired(end: string | null, now = Date.now()) {
  const until = end === null ? undefined : utcMicros(end)
  return until !== undefined && until <= BigInt(now) * 1000n
}
