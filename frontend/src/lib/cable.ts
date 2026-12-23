import { createConsumer, type Consumer } from '@rails/actioncable'

let consumer: Consumer | undefined

export const cable = {
  /** Subscribes to an ActionCable channel; returns the unsubscribe function. */
  subscribe<T = unknown>(
    channel: string,
    params: Record<string, string | number>,
    onMessage: (data: T) => void,
    /** The socket came back: anything broadcast while it was down is lost. */
    onReconnect?: () => void,
  ): () => void {
    consumer ??= createConsumer('/cable')
    const subscription = consumer.subscriptions.create(
      { channel, ...params },
      {
        received: onMessage,
        connected: ({ reconnected }: { reconnected: boolean } = { reconnected: false }) => {
          if (reconnected) onReconnect?.()
        },
      },
    )
    return () => subscription.unsubscribe()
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
