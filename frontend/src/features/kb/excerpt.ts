/** Article excerpts are cut from Markdown source; this leaves the words. */
export function plainText(markdown: string) {
  return (
    markdown
      .replace(/<\/?[a-z][^>]*>/gi, ' ')
      // Images and links keep their text, including a link cut off by truncation.
      .replace(/!?\[([^\]]*)\](\([^)]*\)?)?/g, '$1')
      .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
      .replace(/^\s*(```.*|[-=|: ]{3,})$/gm, '')
      .replace(/\*\*|~~|`|\*(?=\S)|(?<=\S)\*/g, '')
      .replace(/(?<!\w)_{1,2}|_{1,2}(?!\w)/g, '')
      .replace(/\|/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  )
}
