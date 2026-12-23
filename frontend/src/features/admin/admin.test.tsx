import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { keys } from '@/lib/keys'
import type { Role } from '@/lib/types'
import {
  adminHandlers,
  auditEvents,
  automationRules,
  organizationSettings,
  outboundEmails,
  slaPolicies,
  users,
} from '@/test/admin'
import { meFor } from '@/test/fixtures'
import { gate } from '@/test/gate'
import { renderApp } from '@/test/render'
import { server } from '@/test/server'

vi.mock('@/lib/cable', () => ({
  resetCable: vi.fn(),
  cable: {
    subscribe: vi.fn(() => () => {}),
    join: vi.fn(() => ({ perform: vi.fn(), unsubscribe: vi.fn() })),
  },
}))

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

describe('organization errors', () => {
  it('shows the 422 for a bad brand color', async () => {
    capture('patch', 'organization', () => ({ errors: ['Brand color must be a hex color like #2563eb'] }), 422)
    open('organization')

    const color = await screen.findByRole('textbox', { name: 'Brand color' })
    await userEvent.clear(color)
    await userEvent.type(color, 'teal')
    await userEvent.click(button('Save changes'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Brand color must be a hex color')
  })
})

describe('users', () => {
  it('invites without a password and shows the address the API gave them', async () => {
    const held = gate()
    const bodies: Record<string, unknown>[] = []
    server.use(
      http.post('*/api/v1/users', async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>
        bodies.push(body)
        await held.opened
        const user = { ...users[1], ...body, id: 20, email: 'jo+sbab12cd@example.com' }
        return HttpResponse.json({ user }, { status: 201 })
      }),
    )
    const { router, client } = open('outbox')
    await screen.findByRole('button', { name: /Solved: Cannot sign in/ })
    await router.navigate('/app/admin/users')
    const outbox = () => client.getQueryState(keys.outboundEmails(1))
    expect(outbox()?.isInvalidated).toBe(false)

    await userEvent.click(await screen.findByRole('button', { name: 'Invite user' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Jo Park')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Email' }), 'jo@example.com')
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Role' }), 'lead')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send invite' }))
    expect(within(dialog).getByRole('button', { name: 'Send invite' })).toBeDisabled()
    held.open()

    expect(
      await screen.findByText('Invitation sent to jo+sbab12cd@example.com'),
    ).toBeInTheDocument()
    expect(bodies).toEqual([{ name: 'Jo Park', email: 'jo@example.com', role: 'lead' }])
    expect(screen.queryByText('Temporary password')).not.toBeInTheDocument()
    // Checked in the cache: the outbox refetches on mount anyway, which would hide a miss.
    await waitFor(() => expect(outbox()?.isInvalidated).toBe(true))

    await userEvent.click(screen.getByRole('link', { name: 'Open the Outbox' }))
    expect(router.state.location.pathname).toBe('/app/admin/outbox')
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

describe('pending invitations', () => {
  const pending = { ...users[1], invitation_pending: true }
  const serveUsers = () =>
    server.use(
      http.get('*/api/v1/users', () => HttpResponse.json({ users: [users[0], pending] })),
    )

  it('badges them and lets an admin resend', async () => {
    serveUsers()
    const bodies = capture('post', 'users/3/resend_invite', () => ({ user: pending }))
    open('users')

    const resend = await screen.findByRole('button', { name: 'Resend invite to Dana Kim' })
    expect(resend.closest('tr')).toHaveTextContent('Pending')
    expect(screen.getAllByText('Pending')).toHaveLength(1)
    await userEvent.click(resend)

    expect(await screen.findByText('Invitation sent to dana@acme.test')).toBeInTheDocument()
    expect(bodies).toHaveLength(1)
  })

  it.each(['User has already set a password', 'User is deactivated'])(
    'shows "%s" when a resend is refused',
    async (message) => {
      serveUsers()
      capture('post', 'users/3/resend_invite', () => ({ errors: [message] }), 422)
      open('users')

      await userEvent.click(
        await screen.findByRole('button', { name: 'Resend invite to Dana Kim' }),
      )

      expect(await screen.findByRole('alert')).toHaveTextContent(message)
    },
  )

  it('invalidates the outbox after a resend', async () => {
    serveUsers()
    capture('post', 'users/3/resend_invite', () => ({ user: pending }))
    const { router, client } = open('outbox')
    await screen.findByRole('button', { name: /Solved: Cannot sign in/ })
    await router.navigate('/app/admin/users')

    await userEvent.click(await screen.findByRole('button', { name: 'Resend invite to Dana Kim' }))

    await waitFor(() =>
      expect(client.getQueryState(keys.outboundEmails(1))?.isInvalidated).toBe(true),
    )
  })

  it('shows a resend refusal beside an older write error', async () => {
    serveUsers()
    capture('patch', 'users/3', () => ({ errors: ['Organization needs at least one admin'] }), 422)
    capture('post', 'users/3/resend_invite', () => ({ errors: ['User is deactivated'] }), 422)
    open('users')

    await userEvent.selectOptions(
      await screen.findByRole('combobox', { name: 'Role for Dana Kim' }),
      'lead',
    )
    await screen.findByText('Organization needs at least one admin')
    await userEvent.click(button('Resend invite to Dana Kim'))

    expect(await screen.findByText('User is deactivated')).toBeInTheDocument()
    expect(screen.getByText('Organization needs at least one admin')).toBeInTheDocument()
  })

  it('leaves the resend disabled for a lead', async () => {
    serveUsers()
    open('users', 'lead')

    expect(
      await screen.findByRole('button', { name: 'Resend invite to Dana Kim' }),
    ).toBeDisabled()
  })
})

describe('role demotion', () => {
  it('confirms before lowering a role', async () => {
    const roles = capture('patch', 'users/2', () => ({ user: {} }))
    open('users')
    const select = await screen.findByRole('combobox', { name: 'Role for Priya Shah' })

    await userEvent.selectOptions(select, 'agent')
    expect(roles).toHaveLength(0)
    const dialog = screen.getByRole('dialog', { name: 'Change Priya Shah to Agent?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(select).toHaveValue('lead')

    await userEvent.selectOptions(select, 'agent')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Change role' }))
    await waitFor(() => expect(roles).toEqual([{ role: 'agent' }]))
  })
})

describe('lead, read-only screens', () => {
  it('cannot invite, change roles or deactivate', async () => {
    open('users', 'lead')

    expect(await screen.findByRole('combobox', { name: 'Role for Dana Kim' })).toBeDisabled()
    expect(button('Invite user')).toBeDisabled()
    expect(button('Deactivate Dana Kim')).toBeDisabled()
    expect(button('Reactivate Sam Gone')).toBeDisabled()
  })

  it.each([
    ['audit', 'Audit log'],
    ['outbox', 'Outbox'],
  ])('shows no banner on %s, which has nothing to edit', async (section, title) => {
    open(section, 'lead')
    await heading(title)

    expect(screen.queryByText(BANNER)).not.toBeInTheDocument()
  })

  it('can still filter the audit log', async () => {
    open('audit', 'lead')

    expect(await screen.findByRole('combobox', { name: 'Action' })).toBeEnabled()
    expect(screen.getByRole('textbox', { name: 'Ticket number' })).toBeEnabled()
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

describe('editing records', () => {
  it('renames and recolors a category, and renames a tag', async () => {
    const category = capture('patch', 'categories/1', () => ({ category: {} }))
    const tag = capture('patch', 'tags/1', () => ({ tag: {} }))
    open('categories')

    await userEvent.click(await screen.findByRole('button', { name: 'Edit General' }))
    let dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), ' help')
    fireEvent.change(within(dialog).getByLabelText('Color'), { target: { value: '#ff0000' } })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(category).toEqual([{ name: 'General help', color: '#ff0000' }]))

    await userEvent.click(await screen.findByRole('button', { name: 'Edit refund-request' }))
    dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), 's')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(tag).toEqual([{ name: 'refund-requests' }]))
  })

  it('creates a shared canned response', async () => {
    const bodies = capture('post', 'canned_responses', () => ({ canned_response: {} }), 201)
    open('canned', 'lead')

    await userEvent.click(await screen.findByRole('button', { name: 'New response' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Title' }), 'Bye')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Body' }), 'Goodbye')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(bodies).toEqual([{ title: 'Bye', body: 'Goodbye', shared: true }]))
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

  it('lets a lead view a rule without being able to change or send it', async () => {
    const writes = [capture('patch', 'automation_rules/1'), capture('post', 'automation_rules')]
    open('automations', 'lead')

    await userEvent.click(await screen.findByRole('button', { name: 'View Route billing' }))

    expect(screen.queryByRole('button', { name: 'Edit Route billing' })).not.toBeInTheDocument()
    for (const name of ['Condition 1 field', 'Condition 1 value', 'Action 1 type', 'Action 1 value']) {
      expect(screen.getByRole('combobox', { name })).toBeDisabled()
    }
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Action 1 value' })).toHaveDisplayValue('Support'),
    )
    expect(screen.queryByRole('button', { name: 'Save rule' })).not.toBeInTheDocument()
    await userEvent.click(button('Close'))
    expect(screen.queryByRole('combobox', { name: 'Condition 1 field' })).not.toBeInTheDocument()
    expect(writes.flat()).toHaveLength(0)
  })

  it('keeps commas inside "is any of" text values', async () => {
    const bodies = capture('patch', 'automation_rules/2', () => ({ automation_rule: {} }))
    server.use(
      http.get('*/api/v1/automation_rules', () =>
        HttpResponse.json({
          automation_rules: [
            {
              ...automationRules[1],
              conditions: [{ field: 'subject', operator: 'in', value: ['Hello, world', 'x'] }],
            },
          ],
        }),
      ),
    )
    open('automations')

    await userEvent.click(await screen.findByRole('button', { name: 'Edit Escalate outages' }))
    await userEvent.click(button('Remove x'))
    const input = screen.getByRole('textbox', { name: 'Condition 1 value' })
    await userEvent.type(input, 'a, b{Enter}')
    expect(button('Remove a, b')).toBeInTheDocument()
    expect(bodies).toHaveLength(0)
    await userEvent.type(input, 'not entered')
    await userEvent.click(button('Save rule'))

    await waitFor(() =>
      expect(bodies[0]?.conditions).toEqual([
        { field: 'subject', operator: 'in', value: ['Hello, world', 'a, b', 'not entered'] },
      ]),
    )
  })

  it('says so when a picker list cannot be loaded', async () => {
    server.use(http.get('*/api/v1/teams', () => new HttpResponse(null, { status: 500 })))
    open('automations')

    await userEvent.click(await screen.findByRole('button', { name: 'Edit Route billing' }))

    expect(await screen.findByText(/Teams could not be loaded/)).toBeInTheDocument()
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
    const dataTransfer = { setData: vi.fn(), effectAllowed: '' }
    fireEvent.dragStart(first, { dataTransfer })
    expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', '1')
    expect(dataTransfer.effectAllowed).toBe('move')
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

describe('audit details', () => {
  it('describes breaches, new tickets and messages', async () => {
    const event = (id: number, action: string, data: object) => ({
      ...auditEvents[0],
      id,
      action,
      data,
    })
    server.use(
      http.get('*/api/v1/audit_events', () =>
        HttpResponse.json({
          events: [
            event(1, 'sla_breached', { kind: 'first_response' }),
            event(2, 'sla_breached', { kind: 'resolution' }),
            event(3, 'created', { channel: 'email', priority: 'high' }),
            event(4, 'commented', { message_id: 5 }),
            event(5, 'noted', { message_id: 6 }),
          ],
          meta: { page: 1, pages: 1, count: 5 },
        }),
      ),
    )
    open('audit')

    for (const text of [
      'First response breached',
      'Resolution breached',
      'Email · High priority',
      'Public reply',
      'Internal note',
    ]) {
      expect(await screen.findByRole('cell', { name: text })).toBeInTheDocument()
    }
  })

  it('says so when the people filter cannot be loaded', async () => {
    server.use(http.get('*/api/v1/users', () => new HttpResponse(null, { status: 500 })))
    open('audit')

    expect(await screen.findByText(/People could not be loaded/)).toBeInTheDocument()
  })
})

describe('outbox', () => {
  it('says what turns up in an empty outbox', async () => {
    server.use(
      http.get('*/api/v1/outbound_emails', () =>
        HttpResponse.json({ outbound_emails: [], meta: { page: 1, pages: 0, count: 0 } }),
      ),
    )
    open('outbox')

    expect(await screen.findByText(/Invitations, password resets/)).toBeInTheDocument()
  })

  it('previews the HTML in a script-less iframe whose links open a new tab', async () => {
    open('outbox', 'lead')

    await userEvent.click(await screen.findByRole('button', { name: /Solved: Cannot sign in/ }))

    const frame = screen.getByTitle('Email preview')
    expect(frame.matches('iframe[sandbox]')).toBe(true)
    expect(frame).toHaveAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox')
    expect(frame).toHaveAttribute(
      'srcdoc',
      '<base target="_blank" rel="noopener"><p>Your ticket is solved.</p>',
    )
    expect(screen.queryByRole('link', { name: /^Open link/ })).not.toBeInTheDocument()
  })

  it("lists the email's links to this app below the preview", async () => {
    const invite = `${window.location.origin}/accept-invite?token=abc`
    server.use(
      http.get('*/api/v1/outbound_emails', () =>
        HttpResponse.json({
          outbound_emails: [
            {
              ...outboundEmails[0],
              html_body:
                `<a href="${invite}">Set your password</a> <a href="${invite}">again</a>` +
                '<a href="https://elsewhere.test/x">Elsewhere</a>' +
                '<a href="javascript:alert(1)">No</a><a href="mailto:a@b.test">Mail</a>',
            },
          ],
          meta: { page: 1, pages: 1, count: 1 },
        }),
      ),
    )
    open('outbox')

    await userEvent.click(await screen.findByRole('button', { name: /Solved: Cannot sign in/ }))

    const links = screen.getAllByRole('link', { name: /^Open link/ })
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAccessibleName('Open link: Set your password')
    expect(links[0]).toHaveAttribute('href', invite)
    expect(links[0]).toHaveAttribute('target', '_blank')
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('offers a retry when it cannot load', async () => {
    server.use(http.get('*/api/v1/outbound_emails', () => new HttpResponse(null, { status: 500 })))
    open('outbox')

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})
