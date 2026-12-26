// The queue as another mod or the server sees it, and what they may do with it:
// the `$.docket` interface.

import { atom, read } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { VERSION } from './version'
import { changeAnswer, deferQuestion, discussQuestion, dismissQuestion, respondTo, settleGroup } from './answers'
import { changes, inTurn } from './changes'
import { askerOf, inQueueOrder, isChangeable, isTask, modeOf, readQuestions } from './queue'
import { ANSWER_LENGTH, markOf, post, remember, takeQuestions } from './sending'
import type { Origin, Via } from './sending'
import { DIGEST, filesLine } from './files-words'
import { START } from './start'
import { finishTask, refuseTask } from './tasks'
import { oneLine } from './text'
import type {
  Docket,
  DocketItem,
  DocketQueue,
  DocketResult,
  DocketSession,
  Question,
} from '../types'

// The session's state read or written here. Each file has to name its own.
const seen = atom({ plugin: 'cc-docket', key: 'seen' } as const, START.seen)
const history = atom({ plugin: 'cc-docket', key: 'history' } as const, START.history)
const opensToMods = atom({ plugin: 'cc-docket', key: 'opensToMods' } as const, START.opensToMods)

const DOCKET_API = 1
/** Said first in the context, wherever the queue is shown outside the pane. */
const HARD_TO_UNDO = 'Hard to undo, so Claude waits for your answer.'
const SHUT = 'CC-Docket is not open to other mods. The person opens it with /docket mods on.'

/** Resolves at the next change, or when the reader stops. */
export const nextChange = (signal: AbortSignal | undefined): Promise<void> =>
  new Promise(resolve => {
    // Whichever comes first, a change or the reader's stop, undoes the other,
    // so a long-lived reader leaves no listener or waiter behind.
    const woken = () => {
      signal?.removeEventListener('abort', stopped)
      resolve()
    }
    const stopped = () => {
      changes.waiters = changes.waiters.filter(one => one !== woken)
      resolve()
    }
    changes.waiters.push(woken)
    signal?.addEventListener('abort', stopped, { once: true })
  })

/** Drops the keys left undefined, so an item carries only what it has. */
const definedOf = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, one]) => one !== undefined)) as T

const docketItemOf = (question: Question, held: { [id: string]: string }): DocketItem =>
  definedOf({
    id: question.id,
    kind: isTask(question) ? 'task' : 'question',
    title: question.text,
    // Named in the words too: an app that can't show files then still says there are some.
    // So is a choice that is hard to undo, for one that doesn't know that field.
    context: [
      question.isHardToUndo === true ? HARD_TO_UNDO : '',
      question.context,
      question.files === undefined ? '' : filesLine(question.files),
    ].filter(Boolean).join('\n\n'),
    options: isTask(question) ? [] : question.options,
    isMulti: question.isMulti,
    recommend: question.pick,
    because: question.why,
    isHardToUndo: question.isHardToUndo,
    priority: question.priority,
    ifUnanswered: modeOf(question),
    blocks: question.blocks,
    group: question.group,
    heldAnswer: held[question.id],
    askedAt: question.askedAt,
    status: question.status,
    assumption: question.status === 'assumed' ? question.assumption : undefined,
    isDeferred: question.isDeferred === true,
    steps: question.steps,
    check: question.check,
    files: question.files === undefined || question.files.bundle === ''
      ? undefined
      : {
          bundle: question.files.bundle,
          digest: DIGEST,
          ...(question.files.vote === undefined ? {} : { vote: question.files.vote }),
          ...(question.files.hasComments === true ? { comments: true as const } : {}),
          items: question.files.items.map(({ label, type, size, digest }) => ({ label, type, size, digest })),
        },
    askedBy: askerOf(question) === '' ? undefined : askerOf(question),
  } satisfies DocketItem)

/** The queue in the pane's order: what waits, then what was set aside, then what Claude moved on from. */
export const docketQueueOf = (
  all: readonly Question[],
  held: { [id: string]: string },
  session: DocketSession,
): DocketQueue => ({
  api: DOCKET_API,
  revision: changes.revision,
  session,
  items: docketItemsOf(all, held),
})

