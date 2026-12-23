/** The `#response` or `@name` being typed just before the caret, if any. */
export function tokenAt(text: string, caret: number) {
  const match = /(^|\s)([#@])([\w.-]*)$/.exec(text.slice(0, caret))
  if (!match) return null
  const [, , trigger, query] = match
  return { trigger: trigger as '#' | '@', query, start: caret - query.length - 1, end: caret }
}

export type Token = NonNullable<ReturnType<typeof tokenAt>>
