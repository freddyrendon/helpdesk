import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark' | 'system'

const STORAGE_KEY = 'theme'
const DARK_QUERY = '(prefers-color-scheme: dark)'
const listeners = new Set<() => void>()

/** The choice when storage refuses to hold it (blocked or full). */
let unsaved: Theme | null = null

function readStored(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function readTheme(): Theme {
  const stored = unsaved ?? readStored()
  return stored === 'light' || stored === 'dark' ? stored : 'system'
}

function applyTheme() {
  const theme = readTheme()
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia(DARK_QUERY).matches)
  document.documentElement.classList.toggle('dark', dark)
}

function setTheme(theme: Theme) {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme)
    unsaved = null
  } catch {
    unsaved = theme
  }
  applyTheme()
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  const media = window.matchMedia(DARK_QUERY)
  // Another tab changing the preference arrives as a `storage` event.
  const onExternalChange = () => {
    applyTheme()
    listener()
  }

  applyTheme()
  listeners.add(listener)
  media.addEventListener('change', onExternalChange)
  window.addEventListener('storage', onExternalChange)

  return () => {
    listeners.delete(listener)
    media.removeEventListener('change', onExternalChange)
    window.removeEventListener('storage', onExternalChange)
  }
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, readTheme)
  return { theme, setTheme }
}
