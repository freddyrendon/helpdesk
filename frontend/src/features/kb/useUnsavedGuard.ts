import { useEffect, useRef } from 'react'
import { useBlocker } from 'react-router'

/**
 * Holds navigation while `dirty`, and warns before the tab is closed or reloaded.
 * Call `release` just before leaving on purpose.
 */
export function useUnsavedGuard(dirty: boolean) {
  const released = useRef(false)

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      !released.current &&
      currentLocation.pathname !== nextLocation.pathname &&
      // Signing out or an expired session: there is nothing left to save to.
      nextLocation.pathname !== '/demo',
  )

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  return {
    blocker,
    release: () => {
      released.current = true
    },
  }
}
