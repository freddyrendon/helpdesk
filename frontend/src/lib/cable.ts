import { createConsumer, type Consumer } from '@rails/actioncable'

export interface JoinOptions {
  /** The server accepted the subscription (also after a reconnect). */
  onConnected?: () => void
  /** The socket came back: anything broadcast while it was down is lost. */
  onReconnect?: () => void
}

let consumer: Consumer | undefined

function join<T>(
  channel: string,
  params: Record<string, string | number>,
  onMessage: (data: T) => void,
  { onConnected, onReconnect }: JoinOptions = {},
) {
  consumer ??= createConsumer('/cable')
  const subscription = consumer.subscriptions.create(
    { channel, ...params },
    {
      received: onMessage,
      connected: ({ reconnected }: { reconnected: boolean } = { reconnected: false }) => {
        onConnected?.()
        if (reconnected) onReconnect?.()
      },
    },
  )
  return {
    /** Calls the channel's `action` method on the server. */
    perform: (action: string, data: object) => void subscription.perform(action, data),
    unsubscribe: () => void subscription.unsubscribe(),
  }
}

export const cable = {
  join,
  /** Subscribes to an ActionCable channel; returns the unsubscribe function. */
  subscribe<T = unknown>(
    channel: string,
    params: Record<string, string | number>,
    onMessage: (data: T) => void,
    onReconnect?: () => void,
  ): () => void {
    return join<T>(channel, params, onMessage, { onReconnect }).unsubscribe
  },
}

/**
 * Closes the socket when the signed-in identity changes (logout, role switch).
 * The next subscribe opens a new one with the current cookie; the app shells are
 * keyed by user id, so their subscribers remount and do exactly that.
 */
export function resetCable() {
  consumer?.disconnect()
  consumer = undefined
}