/** The queue in the pane's order: what waits, then what was set aside, then what Claude moved on from. */
export const docketItemsOf = (all: readonly Question[], held: { [id: string]: string }): DocketItem[] =>
  [
    ...inQueueOrder(all),
    ...all.filter(one => one.status === 'open' && one.isDeferred === true),
    ...all.filter(one => one.status === 'assumed'),
  ].map(question => docketItemOf(question, held))

type Readers = {
  isOpen: () => Promise<boolean>
  session: () => Promise<DocketSession>
  queue: () => Promise<DocketQueue>
}

/**
 * The interface as `engine.create` hands it out. The reads are answered here;
 * the writes by this mod's hooks on their events, which have the whole engine.
 * Should something above skip those hooks, a write is refused, not lost.
 */
export const docketOf = (readers: Readers): Docket => {
  const unhandled = async (): Promise<DocketResult> => ({
    isAccepted: false,
    reason: 'CC-Docket could not take this call here.',
  })

  return {
    about: async () => ({
      api: DOCKET_API,
      version: VERSION,
      isOpen: await readers.isOpen(),
      session: await readers.session(),
    }),
    items: async () => {
      if (!(await readers.isOpen())) {
        throw new Error(SHUT)
      }

      return readers.queue()
    },
    async *changes(_e: Record<string, never>, options?: { signal: AbortSignal }): AsyncGenerator<DocketQueue> {
      if (!(await readers.isOpen())) {
        throw new Error(SHUT)
      }

      const signal = options?.signal

      while (signal?.aborted !== true) {
        const seen = changes.revision

        // Shut while streaming: the stream ends.
        if (!(await readers.isOpen())) {
          return
        }

        yield await readers.queue()

        if (changes.revision === seen) {
          await nextChange(signal)
        }
      }
    },
    answer: unhandled,
    discuss: unhandled,
    finish: unhandled,
    defer: unhandled,
    send: unhandled,
  }
}

export const refusal = (reason: string): DocketResult => ({ isAccepted: false, reason })

/** Said when an answer was taken but Claude Code would not deliver it. */
export const undelivered = (what: string): string =>
  `${what} could not be delivered to Claude, and is back in the queue. Try again in a moment.`

/** An answer's parts as one reply: the options in the order Claude listed them, then the words. Or why it can't be one. */
const replyFrom = (
  item: { id: string; options: readonly string[]; isMulti: boolean },
  e: { choices?: string[]; text?: string },
): { reply: string } | { problem: string } => {
  const choices = Array.isArray(e.choices) ? e.choices.filter(one => typeof one === 'string') : []
  const unknown = choices.find(one => !item.options.includes(one))

  if (unknown !== undefined) {
    return { problem: `${item.id} has no option "${oneLine(unknown, 80)}".` }
  }

  if (new Set(choices).size > 1 && !item.isMulti) {
    return { problem: `${item.id} takes one option.` }
  }

  const text = typeof e.text === 'string' ? e.text.trim() : ''

  if (text.length > ANSWER_LENGTH) {
    return { problem: `An answer is at most ${ANSWER_LENGTH} characters.` }
  }

  const reply = [...item.options.filter(one => choices.includes(one)), text].filter(Boolean).join('; ')

  return reply === '' ? { problem: 'An answer needs an option or some words.' } : { reply }
}

/** Where an answer was given, as Claude and the pane are told it: a short name, cleaned. */
export const fromOf = (from: unknown): string => oneLine(from, 40) || 'another mod'

/** The item another mod names, if it may act on it, or why not. */
/** Which way a request came in: another mod, or the person's server. Each has its own setting. */
type Door = 'mods' | 'server'

async function itemFor($: EngineInterface, id: unknown, door: Door = 'mods'): Promise<Question | string> {
  if (door === 'mods' && !(await read($, opensToMods))) {
    return SHUT
  }

  const name = typeof id === 'string' ? id : ''
  const found = (await readQuestions($)).find(one => one.id === name)

  if (found !== undefined) {
    return found
  }

  return goneText($, name)
}

