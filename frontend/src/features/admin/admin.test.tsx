import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Role } from '@/lib/types'
import {
  adminHandlers,
  automationRules,
  organizationSettings,
  slaPolicies,
} from '@/test/admin'
import { meFor } from '@/test/fixtures'
import { renderApp } from '@/test/render'
import { server } from '@/test/server'

vi.mock('@/lib/cable', () => ({ resetCable: vi.fn(), cable: { subscribe: vi.fn(() => () => {}) } }))

beforeEach(() => server.use(...adminHandlers))

const signedInAs = (role: Role) =>
  server.use(http.get('*/api/v1/me', () => HttpResponse.json(meFor(role))))

function open(section: string, role: Role = 'admin') {
  signedInAs(role)
  return renderApp(`/app/admin/${section}`)
}

/** Records the bodies sent to `method path` and answers with `reply`. */
function capture(
  method: 'post' | 'patch' | 'delete',
  path: string,
  reply: (body: Record<string, unknown>) => object | null = () => ({}),
  status = 200,
) {
  const bodies: Record<string, unknown>[] = []
  server.use(
    http[method](`*/api/v1/${path}`, async ({ request }) => {
      const body = method === 'delete' ? {} : ((await request.json()) as Record<string, unknown>)
      bodies.push(body)
      const answer = reply(body)
      return answer === null
        ? new HttpResponse(null, { status: 204 })
        : HttpResponse.json(answer, { status })
    }),
  )
  return bodies
}

const heading = (name: string) => screen.findByRole('heading', { level: 1, name })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const BANNER = 'View only — admins can change settings'

