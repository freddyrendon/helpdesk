import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Role } from '@/lib/types'
import { analyticsReport, meFor } from '@/test/fixtures'
import { gate } from '@/test/gate'
import { renderApp } from '@/test/render'
import { server } from '@/test/server'

// The app shell's notification bell joins a socket; keep tests off the network.
vi.mock('@/lib/cable', () => ({
  resetCable: vi.fn(),
  cable: {
    subscribe: vi.fn(() => () => {}),
    join: vi.fn(() => ({ perform: vi.fn(), unsubscribe: vi.fn() })),
  },
}))
// The route is lazy; loading its chunk here keeps a slow first import out of `findBy`'s timeout.
import './DashboardPage'

const FULL = analyticsReport({
  summary: {
    created: 1284,
    solved: 40,
    backlog: 17,
    median_first_response_minutes: 95,
    median_resolution_minutes: 1590,
    sla_attainment_pct: 91.4,
    csat_avg: 4.52,
    csat_responses: 12,
  },
  series: {
    daily: [
      { date: '2026-12-20', created: 3, solved: 1 },
      { date: '2026-12-21', created: 5, solved: 4 },
    ],
  },
  backlog_by_status: [
    { status: 'new', count: 2 },
    { status: 'open', count: 9 },
    { status: 'pending', count: 6 },
    { status: 'on_hold', count: 0 },
  ],
  by_agent: [
    {
      agent: { id: 3, name: 'Dana Kim' },
      assigned: 7,
      solved: 5,
      median_first_response_minutes: 42,
      csat_avg: null,
    },
    {
      agent: { id: 2, name: 'Priya Shah' },
      assigned: 9,
      solved: 8,
      median_first_response_minutes: null,
      csat_avg: 4.8,
    },
  ],
  // Monday 09:00 and Friday 16:00; every other cell is left out by the server.
  heatmap: [
    { dow: 1, hour: 9, count: 4 },
    { dow: 5, hour: 16, count: 1 },
  ],
  by_category: [
    { category: 'Billing', count: 6 },
    { category: 'Uncategorized', count: 2 },
  ],
})

let requests: URLSearchParams[] = []

function setup(role: Role = 'admin', report = FULL, timeZone = 'America/Chicago') {
  const me = meFor(role)
  me.organization.time_zone = timeZone
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json(me)),
    http.get('*/api/v1/teams', () =>
      HttpResponse.json({ teams: [{ id: 5, name: 'Billing team', description: null, members: [] }] }),
    ),
    http.get('*/api/v1/analytics', ({ request }) => {
      requests.push(new URL(request.url).searchParams)
      return HttpResponse.json(report)
    }),
  )
  return renderApp('/app/analytics')
}

const params = () => Object.fromEntries(requests.at(-1)!)
const tile = (name: string) => screen.getByRole('group', { name })
const card = (name: string) => screen.getByRole('region', { name })
/** The figures arrive; until then every tile is a placeholder. */
const loaded = () => screen.findByText('1,284')

