import type { CSSProperties } from 'react'

const WHITE = '#ffffff'
const BLACK = '#000000'
/** The darkest surface text sits on in dark mode (`--card`). */
const DARK_SURFACE = '#101522'
/** A little over AA's 4.5, to hold up on the tinted panels. */
const TEXT_CONTRAST = 5

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))

/** Relative luminance of `#rrggbb` (WCAG). */
function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((value) => {
    const c = value / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

/** Black or white, whichever reads better on `color`. One of them always passes AA. */
const textOn = (color: string) =>
  contrast(color, WHITE) >= contrast(color, BLACK) ? WHITE : BLACK

/** `color`, mixed toward `target` only as far as it takes to be readable on `surface`. */
function readableOn(color: string, surface: string, target: string) {
  const to = channels(target)
  let mixed = color
  for (let step = 1; contrast(mixed, surface) < TEXT_CONTRAST && step <= 20; step++) {
    mixed = `#${channels(color)
      .map((value, i) =>
        Math.round(value + ((to[i] - value) * step) / 20)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')}`
  }
  return mixed
}

/**
 * CSS variables the `.portal-brand` rules read: the brand color adjusted until it
 * reads as text in each theme, and the text color to put on it.
 */
export function brandStyle(color: string | null | undefined): CSSProperties | undefined {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return undefined

  const ink = readableOn(color, WHITE, BLACK)
  const dark = readableOn(color, DARK_SURFACE, WHITE)
  return {
    '--brand': color,
    '--brand-ink': ink,
    '--brand-ink-fg': textOn(ink),
    '--brand-dark': dark,
    '--brand-dark-fg': textOn(dark),
  } as CSSProperties
}
