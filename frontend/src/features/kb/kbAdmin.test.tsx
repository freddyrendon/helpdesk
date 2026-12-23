import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { Role } from '@/lib/types'
import { meFor } from '@/test/fixtures'
import { kbArticle, kbSummary } from '@/test/kb'
import { renderApp } from '@/test/render'
import { server } from '@/test/server'
import type { KbArticle } from './api'

vi.mock('@/lib/cable', () => ({
  resetCable: vi.fn(),
  cable: {
    subscribe: vi.fn(() => () => {}),
    join: vi.fn(() => ({ perform: vi.fn(), unsubscribe: vi.fn() })),
  },
}))

const API = '*/api/v1/kb_articles'

const signedInAs = (role: Role) =>
  server.use(http.get('*/api/v1/me', () => HttpResponse.json(meFor(role))))

/** Serves article 3 and records what gets written to it. */
function serveArticle(overrides: Partial<KbArticle> = {}) {
  let current = kbArticle(overrides)
  const writes: { method: string; body: Record<string, unknown> }[] = []
  const write = async ({ request }: { request: Request }) => {
    const body = (await request.json()) as Record<string, unknown>
    writes.push({ method: request.method, body })
    current = { ...current, ...(body as Partial<KbArticle>), updated_at: '2026-12-22T12:00:00Z' }
    return HttpResponse.json({ article: current })
  }
  server.use(
    http.get(`${API}/3`, () => HttpResponse.json({ article: current })),
    http.patch(`${API}/3`, write),
    http.post(API, write),
  )
  return writes
}

const titleField = () => screen.findByRole('textbox', { name: 'Title' })
const button = (name: string) => screen.getByRole('button', { name })

describe('article list', () => {
  it('shows each article with its status, category, helpfulness and views', async () => {
    signedInAs('agent')
    server.use(
      http.get(API, () =>
        HttpResponse.json({
          articles: [
            kbSummary(),
            kbSummary({
              id: 4,
              title: 'Unrated',
              status: 'published',
              category: null,
              helpful_count: 0,
              not_helpful_count: 0,
              view_count: 0,
            }),
          ],
        }),
      ),
    )
    renderApp('/app/kb')

    const row = (await screen.findByRole('link', { name: 'How to reset your password' })).closest('tr')!
    expect(row).toHaveTextContent('Draft')
    expect(row).toHaveTextContent('Getting started')
    expect(row).toHaveTextContent('75%')
    expect(row).toHaveTextContent('12')
    const unrated = screen.getByRole('link', { name: 'Unrated' }).closest('tr')!
    expect(unrated).toHaveTextContent('Published')
    expect(within(unrated).getByText('No votes yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New article' })).toHaveAttribute('href', '/app/kb/new')
  })

  it('filters by status and searches, keeping both in the URL', async () => {
    signedInAs('agent')
    const queries: string[] = []
    server.use(
      http.get(API, ({ request }) => {
        const query = new URL(request.url).search
        queries.push(query)
        return HttpResponse.json({ articles: query.includes('q=') ? [] : [kbSummary()] })
      }),
    )
    const { router } = renderApp('/app/kb')

    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Status' }), 'published')
    await waitFor(() => expect(queries).toContain('?status=published'))
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search articles' }), 'zebra')
    await waitFor(() => expect(queries).toContain('?status=published&q=zebra'))
    expect(router.state.location.search).toBe('?status=published&q=zebra')

    expect(await screen.findByRole('heading', { name: 'No articles match' })).toBeInTheDocument()
    await userEvent.click(button('Clear filters'))
    expect(await screen.findByRole('link', { name: 'How to reset your password' })).toBeInTheDocument()
    expect(router.state.location.search).toBe('')
  })

  it('invites the first article when there are none', async () => {
    signedInAs('agent')
    server.use(http.get(API, () => HttpResponse.json({ articles: [] })))
    renderApp('/app/kb')

    expect(await screen.findByRole('heading', { name: 'No articles yet' })).toBeInTheDocument()
  })

  it('offers a retry when loading fails', async () => {
    signedInAs('agent')
    let failed = false
    server.use(
      http.get(API, () => {
        if (failed) return HttpResponse.json({ articles: [kbSummary()] })
        failed = true
        return HttpResponse.json({ error: 'boom' }, { status: 500 })
      }),
    )
    renderApp('/app/kb')

    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'How to reset your password' })).toBeInTheDocument()
  })
})

