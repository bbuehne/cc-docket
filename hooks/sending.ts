// Sending the person's words to Claude, and what happens when they don't arrive.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { inTurn, updateQuestions, wakeDocket } from './changes'
import { isTask, noted, outcomeOf } from './queue'
import { START } from './start'
import { capped, oneLine } from './text'
import type { Parcel, Past, Question, Said } from '../types'

// The session's state read or written here. Each file has to name its own.
const expanded = atom({ plugin: 'cc-docket', key: 'expanded' } as const, START.expanded)
const outbox = atom({ plugin: 'cc-docket', key: 'outbox' } as const, START.outbox)
const onItsWay = atom({ plugin: 'cc-docket', key: 'onItsWay' } as const, START.onItsWay)
const lastFailure = atom({ plugin: 'cc-docket', key: 'lastFailure' } as const, START.lastFailure)
const picked = atom({ plugin: 'cc-docket', key: 'picked' } as const, START.picked)
const seen = atom({ plugin: 'cc-docket', key: 'seen' } as const, START.seen)
const discussing = atom({ plugin: 'cc-docket', key: 'discussing' } as const, START.discussing)
const history = atom({ plugin: 'cc-docket', key: 'history' } as const, START.history)
const drafts = atom({ plugin: 'cc-docket', key: 'drafts' } as const, START.drafts)
const given = atom({ plugin: 'cc-docket', key: 'given' } as const, START.given)
const notes = atom({ plugin: 'cc-docket', key: 'notes' } as const, START.notes)
const tiers = atom({ plugin: 'cc-docket', key: 'tiers' } as const, START.tiers)

/**
 * Where an action was taken. From a press the prompt is submitted at once.
 * From a slash command it cannot be: the engine refuses a submit while the
 * command's own turn is held, whether it is made in the command's hook or on
 * a timer that fires before that turn ends. So there the message is put in an
 * outbox, and sent once the turn is over. From another mod (`outside`) it is
 * tried at once, and put in the outbox only if the engine holds it back.
 */
export type Via = 'press' | 'command' | 'outside'

/** The longest answer, and the longest note with a task, in characters. */
export const ANSWER_LENGTH = 4000
export const NOTE_LENGTH = 2000

/**
 * Where an answer was given, when not in this session's own pane: the place's
 * name, and what Claude must be told of it ("unsigned", "by shady").
 */
export type Origin = {
  name: string
  marks: readonly string[]
  /** The server's id of the answer, when it came from there. */
  response?: string
}

/** The marks as they stand before anything the answer says, or nothing. */
export const markOf = (origin: Origin | undefined): string =>
  origin === undefined || origin.marks.length === 0 ? '' : `[${origin.marks.join(', ')}] `

/** Words of several lines on one, with a bar where each ended: a vote on one file must not run into the next. */
export const inOneLine = (words: string): string =>
  oneLine(words.split(/[\r\n\u2028\u2029]+/).map(line => line.trim()).filter(Boolean).join(' | '), Infinity)

/**
 * The person's words with where they were given. The words are cut first and
 * the marks go in front, so no length of text can push a mark off the end.
 * What carries a mark is put on one line, so that it can't be laid out to
 * read as a second answer without one.
 */
export const withOrigin = (words: string, max: number, given: string, origin: Origin | undefined): string => {
  if (origin === undefined) {
    return capped(words.trim(), max)
  }

  const said = capped(origin.marks.length === 0 ? words.trim() : inOneLine(words), max)

  return `${markOf(origin)}${[said, `(${given} ${origin.name})`].filter(Boolean).join(' ')}`
}

/** A message without the person's words a second time, which only go back in a box. */
const lean = ({ typed: _typed, ...parcel }: Parcel): Parcel => parcel

/** And without what stood beside each question. */
const bare = (parcel: Parcel): Parcel => ({ ...lean(parcel), back: parcel.back.map(one => ({ ...one, context: '' })) })

/**
 * Adds a message to one of the two lists, by `put`, and answers whether it
 * could. A list is one stored value, which the engine refuses past 100,000
 * characters. When it is that full, every message in it gives up what is only
 * a help, so that there is room for all the answers themselves.
 */
