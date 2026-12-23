/** The `#response` or `@name` being typed just before the caret, if any. */
export function tokenAt(text: string, caret: number) {
  const match = /(^|\s)([#@])([\w.-]*)$/.exec(text.slice(0, caret))
  if (!match) return null
  const [, , trigger, query] = match
  return { trigger: trigger as '#' | '@', query, start: caret - query.length - 1, end: caret }
}

export type Token = NonNullable<ReturnType<typeof tokenAt>>

/** `@handle`: the email's local part, without a demo sandbox's `+sb1a2b3c` suffix. */
export const mentionHandle = (email: string) =>
  email.split('@')[0].replace(/\+sb[0-9a-f]{6}$/i, '')