describe('access', () => {
  it.each(['organization', 'users', 'automations', 'outbox'])(
    'sends an agent on /app/admin/%s to the queue',
    async (section) => {
      const { router } = open(section, 'agent')

      await waitFor(() => expect(router.state.location.pathname).toBe('/app/tickets'))
    },
  )

  it('hides the Admin navigation and command from agents', async () => {
    signedInAs('agent')
    renderApp('/app/tickets')
    const nav = await screen.findByRole('navigation', { name: 'Main' })

    expect(within(nav).queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument()
    await userEvent.keyboard('{Control>}k{/Control}')
    await screen.findByRole('dialog')
    expect(screen.queryByRole('option', { name: /Go to admin/ })).not.toBeInTheDocument()
  })

  it.each([
    ['organization', 'Organization', () => screen.findByRole('textbox', { name: 'Name' })],
    ['users', 'Users', () => screen.findByRole('combobox', { name: 'Role for Dana Kim' })],
    ['teams', 'Teams', () => screen.findByRole('button', { name: 'Edit Support' })],
    ['sla', 'SLA policies', () => screen.findByRole('textbox', { name: 'Urgent first response' })],
    ['business-hours', 'Business hours', () => screen.findByLabelText('Monday opens')],
    ['categories', 'Categories & tags', () => screen.findByRole('button', { name: 'Delete General' })],
    ['automations', 'Automations', () => screen.findByRole('button', { name: 'New rule' })],
  ])('shows a lead the %s screen read-only', async (section, title, control) => {
    open(section, 'lead')
    await heading(title)

    expect(await control()).toBeDisabled()
    expect(screen.getByRole('note', { name: 'Read only' })).toHaveTextContent(BANNER)
  })

  it('gives an admin live controls and no banner', async () => {
    open('sla')

    expect(await screen.findByRole('textbox', { name: 'Urgent first response' })).toBeEnabled()
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument()
  })

  it('lets a lead write canned responses, as the role matrix says', async () => {
    open('canned', 'lead')

    expect(await screen.findByRole('button', { name: 'New response' })).toBeEnabled()
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument()
  })
})

describe('organization', () => {
  it('saves name, brand color and time zone', async () => {
    const bodies = capture('patch', 'organization', (body) => ({
      organization: { ...organizationSettings, ...body },
    }))
    open('organization')

    const name = await screen.findByRole('textbox', { name: 'Name' })
    await userEvent.clear(name)
    await userEvent.type(name, 'Acme Labs')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Time zone' }), 'Europe/Paris')
    await userEvent.click(button('Save changes'))

    await waitFor(() =>
      expect(bodies).toEqual([
        { name: 'Acme Labs', brand_color: '#0f766e', time_zone: 'Europe/Paris' },
      ]),
    )
  })
})

describe('users', () => {
  it('invites a user and shows the address the API actually gave them', async () => {
    const bodies = capture(
      'post',
      'users',
      (body) => ({
        user: { id: 20, ...body, email: 'jo+sbab12cd@example.com', active: true, avatar_color: null },
      }),
      201,
    )
    open('users')

    await userEvent.click(await screen.findByRole('button', { name: 'Invite user' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Jo Park')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Email' }), 'jo@example.com')
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Role' }), 'lead')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send invite' }))

    expect(await screen.findByText('jo+sbab12cd@example.com')).toBeInTheDocument()
    expect(bodies).toHaveLength(1)
    expect(bodies[0]).toMatchObject({ name: 'Jo Park', email: 'jo@example.com', role: 'lead' })
    const password = bodies[0].password as string
    expect(password.length).toBeGreaterThanOrEqual(12)
    expect(within(screen.getByRole('dialog')).getByText(password)).toBeInTheDocument()
  })

  it("shows the API's 422 messages inside the invite dialog", async () => {
    capture('post', 'users', () => ({ errors: ['Email has already been taken'] }), 422)
    open('users')

    await userEvent.click(await screen.findByRole('button', { name: 'Invite user' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Jo')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Email' }), 'dana@acme.test')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send invite' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Email has already been taken')
  })

  it('changes a role and confirms before deactivating', async () => {
    const roles = capture('patch', 'users/3', () => ({ user: {} }))
    const deactivations = capture('patch', 'users/3/deactivate', () => ({ user: {} }))
    open('users')

    await userEvent.selectOptions(
      await screen.findByRole('combobox', { name: 'Role for Dana Kim' }),
      'lead',
    )
    await waitFor(() => expect(roles).toEqual([{ role: 'lead' }]))

    await userEvent.click(button('Deactivate Dana Kim'))
    expect(deactivations).toHaveLength(0)
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Deactivate' }))
    await waitFor(() => expect(deactivations).toHaveLength(1))
  })

  it('does not let admins lock themselves out', async () => {
    open('users')

    expect(await screen.findByRole('combobox', { name: 'Role for Alex Morgan' })).toBeDisabled()
    expect(button('Deactivate Alex Morgan')).toBeDisabled()
  })
})

