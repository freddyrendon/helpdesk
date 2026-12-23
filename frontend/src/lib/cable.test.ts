import { createConsumer } from '@rails/actioncable'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cable, resetCable } from './cable'

vi.mock('@rails/actioncable', () => ({ createConsumer: vi.fn() }))

function fakeConsumer() {
  const unsubscribe = vi.fn()
  const create = vi.fn<(params: object, mixin: { received: (data: unknown) => void }) => object>(
    () => ({ unsubscribe }),
  )
  const consumer = { subscriptions: { create }, disconnect: vi.fn() }
  vi.mocked(createConsumer).mockReturnValueOnce(consumer as never)
  return { consumer, create, unsubscribe }
}

describe('cable', () => {
  beforeEach(() => {
    resetCable()
    vi.mocked(createConsumer).mockReset()
  })

  it('opens one /cable consumer and delivers messages to the subscriber', () => {
    const { create, unsubscribe } = fakeConsumer()
    const onMessage = vi.fn()

    const stop = cable.subscribe('TicketChannel', { number: 1001 }, onMessage)
    cable.subscribe('UserChannel', {}, vi.fn())

    expect(createConsumer).toHaveBeenCalledExactlyOnceWith('/cable')
    expect(create.mock.calls[0][0]).toEqual({ channel: 'TicketChannel', number: 1001 })
    create.mock.calls[0][1].received({ type: 'ping' })
    expect(onMessage).toHaveBeenCalledWith({ type: 'ping' })

    stop()
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('disconnects on reset and reconnects with a fresh consumer', () => {
    const first = fakeConsumer()
    cable.subscribe('UserChannel', {}, vi.fn())

    resetCable()
    expect(first.consumer.disconnect).toHaveBeenCalledOnce()

    const second = fakeConsumer()
    cable.subscribe('UserChannel', {}, vi.fn())
    expect(second.create).toHaveBeenCalledOnce()
  })

  it('reports a reconnection, not the first connection', () => {
    const { create } = fakeConsumer()
    const onReconnect = vi.fn()

    cable.subscribe('OrgChannel', {}, vi.fn(), onReconnect)
    const mixin = create.mock.calls[0][1] as unknown as {
      connected: (info: { reconnected: boolean }) => void
    }

    mixin.connected({ reconnected: false })
    expect(onReconnect).not.toHaveBeenCalled()
    mixin.connected({ reconnected: true })
    expect(onReconnect).toHaveBeenCalledOnce()
  })
})
