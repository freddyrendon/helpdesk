import { useSyncExternalStore } from 'react'

export interface Command {
  id: string
  label: string
  /** Shown beside the label. Bind the key itself with `useShortcut`. */
  shortcut?: string
  run: () => void
}

function createStore<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next: T) {
      value = next
      listeners.forEach((listener) => listener())
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

const registry = createStore<Command[]>([])
const paletteOpen = createStore(false)

/** Adds a command to the palette (replacing any with the same id); returns the unregister function. */
export function registerCommand(command: Command): () => void {
  registry.set([...registry.get().filter((c) => c.id !== command.id), command])
  return () => registry.set(registry.get().filter((c) => c !== command))
}

export const useCommands = () => useSyncExternalStore(registry.subscribe, registry.get)

export const setPaletteOpen = paletteOpen.set
export const togglePalette = () => paletteOpen.set(!paletteOpen.get())
export const usePaletteOpen = () => useSyncExternalStore(paletteOpen.subscribe, paletteOpen.get)
