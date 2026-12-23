import { useSyncExternalStore } from 'react'

export const TICK_MS = 30_000

let now = Date.now()
let timer: number | undefined
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (timer === undefined) {
    now = Date.now()
    timer = window.setInterval(() => {
      now = Date.now()
      listeners.forEach((each) => each())
    }, TICK_MS)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size) return
    window.clearInterval(timer)
    timer = undefined
  }
}

// While the timer is stopped there is no tick to wait for: read the clock.
const snapshot = () => (timer === undefined ? Math.floor(Date.now() / TICK_MS) * TICK_MS : now)

/** The current time, refreshed every 30s by one timer shared by every subscriber. */
export const useNow = () => useSyncExternalStore(subscribe, snapshot)
