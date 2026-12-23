const KEY = 'reloaded-for-chunk'
/** A chunk that still fails this soon after a reload is not fixed by another. */
const WINDOW_MS = 60_000

/**
 * A deploy replaces the hashed chunk files, so a tab opened before it fails to
 * load its next screen. Vite reports that as `vite:preloadError`; reload once to
 * pick up the new build. Without storage there is no guard, so no reload.
 */
export function reloadOnStaleChunk(reload: () => void = () => window.location.reload()) {
  const onError = () => {
    try {
      if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < WINDOW_MS) return
      sessionStorage.setItem(KEY, String(Date.now()))
    } catch {
      return
    }
    reload()
  }
  window.addEventListener('vite:preloadError', onError)
  return () => window.removeEventListener('vite:preloadError', onError)
}