describe('article editor', () => {
  it('shows an agent a disabled Publish that explains itself, and no slug field', async () => {
    signedInAs('agent')
    const writes = serveArticle()
    renderApp('/app/kb/3')
    await titleField()

    const publish = button('Publish')
    expect(publish).toHaveAttribute('aria-disabled', 'true')
    expect(publish).toHaveAccessibleDescription('Leads and admins can publish')
    await userEvent.hover(publish)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Leads and admins can publish')
    await userEvent.click(publish)
    expect(writes).toEqual([])
    expect(screen.queryByRole('textbox', { name: 'Slug' })).not.toBeInTheDocument()
  })

  it('publishes for a lead with PATCH status "published"', async () => {
    signedInAs('lead')
    const writes = serveArticle()
    renderApp('/app/kb/3')
    await titleField()

    await userEvent.click(button('Publish'))

    await waitFor(() => expect(writes).toEqual([{ method: 'PATCH', body: { status: 'published' } }]))
    expect(await screen.findByRole('button', { name: 'Unpublish' })).toBeInTheDocument()
  })

  it('saves only what an agent changed, with the shortcut, while previewing it', async () => {
    signedInAs('agent')
    const writes = serveArticle()
    renderApp('/app/kb/3')
    const body = await screen.findByRole('textbox', { name: 'Body' })
    expect(button('Save draft')).toBeDisabled()

    await userEvent.clear(body)
    await userEvent.type(body, '## Fresh heading')
    const preview = screen.getByRole('region', { name: 'Preview' })
    expect(await within(preview).findByRole('heading', { name: 'Fresh heading' })).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Category' }), 'Billing')
    await userEvent.keyboard('{Control>}s{/Control}')

    await waitFor(() =>
      expect(writes).toEqual([
        { method: 'PATCH', body: { body: '## Fresh heading', kb_category_id: 2 } },
      ]),
    )
    await waitFor(() => expect(button('Save draft')).toBeDisabled())
  })

  it('lets a lead choose the slug and edit what is published', async () => {
    signedInAs('admin')
    const writes = serveArticle({ status: 'published', published_at: '2026-12-02T12:00:00Z' })
    renderApp('/app/kb/3')
    const slug = await screen.findByRole('textbox', { name: 'Slug' })

    await userEvent.clear(slug)
    await userEvent.type(slug, 'passwords')
    await userEvent.click(button('Save changes'))

    await waitFor(() => expect(writes).toEqual([{ method: 'PATCH', body: { slug: 'passwords' } }]))
  })

  it('opens a published article read-only for an agent, and says why', async () => {
    signedInAs('agent')
    serveArticle({ status: 'published', published_at: '2026-12-02T12:00:00Z' })
    renderApp('/app/kb/3')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'How to reset your password' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('Only leads and admins can change it')
    expect(screen.getByRole('heading', { name: 'Steps' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Save|Publish/ })).not.toBeInTheDocument()
  })

  it('creates a draft and moves to its address', async () => {
    signedInAs('agent')
    const writes = serveArticle()
    const { router } = renderApp('/app/kb/new')

    await userEvent.click(await screen.findByRole('button', { name: 'Save draft' }))
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveAccessibleDescription('Enter a title')
    expect(writes).toEqual([])

    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Exporting data')
    await userEvent.click(button('Save draft'))

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/kb/3'))
    expect(writes).toEqual([
      {
        method: 'POST',
        body: { title: 'Exporting data', body: '', kb_category_id: null, status: 'draft' },
      },
    ])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows what the server rejected and keeps the edits', async () => {
    signedInAs('admin')
    serveArticle()
    server.use(
      http.patch(`${API}/3`, () =>
        HttpResponse.json({ errors: ['Slug has already been taken'] }, { status: 422 }),
      ),
    )
    renderApp('/app/kb/3')

    await userEvent.type(await screen.findByRole('textbox', { name: 'Slug' }), '-2')
    await userEvent.click(button('Save draft'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Slug has already been taken')
    expect(screen.getByRole('textbox', { name: 'Slug' })).toHaveValue('reset-password-2')
  })

  it('keeps an agent\'s text when the article was published under them', async () => {
    signedInAs('agent')
    let status: KbArticle['status'] = 'draft'
    server.use(
      http.get(`${API}/3`, () => HttpResponse.json({ article: kbArticle({ status }) })),
      http.patch(`${API}/3`, () => {
        status = 'published'
        return HttpResponse.json({ error: 'forbidden' }, { status: 403 })
      }),
    )
    renderApp('/app/kb/3')

    await userEvent.type(await titleField(), '!')
    await userEvent.click(button('Save draft'))

    expect(await screen.findByRole('note')).toHaveTextContent('published while you were editing')
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('How to reset your password!')
    expect(screen.queryByRole('button', { name: /Save|Publish/ })).not.toBeInTheDocument()
  })

  it('asks before leaving with unsaved changes', async () => {
    signedInAs('agent')
    serveArticle()
    const { router } = renderApp('/app/kb/3')
    await userEvent.type(await titleField(), '!')

    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)

    await userEvent.click(screen.getByRole('link', { name: 'All articles' }))
    const dialog = await screen.findByRole('dialog', { name: 'Discard unsaved changes?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }))
    expect(router.state.location.pathname).toBe('/app/kb/3')

    await userEvent.click(screen.getByRole('link', { name: 'All articles' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/kb'))
  })

  it('says when there is no such article', async () => {
    signedInAs('agent')
    server.use(http.get(`${API}/99`, () => HttpResponse.json({ error: 'not_found' }, { status: 404 })))
    renderApp('/app/kb/99')

    expect(await screen.findByRole('heading', { name: 'Article not found' })).toBeInTheDocument()
  })
})
