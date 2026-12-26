import { describe, expect, it } from 'vitest'

import { announcementTransitions, utcMicros, validAnnouncementTimes } from './announcement-logic'

describe('公告时间与状态', () => {
  it('保留并比较微秒', () => {
    const first = '2026-12-26T12:00:00.123456Z'
    const second = '2026-12-26T12:00:00.123457+00:00'
    expect(utcMicros(second)! - utcMicros(first)!).toBe(1n)
    expect(validAnnouncementTimes(first, second)).toBe(true)
    expect(validAnnouncementTimes(second, first)).toBe(false)
    expect(validAnnouncementTimes('2026-02-30T12:00:00Z', null)).toBe(false)
    expect(validAnnouncementTimes('2026-12-26T12:00:00.1234567Z', null)).toBe(false)
  })

  it('只允许接口定义的状态变化', () => {
    expect(announcementTransitions('draft')).toEqual(['published', 'archived'])
    expect(announcementTransitions('published')).toEqual(['withdrawn'])
    expect(announcementTransitions('withdrawn')).toEqual(['draft', 'archived'])
    expect(announcementTransitions('archived')).toEqual([])
  })
})
