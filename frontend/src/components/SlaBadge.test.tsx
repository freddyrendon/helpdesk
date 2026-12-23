import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ticketFor } from '@/test/fixtures'
import { SlaBadge } from './SlaBadge'

afterEach(() => vi.useRealTimers())

describe('SlaBadge', () => {
  it('counts down on one shared 30s timer', () => {
    vi.useFakeTimers({ now: new Date('2026-12-22T12:00:00Z') })
    const interval = vi.spyOn(window, 'setInterval')
    const sla = {
      first_response_due_at: null,
      resolution_due_at: '2026-12-22T12:01:10Z',
      state: 'due_soon' as const,
    }

    render(
      <>
        <SlaBadge ticket={ticketFor(1, { sla })} />
        <SlaBadge ticket={ticketFor(2, { sla })} />
      </>,
    )
    expect(screen.getAllByText('1m left')).toHaveLength(2)
    expect(interval).toHaveBeenCalledTimes(1)

    act(() => vi.advanceTimersByTime(90_000))
    expect(screen.getAllByText('Overdue <1m')).toHaveLength(2)
  })

  it('counts down to the first response while the ticket is new', () => {
    vi.useFakeTimers({ now: new Date('2026-12-22T12:00:00Z') })
    const sla = {
      first_response_due_at: '2026-12-22T14:05:00Z',
      resolution_due_at: '2026-12-25T12:00:00Z',
      state: 'ok' as const,
    }

    render(<SlaBadge ticket={ticketFor(1, { status: 'new', sla })} />)

    expect(screen.getByText('2h 5m left')).toBeInTheDocument()
  })

  it('turns due soon as the clock reaches it, whatever the server last said', () => {
    vi.useFakeTimers({ now: new Date('2026-12-22T12:00:00Z') })
    const sla = {
      first_response_due_at: null,
      resolution_due_at: '2026-12-22T13:00:30Z',
      state: 'ok' as const,
    }
    render(<SlaBadge ticket={ticketFor(1, { sla, created_at: '2026-12-22T11:00:00Z' })} />)
    const badge = () => screen.getByText(/left$/)
    expect(badge().className).not.toContain('amber')

    act(() => vi.advanceTimersByTime(60_000))

    expect(badge().className).toContain('amber')
  })
})