beforeEach(() => {
  requests = []
  // jsdom lays nothing out; give the chart container a size to draw into.
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(600)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(240)
  // 03:00 UTC on the 22nd is still the 21st in Chicago, the organization's zone.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-22T03:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

describe('dashboard', () => {
  it('formats the KPI tiles', async () => {
    setup()
    await loaded()

    expect(tile('Created')).toHaveTextContent('1,284')
    expect(tile('Solved')).toHaveTextContent('40')
    expect(tile('Backlog')).toHaveTextContent('17')
    expect(tile('Median first response')).toHaveTextContent('1h 35m')
    expect(tile('Median resolution')).toHaveTextContent('1d 2h')
    expect(tile('SLA attainment')).toHaveTextContent('91.4%')
    expect(tile('CSAT')).toHaveTextContent('4.5 / 5')
    expect(tile('CSAT')).toHaveTextContent('12 ratings')
  })

  it('shows a dash for figures with no data', async () => {
    setup('admin', analyticsReport())

    await screen.findByText('No ratings yet')
    for (const name of ['Median first response', 'Median resolution', 'SLA attainment', 'CSAT']) {
      expect(tile(name)).toHaveTextContent('—')
    }
  })

  it("asks for the last 30 days of the organization's calendar, then refetches on a new range", async () => {
    setup()
    await loaded()
    expect(params()).toEqual({ from: '2026-11-22', to: '2026-12-21' })
    expect(screen.getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(screen.getByRole('button', { name: '7 days' }))
    await waitFor(() => expect(params()).toEqual({ from: '2026-12-15', to: '2026-12-21' }))

    await userEvent.click(screen.getByRole('button', { name: '90 days' }))
    await waitFor(() => expect(params()).toEqual({ from: '2026-09-23', to: '2026-12-21' }))
  })

  it('applies a custom range and refuses a backwards one', async () => {
    setup()
    await loaded()
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    const from = screen.getByLabelText('From')
    const to = screen.getByLabelText('To')

    await userEvent.clear(from)
    await userEvent.type(from, '2026-12-10')
    await userEvent.clear(to)
    await userEvent.type(to, '2026-12-01')
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Start date must not be after end date')
    expect(requests).toHaveLength(1)

    await userEvent.clear(to)
    await userEvent.type(to, '2026-12-12')
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(params()).toEqual({ from: '2026-12-10', to: '2026-12-12' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each(['lead', 'admin'] as const)('lets a %s narrow to a team', async (role) => {
    setup(role)

    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument()
    await screen.findByRole('option', { name: 'Billing team' })
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Team' }), '5')

    await waitFor(() => expect(params().team_id).toBe('5'))
    expect(screen.getByRole('heading', { name: 'Agent leaderboard' })).toBeInTheDocument()
  })

  it('shows agents their own performance, with no team filter', async () => {
    setup('agent')
    await loaded()

    expect(screen.getByRole('heading', { level: 1, name: 'My performance' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Team' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'My numbers' })).toBeInTheDocument()
    expect(params()).not.toHaveProperty('team_id')
  })

  it('ranks agents by tickets solved', async () => {
    setup()
    await loaded()

    const rows = within(card('Agent leaderboard')).getAllByRole('row').slice(1)
    expect(rows.map((row) => row.textContent)).toEqual(['Priya Shah98—4.8', 'Dana Kim7542m—'])
  })

  it('offers each chart as a table', async () => {
    setup()
    await loaded()

    const expected: [string, string[]][] = [
      ['Created and solved', ['Dec 2031', 'Dec 2154']],
      ['Backlog by status', ['New2', 'Open9', 'Pending6', 'On hold0']],
      ['Busiest hours', ['Monday09:004', 'Friday16:001']],
      ['Tickets by category', ['Billing6', 'Uncategorized2']],
    ]
    for (const [name, rows] of expected) {
      const region = card(name)
      expect(within(region).queryByRole('table')).not.toBeInTheDocument()

      await userEvent.click(within(region).getByRole('button', { name: `Show table: ${name}` }))

      const table = within(region).getByRole('table')
      const body = within(table).getAllByRole('row').slice(1)
      expect(body.map((row) => row.textContent)).toEqual(rows)
    }
  })

  it('draws the hours the server left out as empty, and moves between hours by keyboard', async () => {
    setup()
    await loaded()
    const grid = within(card('Busiest hours')).getByRole('grid')

    expect(within(grid).getAllByRole('gridcell')).toHaveLength(7 * 24)
    expect(within(grid).getByRole('gridcell', { name: 'Monday 09:00, 4 tickets' })).toBeInTheDocument()
    expect(within(grid).getByRole('gridcell', { name: 'Monday 10:00, 0 tickets' })).toBeInTheDocument()

    const first = within(grid).getByRole('gridcell', { name: 'Monday 00:00, 0 tickets' })
    expect(first).toHaveAttribute('tabindex', '0')
    first.focus()
    await userEvent.keyboard('{ArrowRight}{ArrowDown}')

    expect(within(grid).getByRole('gridcell', { name: 'Tuesday 01:00, 0 tickets' })).toHaveFocus()
    expect(first).toHaveAttribute('tabindex', '-1')
  })

  it('says so when a chart has nothing to draw', async () => {
    setup('admin', analyticsReport())
    await screen.findByText('No ratings yet')

    expect(card('Created and solved')).toHaveTextContent('No tickets in this range')
    expect(card('Backlog by status')).toHaveTextContent('Nothing in the backlog')
    expect(card('Busiest hours')).toHaveTextContent('No tickets in this range')
    expect(card('Tickets by category')).toHaveTextContent('No tickets in this range')
    expect(card('Agent leaderboard')).toHaveTextContent('No agent activity in this range')
  })

  it('shows placeholders while loading', async () => {
    const held = gate()
    setup()
    server.use(
      http.get('*/api/v1/analytics', async () => {
        await held.opened
        return HttpResponse.json(FULL)
      }),
    )

    expect(
      await screen.findByRole('status', { name: 'Loading Created and solved' }),
    ).toBeInTheDocument()

    held.open()
    await loaded()
    expect(screen.queryByRole('status', { name: /^Loading/ })).not.toBeInTheDocument()
  })

  it("shows the API's reason for a failure and can retry", async () => {
    setup()
    server.use(
      http.get(
        '*/api/v1/analytics',
        () => HttpResponse.json({ errors: ['Date range must be at most 366 days'] }, { status: 422 }),
        { once: true },
      ),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('Date range must be at most 366 days')
    expect(card('Busiest hours')).toHaveTextContent('Couldn’t load this chart')

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

    await loaded()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('survives a zone name the browser does not know, warning once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const zone = 'Central Time (US & Canada)'
    setup('admin', FULL, zone)
    await loaded()
    await userEvent.click(screen.getByRole('button', { name: '7 days' }))
    await waitFor(() => expect(requests).toHaveLength(2))

    expect(params()).toHaveProperty('from')
    expect(card('Busiest hours')).toHaveTextContent(`${zone} time`)
    // The charting library warns through the console too.
    const zoneWarnings = warn.mock.calls.filter(([message]) => String(message).includes(zone))
    expect(zoneWarnings).toHaveLength(1)
  })

  it('names the year when the days span two, keeping same-named days apart', async () => {
    const error = vi.spyOn(console, 'error')
    setup(
      'admin',
      analyticsReport({
        ...FULL,
        series: {
          daily: [
            { date: '2025-12-21', created: 3, solved: 1 },
            { date: '2026-12-21', created: 3, solved: 1 },
          ],
        },
      }),
    )
    await loaded()

    const region = card('Created and solved')
    await userEvent.click(within(region).getByRole('button', { name: /Show table/ }))
    const rows = within(within(region).getByRole('table')).getAllByRole('row').slice(1)

    expect(rows.map((row) => row.textContent)).toEqual(['Dec 21, 202531', 'Dec 21, 202631'])
    expect(error).not.toHaveBeenCalled()
  })

  it('keeps the figures when a background refresh fails, and can retry it', async () => {
    const { client } = setup()
    await loaded()
    server.use(http.get('*/api/v1/analytics', () => HttpResponse.json({}, { status: 500 }), { once: true }))

    await act(() => client.refetchQueries({ queryKey: ['analytics'] }))

    expect(await screen.findByText('Couldn’t refresh —')).toBeInTheDocument()
    expect(tile('Created')).toHaveTextContent('1,284')

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))

    await waitFor(() => expect(screen.queryByText('Couldn’t refresh —')).not.toBeInTheDocument())
  })

  it('shows the team filter loading, then failed, and can retry it', async () => {
    const held = gate()
    setup()
    server.use(
      http.get(
        '*/api/v1/teams',
        async () => {
          await held.opened
          return HttpResponse.json({}, { status: 500 })
        },
        { once: true },
      ),
    )
    const select = await screen.findByRole('combobox', { name: 'Team' })
    expect(select).toBeDisabled()
    expect(select).toHaveDisplayValue('Loading teams…')

    held.open()
    await waitFor(() => expect(select).toHaveDisplayValue('Teams unavailable'))
    expect(select).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))

    await screen.findByRole('option', { name: 'Billing team' })
    expect(select).toBeEnabled()
  })

  it('steps through the days of the volume chart by keyboard', async () => {
    setup()
    await loaded()
    const region = card('Created and solved')
    const chart = within(region).getByRole('application')
    const readout = () => region.querySelector('.recharts-tooltip-wrapper')

    act(() => chart.focus())
    await waitFor(() => expect(readout()).toHaveTextContent('Dec 203Created1Solved'))

    await userEvent.keyboard('{ArrowRight}')
    await waitFor(() => expect(readout()).toHaveTextContent('Dec 215Created4Solved'))

    await userEvent.keyboard('{ArrowLeft}')
    await waitFor(() => expect(readout()).toHaveTextContent('Dec 203Created1Solved'))
  })

})