async function kept(put: (cut: (parcel: Parcel) => Parcel) => Promise<unknown>): Promise<boolean> {
  for (const cut of [(parcel: Parcel) => parcel, lean, bare]) {
    try {
      await put(cut)

      return true
    } catch {
      // Too much: the next cut leaves less.
    }
  }

  return false
}

function keepInOutbox($: EngineInterface, parcel: Parcel): Promise<boolean> {
  return kept(cut => update($, outbox, list => [...list, parcel].map(cut), { lasts: 'transcript' }))
}

function keepOnItsWay($: EngineInterface, parcel: Parcel): Promise<boolean> {
  return kept(cut => update($, onItsWay, list => [...list, parcel].map(cut), { lasts: 'transcript' }))
}

/** Undoes what a message did, when it could not be sent, and says why. */
async function putBack(
  $: EngineInterface,
  parcel: Parcel,
  reason: string,
): Promise<void> {
  try {
    await inTurn(() => putBackNow($, parcel, reason))
  } catch {
    // Nowhere to put it: the message is kept instead, and goes with the
    // person's next prompt.
    $.ui.toast(
      (await keepInOutbox($, parcel))
        ? `Not delivered yet (${reason}). It goes with your next prompt.`
        : `Not delivered (${reason}), and it could not be kept: ${oneLine(parcel.text, 200)}`,
    )
  }
}

async function putBackNow(
  $: EngineInterface,
  parcel: Parcel,
  reason: string,
): Promise<void> {
  const names = parcel.back.map(one => one.id).join(', ')

  if (parcel.back.length > 0) {
    await updateQuestions($,
      list => [
        ...list,
        ...parcel.back.filter(one => !list.some(other => other.id === one.id)),
      ])
    await update($, drafts, map => ({ ...map, ...parcel.kept }), {
      lasts: 'transcript',
    })
    await update($, given, map => ({ ...map, ...parcel.given }), { lasts: 'transcript' })
    // The person's own words go back in the box they came from, unless they
    // have begun on others there. No room for them must not stop the rest.
    await update($, notes, map => ({
      ...parcel.typed,
      ...Object.fromEntries(Object.entries(map).filter(([, words]) => words !== '')),
    })).catch(() => undefined)
    await update(
      $,
      history,
      list => list.filter(one => !parcel.back.some(back => back.id === one.id)),
      { lasts: 'transcript' },
    )
    // Kept where it can be read: a toast is gone in seconds, and a question
    // that comes back with no reason looks like an answer that did nothing.
    await update($, lastFailure, () => `${names}: ${reason}`)
    $.ui.toast(`Answer to ${names} was not delivered (${reason}). Back in the queue.`)
  }

  const change = parcel.change

  if (change !== undefined) {
    const { was, to } = change
    // Undone only if it still stands: the person may have changed it again.
    await update(
      $,
      history,
      list => list.map(one => (one.id === was.id && one.outcome === outcomeOf(to) ? was : one)).sort((a, b) => b.at - a.at),
      { lasts: 'transcript' },
    )
    await update($, notes, map => (map[was.id] === undefined ? { ...map, ...parcel.typed } : map)).catch(() => undefined)
    await update($, lastFailure, () => `${was.id}: your changed answer, ${reason}`)
    $.ui.toast(`Your new answer to ${was.id} was not delivered (${reason}). The earlier one stands.`)
  }

  // The server is sent the record too, and it stands otherwise again.
  if (parcel.back.length > 0 || change !== undefined) {
    wakeDocket()
  }

  const unmark = parcel.unmark

  if (unmark !== undefined) {
    await update($, discussing, ids => ids.filter(one => one !== unmark), {
      lasts: 'transcript',
    })
    $.ui.toast(`"Let's discuss" for ${unmark} was not delivered (${reason}).`)
  }

  if (parcel.back.length === 0 && unmark === undefined && change === undefined) {
    $.ui.toast(`A message to Claude was not delivered (${reason}): ${oneLine(parcel.text, 120)}`)
  }
}

/** The engine's words for "not while this command's turn is held". */
const HELD = /command\.run hook|would wait on the turn/

/**
 * Submits one message. Only a refusal the engine states, or a send that
 * throws, undoes it: an answer with no `drop`, or no answer at all, is taken
 * as delivered, since putting back a question Claude has been answered on is
 * the worse mistake. Answers whether to try again later.
 */
