import { describe, expect, it } from 'vitest'
import { brandStyle, contrast } from './brand'

const DARK_CARD = '#101522'

describe('brandStyle', () => {
  it.each(['#000000', '#05060a', '#ffffff', '#ffee00', '#0f766e', '#2563eb', '#808080', '#e11d48'])(
    'keeps %s readable (AA) in light and dark',
    (color) => {
      const style = brandStyle(color) as Record<string, string>

      expect(contrast(style['--brand-ink'], '#ffffff')).toBeGreaterThanOrEqual(4.5)
      expect(contrast(style['--brand-ink-fg'], style['--brand-ink'])).toBeGreaterThanOrEqual(4.5)
      expect(contrast(style['--brand-dark'], DARK_CARD)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(style['--brand-dark-fg'], style['--brand-dark'])).toBeGreaterThanOrEqual(4.5)
    },
  )

  it('leaves a color that already reads well alone', () => {
    expect(brandStyle('#0f766e')).toMatchObject({
      '--brand-ink': '#0f766e',
      '--brand-ink-fg': '#ffffff',
    })
  })

  it('ignores anything that is not a hex color', () => {
    expect(brandStyle('red')).toBeUndefined()
    expect(brandStyle(null)).toBeUndefined()
  })
})
