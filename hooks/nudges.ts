// Finding what a reply asks of the person that was never queued.



/** How many replies running a line must appear in before Claude is told. */
export const REPEATS = 3
/** At most this many lines are named in one note. */
export const REPEATS_NAMED = 3

/** Words that name something queued: q3, t6. */
const NAMES_ITEM = /\b[qt]\d+\b/i

/**
 * The list items and questions of a reply, each as its words alone, so that
 * the same point reads the same however it was marked up.
 */
export const pointsOf = (answer: string): string[] => {
  const points = answer
    .split(/\n/)
    .map(line => line.trim())
    .filter(line => /^([-*]|\d+\.)\s/.test(line) || line.endsWith('?'))
    .map(line =>
      line
        .replace(/^([-*]|\d+\.)\s+/, '')
        .replace(/[*_`]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase(),
    )
    // Short lines repeat by chance; a line naming a queued item is queued.
    .filter(line => line.length >= 25 && line.length <= 240 && !NAMES_ITEM.test(line))

  return [...new Set(points)].slice(0, 80)
}

/**
 * A reply that ends on a list addressed to the person ("Still yours:",
 * "Waiting on you") with nothing queued is the docket kept by hand in chat.
 * Answers the heading of such a list, or nothing.
 */
const ADDRESSED =
  /\b(still yours|yours to (do|decide|answer)|wait(s|ing) on you|need(s|ed)? from you|needs you\b|needs your|for you to (do|decide|answer|confirm)|your (call|decisions?|turn|move|input))\b/i

export const footListOf = (answer: string): string | undefined => {
  const lines = answer.split(/\n/).map(line => line.trim())
  const isItem = (line: string): boolean => /^([-*]|\d+\.)\s/.test(line)

  for (let at = lines.length - 1; at >= 0; at -= 1) {
    const line = lines[at] ?? ''
    const heading = line.replace(/^#+\s*/, '').replace(/[*_`]/g, '').replace(/:$/, '').trim()
    const under = lines.slice(at + 1).filter(later => later !== '')

    if (
      !isItem(line) &&
      heading.length <= 60 &&
      ADDRESSED.test(heading) &&
      under.slice(0, 2).some(isItem) &&
      // A list of what is already queued, each by its id, is no such list.
      under.filter(isItem).some(item => !NAMES_ITEM.test(item))
    ) {
      return heading
    }
  }

  return undefined
}

/**
 * The question a reply ends on, when nothing in it says it is queued: its last
 * line, whatever marks close it. One that names a queued item by its id is
 * about that item.
 */
export const closingQuestionOf = (answer: string): string | undefined => {
  const last = answer.trim().split(/\n/).pop()?.trim() ?? ''

  return /\?[*_)\]"'`\u201d\u2019\s]*$/.test(last) && !NAMES_ITEM.test(last) ? last : undefined
}

/** Said no more often than this, however many replies end that way. */
export const FOOT_GAP_MS = 10 * 60 * 1000
