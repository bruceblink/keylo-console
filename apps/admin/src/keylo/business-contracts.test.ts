import { describe, expect, it, vi } from 'vitest'

import { announcementWriteSchema, dictionarySchema, workbenchSchema } from './business-contracts'
import { KeyloClient } from './client'

const announcement = {
  title: '公告',
  body: '正文',
  audience: 'all',
  starts_at: '2026-01-01T00:00:00.000001Z',
  ends_at: '2026-01-01T00:00:00.000002+00:00',
}
const workbench = {
  scope: 'organization',
  organization_id: 'org',
  welcome_message: '',
  announcement_limit: 1,
  show_activity: false,
  counts: {},
  announcements: [],
  recent_activity: [],
}

describe('业务规格边界', () => {
  it('按 Unicode 字符计数并保留微秒顺序', () => {
    expect(
      announcementWriteSchema.safeParse({ ...announcement, title: '𠮷'.repeat(120) }).success,
    ).toBe(true)
    expect(
      announcementWriteSchema.safeParse({ ...announcement, title: '𠮷'.repeat(121) }).success,
    ).toBe(false)
    expect(announcementWriteSchema.safeParse(announcement).success).toBe(true)
    expect(
      announcementWriteSchema.safeParse({
        ...announcement,
        ends_at: '2026-01-01T00:00:00.000001Z',
      }).success,
    ).toBe(false)
    expect(
      announcementWriteSchema.safeParse({
        ...announcement,
        starts_at: '2026-01-01T00:00:00.0000001Z',
      }).success,
    ).toBe(false)
    expect(
      announcementWriteSchema.safeParse({ ...announcement, title: '\u00a0标题' }).success,
    ).toBe(false)
    expect(
      announcementWriteSchema.safeParse({ ...announcement, title: '\ufeff标题' }).success,
    ).toBe(true)
  })

  it('拒绝重复字典项和超出设置的工作台内容', () => {
    const item = { value: 'one', label: 'One', enabled: true, is_public: true }
    expect(
      dictionarySchema.safeParse({
        code: 'test',
        name: 'Test',
        enabled: true,
        is_public: true,
        items: [item, item],
      }).success,
    ).toBe(false)
    const published = {
      id: 'a',
      scope: 'platform',
      title: '标题',
      body: '正文',
      published_at: '2026-01-01T00:00:00Z',
      starts_at: null,
      ends_at: null,
    }
    expect(workbenchSchema.safeParse({ ...workbench, announcements: [published] }).success).toBe(
      true,
    )
    expect(
      workbenchSchema.safeParse({ ...workbench, announcements: [published, published] }).success,
    ).toBe(false)
    expect(workbenchSchema.safeParse({ ...workbench, recent_activity: [{}] }).success).toBe(false)
  })

  it('拒绝其他组织的工作台及错误参数类型', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(workbench))
    const client = new KeyloClient(fetcher)
    await expect(client.getOrganizationWorkbench('other')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(
      client.replacePlatformParameter(
        'workbench.announcement_limit',
        { value: true, overridable: true },
        `"${'a'.repeat(64)}"`,
        'operation-12345678',
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
