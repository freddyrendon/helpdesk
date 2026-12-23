import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useShortcut } from './shortcuts'

function Harness({ keys, onFire, ...opts }: {
  keys: string
  onFire: () => void
  enabled?: boolean
  allowInInputs?: boolean
}) {
  useShortcut(keys, onFire, opts)
  return (
    <>
      <input aria-label="input" />
      <textarea aria-label="textarea" />
      <div contentEditable suppressContentEditableWarning tabIndex={0} data-testid="editable">
        <span tabIndex={0} data-testid="inside">x</span>
      </div>
    </>
  )
}

describe('useShortcut', () => {
  it('fires on a single key and on ?', async () => {
    const c = vi.fn()
    const help = vi.fn()
    render(<><Harness keys="c" onFire={c} /><Harness keys="?" onFire={help} /></>)

    await userEvent.keyboard('c?')

    expect(c).toHaveBeenCalledOnce()
    expect(help).toHaveBeenCalledOnce()
  })

  it('ignores typing in inputs, textareas and contenteditable', async () => {
    const onFire = vi.fn()
    render(<Harness keys="c" onFire={onFire} />)

    await userEvent.type(screen.getByRole('textbox', { name: 'input' }), 'c')
    await userEvent.type(screen.getByRole('textbox', { name: 'textarea' }), 'c')
    screen.getByTestId('inside').focus()
    await userEvent.keyboard('c')

    expect(onFire).not.toHaveBeenCalled()
  })

  it('fires inside inputs when allowed', async () => {
    const onFire = vi.fn()
    render(<Harness keys="c" onFire={onFire} allowInInputs />)

    await userEvent.type(screen.getByRole('textbox', { name: 'input' }), 'c')

    expect(onFire).toHaveBeenCalledOnce()
  })

  it('does nothing while disabled', async () => {
    const onFire = vi.fn()
    render(<Harness keys="c" onFire={onFire} enabled={false} />)

    await userEvent.keyboard('c')

    expect(onFire).not.toHaveBeenCalled()
  })

  it('does not treat a modified key as a single key', async () => {
    const onFire = vi.fn()
    render(<Harness keys="c" onFire={onFire} />)

    await userEvent.keyboard('{Control>}c{/Control}{Meta>}c{/Meta}')

    expect(onFire).not.toHaveBeenCalled()
  })

  it.each([
    ['Macintosh', '{Meta>}k{/Meta}', '{Control>}k{/Control}'],
    ['Windows NT', '{Control>}k{/Control}', '{Meta>}k{/Meta}'],
  ])('maps mod+k on %s', async (agent, works, ignored) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent)
    const onFire = vi.fn()
    render(<Harness keys="mod+k" onFire={onFire} />)

    await userEvent.keyboard(ignored)
    expect(onFire).not.toHaveBeenCalled()

    await userEvent.keyboard(works)
    expect(onFire).toHaveBeenCalledOnce()
  })
})