export async function send($: EngineInterface, parcel: Parcel): Promise<'sent' | 'held' | 'failed'> {
  // While Claude is busy the engine holds the message in memory alone. It is
  // kept with the conversation until it is settled, so that closing Claude
  // Code at that moment doesn't lose it: see `recoverLost`. Failing to keep
  // it must not stop it being sent.
  if (!(await keepOnItsWay($, parcel))) {
    $.ui.toast('A lot is waiting for Claude to read. Keep Claude Code open until it has, or the last of it may be lost.')
  }

  try {
    return await submit($, parcel)
  } finally {
    await update($, onItsWay, list => list.filter(one => one.text !== parcel.text), { lasts: 'transcript' }).catch(() => undefined)
  }
}

/**
 * Puts back what was on its way when Claude Code closed and never reached
 * Claude. The conversation says which: a message that arrived is in it. If it
 * can't be read, they are left as they are for the next start.
 */
export async function recoverLost($: EngineInterface): Promise<void> {
  if ((await read($, onItsWay)).length === 0) {
    return
  }

  // Read before the conversation is, so that nothing sent meanwhile is among them.
  const left = await read($, onItsWay)
  const said = JSON.stringify(await $.session.messages())

  // Each is forgotten only once it is dealt with: stopped halfway, the next
  // start takes up the rest.
  for (const parcel of left) {
    if (!said.includes(JSON.stringify(parcel.text).slice(1, -1))) {
      await putBack($, parcel, 'Claude Code closed before Claude had it')
    }

    await update($, onItsWay, list => list.filter(one => one.text !== parcel.text), { lasts: 'transcript' })
  }
}

async function submit($: EngineInterface, parcel: Parcel): Promise<'sent' | 'held' | 'failed'> {
  try {
    const sent = await $.prompt.submit({ text: parcel.text, wait: false })
    const drop = sent?.drop

    if (typeof drop === 'string') {
      await putBack($, parcel, drop)

      return 'failed'
    }

    await update($, lastFailure, () => '')

    return 'sent'
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)

    if (HELD.test(message)) {
      return 'held'
    }

    await putBack($, parcel, `the send failed: ${message.slice(0, 200)}`)

    return 'failed'
  }
}

/**
 * Sends what is in the outbox. It may be called at any time and more than
 * once: a message is taken out as it is sent, so none is sent twice. They are
 * taken one at a time because a send can last as long as Claude is busy, and
 * the rest must still be kept if Claude Code closes meanwhile. What the engine
 * holds back goes in again for the next call.
 */
export async function flush($: EngineInterface): Promise<void> {
  const held: Parcel[] = []

  for (;;) {
    let next: Parcel | undefined
    await update(
      $,
      outbox,
      list => {
        next = list.find(one => !held.some(other => other.text === one.text))

        return next === undefined ? list : list.filter(one => one !== next)
      },
      { lasts: 'transcript' },
    )
    // Assigned in the callback, which the type checker doesn't follow.
    const parcel = next as Parcel | undefined

    if (parcel === undefined) {
      return
    }

    if ((await send($, parcel)) === 'held') {
      held.push(parcel)

      if (!(await keepInOutbox($, parcel))) {
        await putBack($, parcel, TOO_MUCH)
      }
    }
  }
}

/** When to try the outbox after a command, in milliseconds: soon, then less soon. */
const RETRIES = [300, 1500, 5000, 15000]

export function tryOutboxSoon($: EngineInterface): void {
  for (const ms of RETRIES) {
    $.clock.after(ms, () => {
      void flush($)
    })
  }
}

/** Why a message goes back when the outbox has no room for it. */
const TOO_MUCH = 'too much is already waiting to be sent'

/** Leaves a message to go when the turn is over. Answers whether it could: with no room, it is undone. */
async function putInOutbox($: EngineInterface, parcel: Parcel): Promise<boolean> {
  const isKept = await keepInOutbox($, parcel)

  if (!isKept) {
    await putBack($, parcel, TOO_MUCH)
  }

  tryOutboxSoon($)

  return isKept
}

