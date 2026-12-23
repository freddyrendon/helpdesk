import type { CSSProperties } from 'react'

/** Relative luminance of `#rrggbb` (WCAG). */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * CSS variables the `.portal-brand` rule reads. A pale brand color is darkened
 * so links and buttons stay readable on white.
 */
export function brandStyle(color: string | null | undefined): CSSProperties | undefined {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return undefined

  const light = luminance(color)
  return {
    '--brand': color,
    '--brand-ink': light > 0.3 ? `color-mix(in oklab, ${color} 55%, black)` : color,
  } as CSSProperties
}
