import { afterEach, describe, expect, it, vi } from 'vitest'
import { reloadOnStaleChunk } from './preload'

const fail = () => window.dispatchEvent(new Event('vite:preloadError'))

describe('reloadOnStaleChunk', () => {
  let stop = () => {}
  afterEach(() => {
    stop()
    sessionStorage.clear()
    vi.useRealTimers()
  })

  it('reloads once, not in a loop, and again for a later deploy', () => {
    vi.useFakeTimers()
    const reload = vi.fn()
    stop = reloadOnStaleChunk(reload)

    fail()
    fail()
    expect(reload).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(61_000)
    fail()
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('does not reload when storage cannot hold the guard', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const reload = vi.fn()
    stop = reloadOnStaleChunk(reload)

    fail()

    expect(reload).not.toHaveBeenCalled()
  })
})
