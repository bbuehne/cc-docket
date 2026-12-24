// Words: cutting and cleaning them, times, links, and what there is to copy.
// Nothing here reads or changes anything.



/**
 * Text cut into words and web addresses, so that the addresses can be drawn as
 * links. An address is always shown as it is: words Claude wrote can't hide
 * where a link goes. Not made a link: one that carries a name before an `@`,
 * which can pass for another site, and one that was cut short.
 */
export const partsOf = (text: string): (string | { href: string })[] => {
  const parts: (string | { href: string })[] = []
  let from = 0

  for (const found of text.matchAll(/https?:\/\/[\x21-\x7e]+/gi)) {
    // What closes the sentence around an address isn't part of it, nor is a
    // bracket that was opened before it.
    let href = found[0].replace(/["'<>`\\^{|}].*$/, '')

    for (;;) {
      const end = href.at(-1) ?? ''
      const isOpenedInside = end === ')' && href.split('(').length >= href.split(')').length

      if (!/[.,;:!?*_)\]]/.test(end) || isOpenedInside) {
        break
      }

      href = href.slice(0, -1)
    }

    const host = /^https?:\/\/([^/?#]+)/i.exec(href)?.[1] ?? ''
    const end = found.index + href.length

    // Letters outside ASCII are part of an address as people write it, and a
    // link that stopped at one would go somewhere else.
    const isCutShort = text[end] === '…' || (/[^\x00-\x7f]/.test(text[end] ?? '') && /^[\p{L}\p{N}]/u.test(text.slice(end, end + 2)))

    if (host === '' || host.includes('@') || isCutShort || href.length > 2048) {
      continue
    }

    if (found.index > from) {
      parts.push(text.slice(from, found.index))
    }

    parts.push({ href })
    from = end
  }

  if (from < text.length) {
    parts.push(text.slice(from))
  }

  return parts
}

/** The addresses in some texts, each once. */
export const linksIn = (texts: readonly string[]): string[] => [
  ...new Set(texts.flatMap(text => partsOf(text).flatMap(part => (typeof part === 'string' ? [] : [part.href])))),
]

export const asText = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : ''

/** A setting's name inside a sentence: only its first letter is lowered. */
export const inSentence = (name: string): string => name.charAt(0).toLowerCase() + name.slice(1)

/** How long ago, in the fewest characters: `now`, `4m`, `2h`, `3d`. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * When something happened, by the clock: "14:02" today, "Dec 17" before.
 * In the computer's own time zone. The age says how long ago; this is what
 * matches the time in the chat.
 */
export const clockOf = (at: number, now: number): string => {
  const then = new Date(at)
  const today = new Date(now)
  const isToday =
    then.getFullYear() === today.getFullYear() &&
    then.getMonth() === today.getMonth() &&
    then.getDate() === today.getDate()

  return isToday
    ? `${String(then.getHours()).padStart(2, '0')}:${String(then.getMinutes()).padStart(2, '0')}`
    : `${MONTHS[then.getMonth()] ?? ''} ${then.getDate()}`
}

export const ago = (ms: number): string => {
  const minutes = Math.floor(Math.max(0, ms) / 60000)

  if (minutes < 1) {
    return 'now'
  }

  if (minutes < 60) {
    return `${minutes}m`
  }

  const hours = Math.floor(minutes / 60)

  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`
}

// Text a model wrote is shown to the person and, for some fields, put back in
// front of Claude inside a message that reports the person's answer. A
// subagent that read something hostile could try to make its question read as
// that answer. So every such text is held to one line of bounded length with
// no control characters, and no double quote: the messages put these texts in
// double quotes, and a text that cannot hold one cannot close them early.

/** The first half of an emoji, left at the end by a cut: text no server will take. */
const HALF = /[\ud800-\udbff]$/

/** Words cut to a length, at a whole character. */
export const cut = (words: string, max: number): string => words.slice(0, max).replace(HALF, '')

/** One line of a model's text: no control characters, no double quotes, cut at `max`. */
export const oneLine = (value: unknown, max: number): string =>
  asText(value)
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/["\u201c\u201d\u201e\u00ab\u00bb]/g, "'")
    // What reorders the letters around it: an option must read as it is sent.
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, max)
    .replace(HALF, '')

/** Words cut to a length, saying so where they were cut. */
export const capped = (words: string, max: number): string =>
  words.length <= max
    ? words
    : `${cut(words, max)} [cut here: ${words.length - max} more characters did not fit]`

/** Characters that don't show, or that reorder what does: never in text the person copies. */
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g

/**
 * One line of a model's text, as `oneLine`, but what stands in backticks is
 * kept as written, double quotes and spaces included: it is there to be copied
 * exactly. Only ever shown; quoted to Claude, it goes through `oneLine`.
 */
export const codeLine = (value: unknown, max: number): string => {
  // Lines of code can't be put on one line and still be what was written: they
  // stay as words, with nothing to copy. A block of one line is a command.
  const words = asText(value)
    .replace(/(`+)([^`]*)\1/g, (whole, marks: string, code: string) => {
      if (!/[\r\n]/.test(code)) {
        return whole
      }
      const inner = (marks.length > 2 ? code.replace(/^[^\r\n]*/, '') : code).trim()

      return inner === '' || /[\r\n]/.test(inner) ? code : `\`${inner}\``
    })
    .replace(/[\r\n]+/g, ' ')
    .split(/(`[^`]+`)/)
    // The marks around each piece keep the space beside it, which `oneLine` trims.
    .map((piece, at) => (at % 2 === 1 ? piece.replace(UNSEEN, '') : oneLine(`|${piece}|`, piece.length + 2).slice(1, -1)))
    .join('')
    .trim()

  return cut(words, max)
}

const FENCE = /^\s*```/

/** Several lines of a model's text, only ever shown: line breaks and code kept, the rest as `oneLine`. */
export const prose = (value: unknown, max: number): string => {
  const lines: string[] = []
  let isCode = false

  for (const line of asText(value).split(/\r?\n/)) {
    if (FENCE.test(line)) {
      isCode = !isCode
      lines.push('```')
    } else if (isCode) {
      lines.push(line.replace(/\t/g, '    ').replace(UNSEEN, '').trimEnd())
    } else {
      const words = codeLine(line, max)

      // No more than one blank line together.
      if (words !== '' || lines.at(-1) !== '') {
        lines.push(words)
      }
    }
  }

  return cut(lines.join('\n').trim(), max)
}

/**
 * Text cut into what is read and what is there to be copied whole: a block
 * between lines of three backticks. One that is never closed is only text.
 */
export const blocksOf = (text: string): (string | { code: string })[] => {
  const parts: (string | { code: string })[] = []
  const add = (lines: string[]) => {
    const words = lines.join('\n').trim()

    if (words !== '') {
      parts.push(words)
    }
  }
  let lines: string[] = []
  let code: string[] | undefined

  for (const line of text.split('\n')) {
    if (!FENCE.test(line)) {
      ;(code ?? lines).push(line)
    } else if (code === undefined) {
      code = []
    } else {
      add(lines)
      lines = []

      if (code.join('').trim() !== '') {
        // No line break at the end: pasted in a terminal, that would run it.
        parts.push({ code: code.join('\n').replace(/^\n+|\s+$/g, '') })
      }

      code = undefined
    }
  }

  add(code === undefined ? lines : [...lines, '```', ...code])

  return parts
}

/** The most pieces one text offers to copy. */
const COPY_CAP = 6

/**
 * What stands in backticks and is worth a Copy button, each once: a command, a
 * path, a name with a mark in it. Not a plain word such as `main` or a
 * button's label, nor an address, which is a link.
 */
export const copiesIn = (text: string): string[] => [
  ...new Set(
    [...text.matchAll(/`([^`\n]+)`/g)]
      .map(found => (found[1] ?? '').trim())
      .filter(piece => /[^\p{L}\p{N}]/u.test(piece) && !/^https?:\/\/\S+$/i.test(piece)),
  ),
].slice(0, COPY_CAP)

export const count = (n: number, word: string): string =>
  `${n} ${word}${n === 1 ? '' : 's'}`

export const without = <T,>(map: Record<string, T>, id: string): Record<string, T> =>
  Object.fromEntries(Object.entries(map).filter(([key]) => key !== id))

export const withId = (ids: readonly string[], id: string): string[] =>
  ids.includes(id) ? [...ids] : [...ids, id]