/** Why an item can't be acted on: it left the queue, and how, or it never was in it. */
export async function goneText($: EngineInterface, name: string): Promise<string> {
  const past = (await read($, history)).find(one => one.id === name)

  return past === undefined
    ? `There is no item ${name === '' ? '(no id given)' : name}.`
    : `${name} is no longer queued: it was ${past.kind}.`
}

/**
 * How what another mod sends travels: at once when the session can take a
 * prompt, and through the outbox, as a typed command's answer does, when it
 * can't (another mod may call from inside any hook, a command's own included).
 */
export const EXTERNAL: Via = 'outside'

export async function docketAnswer(
  $: EngineInterface,
  e: { id: string; choices?: string[]; text?: string; from: string; asCorrection?: boolean },
  door: Door = 'mods',
  marks: readonly string[] = [],
  response?: string,
): Promise<DocketResult> {
  const found = await itemFor($, e.id, door)

  if (typeof found === 'string') {
    return refusal(found)
  }

  if (isTask(found)) {
    return refusal(`${found.id} is a task: say it is done, or cannot be, with finish.`)
  }

  // As in the pane: Claude may have built on its guess, so the person sees
  // what it went with before an answer goes as a correction.
  if (found.status === 'assumed' && e.asCorrection !== true) {
    return refusal(
      `${found.id} is one Claude moved on from: it went ahead with "${oneLine(found.assumption, 200)}" and may have built on it. Show the person, and send it again with asCorrection: true if they mean it as a correction.`,
    )
  }

  const read = replyFrom(found, e)

  if ('problem' in read) {
    return refusal(read.problem)
  }

  const done = await respondTo($, found, read.reply, EXTERNAL, { name: fromOf(e.from), marks, response })

  return done.isBlank
    ? refusal('An answer needs an option or some words.')
    : done.isGone
      ? refusal(await goneText($, found.id))
      : done.isBack
        ? refusal(undelivered(found.id))
        : { isAccepted: true, outcome: done.isHeld ? 'held' : 'sent' }
}

/**
 * Gives a new answer to a question already answered or dismissed. Only from
 * the person's server: other mods have no such call.
 */
export async function docketChange(
  $: EngineInterface,
  e: { id: string; choices?: string[]; text?: string; from: string },
  marks: readonly string[],
  response: string,
): Promise<DocketResult> {
  const past = (await read($, history)).find(one => one.id === e.id)

  if (past === undefined || !isChangeable(past, await readQuestions($))) {
    return refusal(`${e.id} has no answer that can be changed now.`)
  }

  const given = replyFrom({ id: past.id, options: past.options ?? [], isMulti: past.isMulti === true }, e)

  if ('problem' in given) {
    return refusal(given.problem)
  }

  const became = await changeAnswer($, past.id, given.reply, EXTERNAL, { name: fromOf(e.from), marks, response })

  return became === 'sent'
    ? { isAccepted: true, outcome: 'sent' }
    : refusal(
        became === 'back'
          ? `The new answer to ${past.id} could not be delivered to Claude, so the earlier one stands. Try again in a moment.`
          : became === 'same'
            ? `${past.id} has that answer already.`
            : `${past.id} has no answer that can be changed now.`,
      )
}

/** Dismisses a question that waits: the person won't answer it. Only from the person's server, as a change is. */
export async function docketDecline(
  $: EngineInterface,
  e: { id: string; from: string },
  marks: readonly string[],
  response: string,
): Promise<DocketResult> {
  const found = await itemFor($, e.id, 'server')

  if (typeof found === 'string') {
    return refusal(found)
  }

  if (isTask(found)) {
    return refusal(`${found.id} is a task: say it cannot be done, with finish.`)
  }

  if (found.status !== 'open') {
    return refusal(`${found.id} is one Claude moved on from: keep what it went with, or answer it.`)
  }

  return (await dismissQuestion($, found, EXTERNAL, { name: fromOf(e.from), marks, response }))
    ? { isAccepted: true, outcome: 'cleared' }
    : refusal(await goneText($, found.id))
}

export async function docketDiscuss(
  $: EngineInterface,
  e: { id: string; from: string },
  door: Door = 'mods',
  marks: readonly string[] = [],
): Promise<DocketResult> {
  const found = await itemFor($, e.id, door)

  if (typeof found === 'string') {
    return refusal(found)
  }

  await discussQuestion($, found, EXTERNAL, { name: fromOf(e.from), marks })

  return { isAccepted: true, outcome: 'discussing' }
}

