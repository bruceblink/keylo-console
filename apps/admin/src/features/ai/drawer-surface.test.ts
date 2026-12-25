import { describe, expect, it } from 'vitest'

import { fixedPanelInlineExtent } from './drawer-surface'

describe('floating panel fixed containing block', () => {
  it('uses the measured right inset rather than browser root width with a reserved gutter', () => {
    const edge = 1414
    const rootWidth = 1440
    const actualWidth = fixedPanelInlineExtent(edge, '16px', rootWidth)
    expect(actualWidth).toBe(1430)
    // An unchanged right edge must remain at 1414, not shift by the 10px root gutter.
    expect(actualWidth - edge).toBe(16)
    expect(actualWidth - (actualWidth - edge + 120)).toBe(edge - 120)
  })

  it('handles overlay scrollbars and unresolved CSS positioning safely', () => {
    expect(fixedPanelInlineExtent(1424, '16px', 1440)).toBe(1440)
    expect(fixedPanelInlineExtent(1414, 'auto', 1440)).toBe(1440)
  })
})
