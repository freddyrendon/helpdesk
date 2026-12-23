import { useEffect, useRef } from 'react'

export interface ShortcutOptions {
  /** Default true. */
  enabled?: boolean
  /** Also fire while typing in a field or rich-text editor. */
  allowInInputs?: boolean
}

export const isMac = () => /Mac|iPhone|iPad/.test(navigator.userAgent)

const FIELDS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

// Only toolbar menus: elsewhere (filters) focus returns to the button, and shortcuts must go on working.
const TOOLBAR_MENUS = '[role="toolbar"] [aria-haspopup="menu"]'

function matches(event: KeyboardEvent, keys: string) {
  if (keys.toLowerCase().startsWith('mod+')) {
    const mod = isMac() ? event.metaKey : event.ctrlKey
    return mod && !event.altKey && event.key.toLowerCase() === keys.slice(4).toLowerCase()
  }
  return !event.metaKey && !event.ctrlKey && !event.altKey && event.key === keys
}

/** Global keyboard shortcut: a single key (`c`, `/`, `?`) or `mod+<key>` (⌘ on mac, Ctrl elsewhere). */
export function useShortcut(
  keys: string,
  handler: (e: KeyboardEvent) => void,
  { enabled = true, allowInInputs = false }: ShortcutOptions = {},
) {
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  })

  useEffect(() => {
    if (!enabled) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !matches(event, keys)) return
      const target = event.target
      if (!allowInInputs && target instanceof Element && target.closest(FIELDS)) return
      // A letter typed on a closed action menu is meant for the menu, not the page.
      if (!keys.startsWith('mod+') && target instanceof Element && target.closest(TOOLBAR_MENUS)) {
        return
      }
      if (keys.startsWith('mod+')) event.preventDefault()
      latest.current(event)
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [keys, enabled, allowInInputs])
}