describe('teams', () => {
  it('saves the chosen members, offering only active staff', async () => {
    const bodies = capture('patch', 'teams/1', () => ({ team: {} }))
    open('teams')

    await userEvent.click(await screen.findByRole('button', { name: 'Edit Support' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByRole('checkbox', { name: 'Maria Lopez' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('checkbox', { name: 'Sam Gone' })).not.toBeInTheDocument()
    await userEvent.click(await within(dialog).findByRole('checkbox', { name: 'Priya Shah' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(bodies).toEqual([{ name: 'Support', description: 'Front line', member_ids: [3, 2] }]),
    )
  })

  it('confirms before deleting', async () => {
    const deletes = capture('delete', 'teams/1', () => null)
    open('teams')

    await userEvent.click(await screen.findByRole('button', { name: 'Delete Support' }))
    expect(deletes).toHaveLength(0)
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(deletes).toHaveLength(1))
  })
})

describe('SLA policies', () => {
  it('shows targets as hours and minutes and sends 240 for "4h"', async () => {
    const bodies = capture('patch', 'sla_policies/1', (body) => ({
      sla_policy: { ...slaPolicies[0], ...body },
    }))
    open('sla')

    const first = await screen.findByRole('textbox', { name: 'Urgent first response' })
    expect(first).toHaveValue('1h')
    expect(screen.getByRole('textbox', { name: 'Low resolution' })).toHaveValue('96h')
    await userEvent.clear(first)
    await userEvent.type(first, '4h')
    await userEvent.click(button('Save Urgent'))

    await waitFor(() =>
      expect(bodies).toEqual([{ first_response_minutes: 240, resolution_minutes: 240 }]),
    )
  })

  it('refuses a duration it cannot read', async () => {
    const bodies = capture('patch', 'sla_policies/1')
    open('sla')

    const first = await screen.findByRole('textbox', { name: 'Urgent first response' })
    await userEvent.clear(first)
    await userEvent.type(first, 'soon')
    await userEvent.click(button('Save Urgent'))

    expect(first).toHaveAccessibleDescription(/like 4h or 1h 30m/)
    expect(bodies).toHaveLength(0)
  })
})

describe('business hours', () => {
  it('notes that due dates stay put and sends every weekday', async () => {
    const bodies = capture('patch', 'organization', () => ({ organization: organizationSettings }))
    open('business-hours')

    expect(
      await screen.findByText(/does not recompute the due dates of existing tickets/),
    ).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Friday closed' }))
    fireEvent.change(screen.getByLabelText('Monday opens'), { target: { value: '08:30' } })
    await userEvent.click(button('Save hours'))

    await waitFor(() =>
      expect(bodies).toEqual([
        {
          business_hours: {
            ...organizationSettings.business_hours,
            mon: ['08:30', '17:00'],
            fri: null,
          },
        },
      ]),
    )
  })

  it('wants each open day to close after it opens', async () => {
    const bodies = capture('patch', 'organization')
    open('business-hours')

    fireEvent.change(await screen.findByLabelText('Monday closes'), { target: { value: '08:00' } })
    await userEvent.click(button('Save hours'))

    expect(screen.getByRole('alert')).toHaveTextContent('Monday must close after it opens.')
    expect(bodies).toHaveLength(0)
  })
})

describe('categories and tags', () => {
  it('creates a category at the end and confirms before deleting a tag', async () => {
    const created = capture('post', 'categories', () => ({ category: {} }), 201)
    const deletes = capture('delete', 'tags/1', () => null)
    open('categories')

    await userEvent.type(await screen.findByRole('textbox', { name: 'New category' }), 'Hardware')
    await userEvent.click(button('Add category'))
    await waitFor(() =>
      expect(created).toEqual([{ name: 'Hardware', color: '#2563eb', position: 2 }]),
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Delete refund-request' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(deletes).toHaveLength(1))
  })
})

describe('automations', () => {
  const choose = (name: string, value: string) =>
    userEvent.selectOptions(screen.getByRole('combobox', { name }), value)

  it('serializes rows to the API shape', async () => {
    const bodies = capture('post', 'automation_rules', () => ({ automation_rule: {} }), 201)
    open('automations')

    await userEvent.click(await screen.findByRole('button', { name: 'New rule' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Rule name' }), 'VIP billing')
    await choose('When', 'ticket_updated')

    await userEvent.click(button('Add condition'))
    await choose('Condition 1 field', 'category_id')
    await choose('Condition 1 value', '2')
    await userEvent.click(button('Add condition'))
    await choose('Condition 2 field', 'priority')
    await choose('Condition 2 operator', 'in')
    await userEvent.click(screen.getByRole('checkbox', { name: 'High' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Urgent' }))
    await userEvent.click(button('Add condition'))
    await choose('Condition 3 field', 'requester_email')
    await choose('Condition 3 operator', 'contains')
    await userEvent.type(screen.getByRole('textbox', { name: 'Condition 3 value' }), '@vip.test')

    await choose('Action 1 type', 'set_assignee')
    await choose('Action 1 value', '3')
    await userEvent.click(button('Add action'))
    await choose('Action 2 type', 'add_tag')
    await userEvent.type(screen.getByRole('combobox', { name: 'Action 2 value' }), 'vip')
    await userEvent.click(button('Save rule'))

    await waitFor(() =>
      expect(bodies).toEqual([
        {
          name: 'VIP billing',
          active: true,
          trigger: 'ticket_updated',
          conditions: [
            { field: 'category_id', operator: 'eq', value: 2 },
            { field: 'priority', operator: 'in', value: ['high', 'urgent'] },
            { field: 'requester_email', operator: 'contains', value: '@vip.test' },
          ],
          actions: [
            { type: 'set_assignee', value: 3 },
            { type: 'add_tag', value: 'vip' },
          ],
        },
      ]),
    )
  })

  it('validates before saving, then shows 422 messages inline', async () => {
    const bodies = capture(
      'patch',
      'automation_rules/1',
      () => ({ errors: ['Actions item 1 is not valid'] }),
      422,
    )
    open('automations')

    await userEvent.click(await screen.findByRole('button', { name: 'Edit Route billing' }))
    const name = screen.getByRole('textbox', { name: 'Rule name' })
    await userEvent.clear(name)
    await userEvent.click(button('Save rule'))
    expect(screen.getByRole('alert')).toHaveTextContent('Give the rule a name.')
    expect(bodies).toHaveLength(0)

    await userEvent.type(name, 'Route billing')
    await userEvent.click(button('Save rule'))
    expect(await screen.findByText('Actions item 1 is not valid')).toBeInTheDocument()
    expect(bodies[0]).toMatchObject({
      conditions: automationRules[0].conditions,
      actions: automationRules[0].actions,
    })
  })

  it('reorders with the keyboard-reachable buttons and by dragging', async () => {
    const bodies = capture('patch', 'automation_rules/reorder', () => ({
      automation_rules: automationRules,
    }))
    open('automations')

    await userEvent.click(await screen.findByRole('button', { name: 'Move Escalate outages up' }))
    await waitFor(() => expect(bodies).toEqual([{ ids: [2, 1] }]))

    const [first, second] = screen.getAllByRole('listitem').filter((item) => item.draggable)
    await waitFor(() => expect(button('Move Escalate outages up')).toBeInTheDocument())
    fireEvent.dragStart(first)
    fireEvent.drop(second)
    await waitFor(() => expect(bodies).toHaveLength(2))
  })
})

describe('audit log', () => {
  it('lists events and filters through the API', async () => {
    const queries: string[] = []
    server.use(
      http.get('*/api/v1/audit_events', ({ request }) => {
        queries.push(new URL(request.url).search)
        return HttpResponse.json({ events: [], meta: { page: 1, pages: 0, count: 0 } })
      }),
    )
    open('audit')

    await userEvent.selectOptions(
      await screen.findByRole('combobox', { name: 'Action' }),
      'status_changed',
    )
    await screen.findByRole('option', { name: 'Dana Kim' })
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Person' }), '3')
    await userEvent.type(screen.getByRole('textbox', { name: 'Ticket number' }), '1001')

    await waitFor(() =>
      expect(queries).toContain('?action=status_changed&actor_id=3&ticket_number=1001'),
    )
    expect(await screen.findByRole('heading', { name: 'No events match' })).toBeInTheDocument()
  })

  it('describes each event and names the system when there is no actor', async () => {
    open('audit', 'lead')

    const row = (await screen.findByRole('link', { name: /#1002/ })).closest('tr')!
    expect(row).toHaveTextContent('System')
    expect(row).toHaveTextContent('Route billing')
  })
})

describe('outbox', () => {
  it('previews the HTML inside a fully sandboxed iframe', async () => {
    open('outbox', 'lead')

    await userEvent.click(await screen.findByRole('button', { name: /Solved: Cannot sign in/ }))

    const frame = screen.getByTitle('Email preview')
    expect(frame.matches('iframe[sandbox]')).toBe(true)
    expect(frame).toHaveAttribute('sandbox', '')
    expect(frame).toHaveAttribute('srcdoc', '<p>Your ticket is solved.</p>')
  })

  it('offers a retry when it cannot load', async () => {
    server.use(http.get('*/api/v1/outbound_emails', () => new HttpResponse(null, { status: 500 })))
    open('outbox')

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})
