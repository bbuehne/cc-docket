// An item as the server is sent it, and whether an answer was given to its words.
//
// A device signs, with its answer, a digest of the item as it showed it. Only
// what CC-Docket itself sent is compared with that, never anything the server
// gives back: the server is what this guards against.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { sha256 } from '../vendor/p256'
import { SERVER_TITLE, forServer } from './connection'
import { docketItemsOf } from '../mods'
import { isChangeable, readQuestions } from '../queue'
import { START } from '../start'
import { oneLine } from '../text'
import type { DecidedIn, ItemIn } from '../../types/docket-server'
import type { DocketItem, Past, Question } from '../../types'

// The session's state read or written here. Each file has to name its own.
const history = atom({ plugin: 'cc-docket', key: 'history' } as const, START.history)
const serverWords = atom({ plugin: 'cc-docket', key: 'serverWords' } as const, START.serverWords)

/**
 * One item as the server keeps it. `content` is what an answer depends on: a
 * change there counts the item's revision up, so an answer made against the
 * old text is held for the person. `meta` is everything else.
 */
export const serverItemOf = (item: DocketItem): ItemIn => ({
  id: item.id,
  kind: item.kind,
  title: forServer(oneLine(item.title, SERVER_TITLE), SERVER_TITLE) || item.id,
  status: item.status,
  // Fields left undefined are dropped on the way: what goes is plain JSON.
  content: forServer({ context: item.context, options: item.options, isMulti: item.isMulti, steps: item.steps, check: item.check, files: item.files }) as ItemIn['content'],
  meta: forServer({
    priority: item.priority,
    ifUnanswered: item.ifUnanswered,
    blocks: item.blocks,
    group: item.group,
    heldAnswer: item.heldAnswer,
    askedAt: item.askedAt,
    assumption: item.assumption,
    isDeferred: item.isDeferred,
    recommend: item.recommend,
    because: item.because,
    askedBy: item.askedBy,
  }) as ItemIn['meta'],
})

/**
 * What the person has decided and can still change, newest first, as the
 * server keeps it. The answer is part of `content`, so a change made against
 * an answer that has changed since is caught.
 */
export const decidedOf = (list: readonly Past[], questions: readonly Question[]): DecidedIn[] =>
  list
    .filter(one => isChangeable(one, questions) && one.context !== undefined && (one.kind === 'dismissed' || one.said !== undefined))
    .slice(0, SERVER_DECIDED)
    .map(one => ({
      id: one.id,
      kind: 'question',
      title: forServer(oneLine(one.text, SERVER_TITLE), SERVER_TITLE) || one.id,
      content: forServer({
        context: one.context,
        options: one.options ?? [],
        isMulti: one.isMulti === true,
        how: one.kind,
        answer: one.kind === 'dismissed' ? undefined : one.said,
      }) as DecidedIn['content'],
      decidedAt: Math.floor(one.at / 1000),
      fromResponse: one.response ?? null,
    }))

/** The most decisions one send may carry (`QueueIn.decided`, `maxItems`). */
const SERVER_DECIDED = 30

/** What a decision's words are remembered under: no item's id has a colon. */
export const decidedKey = (id: string): string => `decided:${id}`

/** How many versions of an item's words are remembered, and of how many items. */
const VERSIONS = 3
const ITEMS = 200

/**
 * JSON in its one canonical form (RFC 8785), as the server and every device
 * make it. Written out by hand: an object lists keys such as "10" and "9"
 * first and as numbers, whatever order they were added in.
 */
export const canonical = (value: unknown): string => {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`
  }

  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>
    // A field left undefined is dropped, as it is when the item is sent.
    const names = Object.keys(record).filter(name => record[name] !== undefined).sort()

    return `{${names.map(name => `${JSON.stringify(name)}:${canonical(record[name])}`).join(',')}}`
  }

  return JSON.stringify(value)
}

/** The digest of an item's words, as a device signs it: its kind, title and content, and nothing of `meta`. */
export const wordsDigest = (item: { kind: string; title: string; content?: ItemIn['content'] | DecidedIn['content'] }): string =>
  [...sha256(new TextEncoder().encode(canonical({ kind: item.kind, title: item.title, content: item.content ?? {} })))]
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('')

/** Remembers the words of the items about to be sent. */
export async function noteWords($: EngineInterface, items: readonly ItemIn[], decided: readonly DecidedIn[] = []): Promise<void> {
  const known = await read($, serverWords)
  const all = [
    ...items.map(item => ({ id: item.id, digest: wordsDigest(item) })),
    ...decided.map(one => ({ id: decidedKey(one.id), digest: wordsDigest(one) })),
  ]
  const news = all.filter(one => known[one.id]?.at(-1) !== one.digest)

  if (news.length === 0) {
    return
  }

  await update($, serverWords, kept => {
    const next = Object.entries(kept).filter(([id]) => !news.some(one => one.id === id))

    for (const { id, digest } of news) {
      next.push([id, [...(kept[id] ?? []).filter(one => one !== digest), digest].slice(-VERSIONS)])
    }

    return Object.fromEntries(next.slice(-ITEMS))
  }, { lasts: 'transcript' })
}

/**
 * What an answer's signed digest says of the words it was given to: `same` as
 * the item's now, `changed` since, `other` than any CC-Docket sent, or
 * `unknown` when nothing is remembered of an item that has gone.
 */
export async function wordsShown($: EngineInterface, id: string, digest: string): Promise<Shown> {
  const question = (await readQuestions($)).find(one => one.id === id)

  return judged($, id, digest, question === undefined ? undefined : docketItemsOf([question], {}).map(one => wordsDigest(serverItemOf(one)))[0])
}

/** The same of a change's digest, which covers the decision it is to replace. */
export async function decisionShown($: EngineInterface, id: string, digest: string): Promise<Shown> {
  const one = decidedOf(await read($, history), await readQuestions($)).find(decided => decided.id === id)

  return judged($, decidedKey(id), digest, one === undefined ? undefined : wordsDigest(one))
}

export type Shown = 'same' | 'changed' | 'other' | 'unknown'

/** `now` is the digest of the words as they are now, or nothing when they have gone. */
async function judged($: EngineInterface, id: string, digest: string, now: string | undefined): Promise<Shown> {
  if (now === digest) {
    return 'same'
  }

  const sent = (await read($, serverWords))[id] ?? []

  if (sent.includes(digest)) {
    // Gone from the queue, it can't have changed: what follows says it came too late.
    return now === undefined ? 'same' : 'changed'
  }

  return now === undefined && sent.length === 0 ? 'unknown' : 'other'
}
