import { m } from '@/paraglide/messages.js'
import { describe, expect, it } from 'vitest'

import { displaySiteName } from './preset-labels'

describe('站点名称', () => {
  it('显示新品牌并兼容旧版默认名称', () => {
    expect(displaySiteName('Keylo Console 管理平台')).toBe(m.preset_site_title())
    expect(displaySiteName('Keylo Console Admin Platform')).toBe(m.preset_site_title())
    expect(displaySiteName('Keylo Console')).toBe(m.preset_site_title())
    expect(displaySiteName('LikanugConsole 管理平台')).toBe(m.preset_site_title())
    expect(displaySiteName('LikanugConsole Admin Platform')).toBe(m.preset_site_title())
  })

  it('保留管理员自定义名称', () => {
    expect(displaySiteName('研发管理平台')).toBe('研发管理平台')
  })
})