/**
 * Sends a message now, or from a command leaves it to go when the turn is
 * over. False when it is already known not to go, and what it did is undone.
 * A press isn't waited for, so there a failure is told by a toast alone.
 */
export async function post(
  $: EngineInterface,
  parcel: Parcel,
  via: Via,
): Promise<boolean> {
  if (via === 'press') {
    // Not awaited: while Claude is in a long tool call the send resolves
    // late, past a press's ten seconds.
    void send($, parcel).then(outcome => (outcome === 'held' ? putInOutbox($, parcel) : undefined))

    return true
  }

  // From another mod: at once when the session can take it, else by the
  // outbox below. Another mod may call from inside any hook, a command's own
  // included, where a prompt is held back; that is when the outbox is needed.
  if (via === 'outside') {
    const outcome = await send($, parcel)

    if (outcome !== 'held') {
      return outcome === 'sent'
    }
  }

  return putInOutbox($, parcel)
}

/**
 * Takes questions off the queue, with everything kept about them, and answers
 * the ones that were still there, as they stood. It is the only way a question
 * leaves, and is called inside a turn (`inTurn`): of two presses, or a press
 * and an answer from a phone, one gets the question and the other nothing.
 *
 * `cursor` is left alone. It says which question a typed command last showed,
 * and a command must be able to tell that that one has gone.
 */
export async function takeQuestions(
  $: EngineInterface,
  ids: readonly string[],
  isFit: (question: Question) => boolean = () => true,
): Promise<Question[]> {
  let taken: Question[] = []
  await updateQuestions($, list => {
    taken = list.filter(one => ids.includes(one.id) && isFit(one))

    return list.filter(one => !taken.includes(one))
  })

  const gone = new Set(taken.map(one => one.id))

  if (gone.size === 0) {
    return []
  }

  // "Not delivered, and put back: q1" is over once q1 has gone.
  await update($, lastFailure, said => {
    const [ids = '', ...reason] = said.split(': ')
    const left = ids.split(', ').filter(id => !gone.has(id))

    return left.length === 0 ? '' : [left.join(', '), ...reason].join(': ')
  })

  const kept = <T,>(map: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(map).filter(([key]) => !gone.has(key)))
  await update($, picked, kept, { lasts: 'transcript' })
  await update($, tiers, map => Object.fromEntries(Object.entries(map).filter(([key]) => !(key.startsWith('closed:') && gone.has(key.slice(7))))), { lasts: 'transcript' })
  await update($, seen, ids => ids.filter(one => !gone.has(one)), { lasts: 'transcript' })
  await update($, discussing, ids => ids.filter(one => !gone.has(one)), { lasts: 'transcript' })
  await update($, drafts, kept, { lasts: 'transcript' })
  await update($, given, kept, { lasts: 'transcript' })
  await update($, expanded, open => (open !== null && gone.has(open) ? null : open))

  return taken
}

/** Tells the person that what they pressed had already gone. A command says so in its own reply. */
export function sayGone($: EngineInterface, id: string, via: Via): void {
  if (via === 'press') {
    $.ui.toast(`${id} was already answered or closed, so nothing was sent.`)
  }
}

export async function remember(
  $: EngineInterface,
  question: Question,
  kind: Past['kind'],
  outcome: string,
  { isRefused = false, said, response }: { isRefused?: boolean; said?: Said; response?: string } = {},
): Promise<void> {
  const at = await $.clock.now()
  await update(
    $,
    history,
    list => noted(list, {
      id: question.id,
      text: question.text,
      kind,
      outcome,
      at,
      ...(isRefused ? { isRefused } : {}),
      // Kept so that the person can answer it differently later.
      ...(isTask(question) || (kind !== 'answered' && kind !== 'dismissed')
        ? {}
        : {
            ...(question.options.length === 0 ? {} : { options: question.options }),
            ...(question.isMulti ? { isMulti: true as const } : {}),
            ...(question.agentId === undefined ? {} : { agentId: question.agentId }),
            ...(question.files === undefined ? { context: question.context } : {}),
            ...(said === undefined ? {} : { said: { ...said, text: outcomeOf(said.text) } }),
            ...(response === undefined ? {} : { response }),
          }),
    }),
    { lasts: 'transcript' },
  )
  // After the question has left the queue: the server is sent both.
  wakeDocket()
}