export async function docketFinish(
  $: EngineInterface,
  e: { id: string; isDone: boolean; note?: string; from: string },
  door: Door = 'mods',
  marks: readonly string[] = [],
): Promise<DocketResult> {
  const found = await itemFor($, e.id, door)

  if (typeof found === 'string') {
    return refusal(found)
  }

  if (!isTask(found)) {
    return refusal(`${found.id} is a question: answer it with answer.`)
  }

  const note = typeof e.note === 'string' ? e.note : ''
  const origin: Origin = { name: fromOf(e.from), marks }
  const became = e.isDone === true
    ? await finishTask($, found, note, EXTERNAL, origin)
    : await refuseTask($, found, note, EXTERNAL, origin)

  return became === 'sent'
    ? { isAccepted: true, outcome: 'sent' }
    : refusal(became === 'back' ? undelivered(found.id) : await goneText($, found.id))
}

export async function docketDefer(
  $: EngineInterface,
  e: { id: string; isDeferred: boolean; from: string },
  door: Door = 'mods',
  marks: readonly string[] = [],
): Promise<DocketResult> {
  const found = await itemFor($, e.id, door)

  if (typeof found === 'string') {
    return refusal(found)
  }

  if (found.status !== 'open') {
    return refusal(`${found.id} is one Claude moved on from: answer it, or leave it.`)
  }

  const isDeferred = e.isDeferred === true
  const isSet = await deferQuestion($, found, isDeferred, EXTERNAL, { name: fromOf(e.from), marks })

  return isSet
    ? { isAccepted: true, outcome: isDeferred ? 'deferred' : 'returned' }
    : refusal(`${found.id} no longer waits for an answer.`)
}

/**
 * Keeps what Claude went with on a question it moved on from: the person
 * accepts the guess. The question leaves the queue everywhere, and Claude is
 * told in a line that its guess stands. Only for a moved-on question.
 */
export async function docketKeep(
  $: EngineInterface,
  e: { id: string; from: string },
  door: Door = 'mods',
  marks: readonly string[] = [],
): Promise<DocketResult> {
  const found = await itemFor($, e.id, door)

  if (typeof found === 'string') {
    return refusal(found)
  }

  if (isTask(found) || found.status !== 'assumed') {
    return refusal(`${found.id} isn't one Claude moved on from, so there is no guess to keep.`)
  }

  const [taken] = await inTurn(() => takeQuestions($, [found.id], one => one.status === 'assumed'))

  if (taken === undefined) {
    return refusal(await goneText($, found.id))
  }

  const origin: Origin = { name: fromOf(e.from), marks }
  await remember($, taken, 'settled', `${markOf(origin)}Kept what Claude went with (in ${origin.name})`)
  await post($, {
    text: `[CC-Docket] ${markOf(origin)}${taken.id} ("${oneLine(taken.text, 120)}"): the person keeps what you went with, "${oneLine(taken.assumption, 200)}" (in ${origin.name}). Nothing to change.`,
    back: [],
    kept: {},
  }, EXTERNAL)

  return { isAccepted: true, outcome: 'cleared' }
}

export async function docketSend(
  $: EngineInterface,
  e: { group: string; from: string },
  door: Door = 'mods',
  marks: readonly string[] = [],
): Promise<DocketResult> {
  if (door === 'mods' && !(await read($, opensToMods))) {
    return refusal(SHUT)
  }

  const title = typeof e.group === 'string' ? e.group : ''
  const isThere = (await readQuestions($)).some(one => one.status === 'open' && one.group === title)

  if (!isThere) {
    return refusal(`There is no group "${oneLine(title, 80)}" waiting.`)
  }

  const sent = await settleGroup($, title, true, EXTERNAL, { name: fromOf(e.from), marks })

  return sent === 0
    ? refusal(`Nothing in the group "${oneLine(title, 80)}" is answered yet.`)
    : sent === 'back'
      ? refusal(undelivered(`The group "${oneLine(title, 80)}"`))
      : { isAccepted: true, outcome: 'sent' }
}
