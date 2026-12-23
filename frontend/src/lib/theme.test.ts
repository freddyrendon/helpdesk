import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useTheme } from './theme'

function stubSystemTheme(dark: boolean) {
  let matches = dark
  const listeners = new Set<() => void>()
  vi.spyOn(window, 'matchMedia').mockImplementation(
    () =>
      ({
        get matches() {
          return matches
        },
        addEventListener: (_: string, l: () => void) => listeners.add(l),
        removeEventListener: (_: string, l: () => void) => listeners.delete(l),
      }) as unknown as MediaQueryList,
  )
  return (next: boolean) => {
    matches = next
    listeners.forEach((l) => l())
  }
}

const isDark = () => document.documentElement.classList.contains('dark')

describe('useTheme', () => {
  afterEach(() => document.documentElement.classList.remove('dark'))

  it('defaults to system', () => {
    stubSystemTheme(true)
    const { result } = renderHook(() => useTheme())

    expect(result.current.theme).toBe('system')
    expect(isDark()).toBe(true)
  })

  it('persists the choice to localStorage and applies it', () => {
    stubSystemTheme(false)
    const { result } = renderHook(() => useTheme())

    act(() => result.current.setTheme('dark'))

    expect(result.current.theme).toBe('dark')
    expect(window.localStorage.getItem('theme')).toBe('dark')
    expect(isDark()).toBe(true)

    act(() => result.current.setTheme('light'))
    expect(isDark()).toBe(false)
  })

  it('keeps every consumer in step', () => {
    stubSystemTheme(false)
    const first = renderHook(() => useTheme())
    const second = renderHook(() => useTheme())

    act(() => first.result.current.setTheme('dark'))

    expect(second.result.current.theme).toBe('dark')
  })

  it('follows the OS while set to system', () => {
    const setSystemDark = stubSystemTheme(false)
    renderHook(() => useTheme())
    expect(isDark()).toBe(false)

    act(() => setSystemDark(true))
    expect(isDark()).toBe(true)
  })

  it('still switches when storage is blocked', () => {
    stubSystemTheme(false)
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
    const { result } = renderHook(() => useTheme())
    expect(result.current.theme).toBe('system')

    act(() => result.current.setTheme('dark'))

    expect(result.current.theme).toBe('dark')
    expect(isDark()).toBe(true)
  })
})
