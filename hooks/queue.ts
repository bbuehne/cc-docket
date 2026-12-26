// The queue as it is kept: its limits, reading it, and what a question's fields
// come to. Changing it is in changes.ts.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { markOfText } from './instructions'
import { QUESTIONS_SHAPE, START } from './start'
import { capped, count, oneLine } from './text'
import type { Mode, Past, Priority, Question, Said } from '../types'

// The session's state read or written here. Each file has to name its own.
const questions = atom({ plugin: 'cc-docket', key: 'questions' } as const, [], { shape: QUESTIONS_SHAPE })
const drafts = atom({ plugin: 'cc-docket', key: 'drafts' } as const, START.drafts)

/** How long a step may be: room for a command to paste. */
export const STEP_LENGTH = 500
/** How many steps a task may list. */
export const STEP_CAP = 12

/** How many unanswered questions one subagent may have queued at a time. */
export const AGENT_CAP = 2

/** How many unanswered questions one group may hold: past this it is a form. */
export const GROUP_CAP = 5
/** How many decisions the record keeps. */
const HISTORY_CAP = 30

const MODES: readonly Mode[] = ['assume', 'wait', 'blocked']

export const PRIORITIES: readonly Priority[] = ['high', 'medium', 'low']
export const PRIORITY_NAME: Record<Priority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

export const asPriority = (value: unknown): Priority =>
  PRIORITIES.find(priority => priority === value) ?? 'medium'

/**
 * A question as this version stores it. Before 0.2.4 a question's priority was
 * stored as `heat`, and a session resumed from then still holds some.
 */
export const current = (stored: Question): Question => {
  if (PRIORITIES.includes(stored.priority)) {
    return stored
  }

  const { heat, ...rest } = stored as Question & { heat?: unknown }

  return { ...rest, priority: asPriority(heat) }
}

/**
 * The most the stored queue may come to, in characters. The engine refuses a
 * value over 100,000, and with it every later write. What waits on the person
 * is held to less when more is queued, so that a whole group whose send fails
 * can still be put back.
 */
const QUEUE_LIMIT = 95000
const OPEN_LIMIT = 75000

const sizeOf = (list: readonly Question[]): number => JSON.stringify(list).length

/**
 * The queue cut to what can be stored. Only what Claude moved on from gives
 * way, oldest first: its context, then the question itself. What waits on the
 * person is never dropped: `ask` and `task` refuse before it comes to that.
 */
export const fitted = (list: Question[]): Question[] => {
  const moved = list.filter(one => one.status === 'assumed').sort((a, b) => (a.askedAt ?? 0) - (b.askedAt ?? 0))
  let kept = list

  for (const old of moved) {
    if (sizeOf(kept) <= QUEUE_LIMIT) {
      return kept
    }

    kept = kept.map(one => (one.id === old.id ? { ...one, context: '' } : one))
  }

  for (const old of moved) {
    if (sizeOf(kept) <= QUEUE_LIMIT) {
      return kept
    }

    kept = kept.filter(one => one.id !== old.id)
  }

  return kept
}

/** Whether these can be queued beside everything that waits on the person. */
export const hasRoomFor = (list: readonly Question[], more: readonly Question[]): boolean =>
  sizeOf([...list.filter(one => one.status === 'open'), ...more]) <= OPEN_LIMIT

/**
 * Every read and write of the questions goes through these two, so none sees
 * the earlier form. A write is always kept with the conversation.
 */
export async function readQuestions($: EngineInterface): Promise<Question[]> {
  return (await read($, questions)).map(current)
}

/** The questions as they stand at this moment: an update is the one read that is never out of date. */
export async function questionsNow($: EngineInterface): Promise<Question[]> {
  return (await update($, questions, list => list, { lasts: 'transcript' })).map(current)
}

/** The answers held for their groups, as they stand at this moment. */
export function draftsNow($: EngineInterface): Promise<Record<string, string>> {
  return update($, drafts, map => map, { lasts: 'transcript' })
}

export const asMode = (value: unknown): Mode =>
  MODES.find(mode => mode === value) ?? 'assume'

export const modeOf = (question: Question): Mode => question.mode ?? 'assume'

/** Waiting on the person, and not set aside by them. */
export const isWaiting = (question: Question): boolean =>
  question.status === 'open' && question.isDeferred !== true

export const isBlocker = (question: Question): boolean =>
  isWaiting(question) && modeOf(question) === 'blocked'

/** Something only the person can do, and not a question to answer. */
export const isTask = (question: Question): boolean => question.kind === 'task'

export const stepsOf = (question: Question): string[] => question.steps ?? []

/** The step of a task the person is on, kept inside its steps. */
export const stepAtOf = (task: Question): number =>
  Math.max(0, Math.min(task.stepAt ?? 0, stepsOf(task).length - 1))

export const askerOf = (question: Question): string =>
  question.agentId === undefined
    ? ''
    : `${question.agentType ?? 'subagent'} ${question.agentId.slice(0, 8)}`

/**
 * Whether a key of the `tiers` value is about the priority tiers: a tier's own
 * name, or the mark of which tier was highest when the person set them.
 */
export const isTierKey = (key: string): boolean =>
  PRIORITIES.some(priority => priority === key) || key.startsWith('at:')

export const slug = (title: string): string =>
  title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/**
 * What a group's box and buttons are keyed by. Two groups must never share
 * one: the pane could not be drawn. A title the slug says in full keeps it;
 * any other (in other letters, or differing only in capitals or dashes) has a
 * mark of its own added.
 */
export const groupKey = (title: string): string => {
  const plain = slug(title)
  const said = plain.replace(/-/g, ' ')

  return title === `${said.slice(0, 1).toUpperCase()}${said.slice(1)}` ? plain : `${plain}-${markOfText(title)}`
}

/** The higher of two priorities. */
export const higher = (a: Priority, b: Priority): Priority =>
  PRIORITIES.indexOf(a) <= PRIORITIES.indexOf(b) ? a : b

/** An answer as the record keeps it. It is cut: thirty of full length would be more than the engine stores in one value. */
export const outcomeOf = (answer: string): string => capped(answer, 1000)

/** The most the options kept with the record may bring it to, in characters: they are a help, and the record comes first. */
const HISTORY_LIMIT = 80000

/** The record with one more decision at its head. Short of room, the oldest give up what the server shows, then their options. */
export const noted = (list: readonly Past[], entry: Past): Past[] => {
  const all = [{ ...entry, outcome: outcomeOf(entry.outcome) }, ...list.filter(one => one.id !== entry.id)].slice(0, HISTORY_CAP)

  for (let at = all.length - 1; at >= 0 && JSON.stringify(all).length > HISTORY_LIMIT; at -= 1) {
    const { context: _context, said: _said, ...rest } = all[at] as Past
    all[at] = rest
  }

  for (let at = all.length - 1; at >= 0 && JSON.stringify(all).length > HISTORY_LIMIT; at -= 1) {
    const { options: _options, ...rest } = all[at] as Past
    all[at] = rest
  }

  return all
}

/**
 * Whether the person can still answer it differently: a question they answered
 * or dismissed, that isn't in the queue again. One settled in chat is changed
 * there, and one Claude decided is corrected from the queue.
 */
export const isChangeable = (past: Past, all: readonly Question[]): boolean =>
  (past.kind === 'answered' || past.kind === 'dismissed') && past.id.startsWith('q') && !all.some(one => one.id === past.id)

/**
 * The questions of a group that can be answered together with what Claude
 * would pick: the ones the person hasn't begun to answer. One that is hard to
 * undo is left out, to be looked at by itself.
 */
export const pickable = (
  members: readonly Question[],
  held: Record<string, string>,
  typed: Record<string, string>,
  ticks: Record<string, readonly string[]>,
): Question[] =>
  members.filter(
    one =>
      isWaiting(one) &&
      !isTask(one) &&
      one.pick !== undefined &&
      one.isHardToUndo !== true &&
      held[one.id] === undefined &&
      (typed[one.id] ?? '').trim() === '' &&
      (ticks[one.id] ?? []).length === 0,
  )

/** An answer apart: the options at its head, and the person's own words after them. */
export const saidOf = (options: readonly string[], answer: string): Said => {
  const choices: string[] = []
  let text = answer.trim()

  for (;;) {
    const option = options.find(one => !choices.includes(one) && (text === one || text.startsWith(`${one}; `)))

    if (option === undefined) {
      return { choices, text }
    }

    choices.push(option)
    text = text.slice(option.length).replace(/^; /, '')
  }
}

/** What Claude would pick, where none of the options says it: it has a button of its own. */
export const ownPickOf = (question: Question): string | undefined =>
  question.status === 'open' && question.pick !== undefined && !question.options.includes(question.pick) ? question.pick : undefined

/** How many questions may wait at once, deferred ones included. */
export const OPEN_CAP = 40

/** Said when the queue has no room left for the words of another question: see `QUEUE_LIMIT`. */
export const FULL = 'What already waits on the user is as much text as the queue can hold.'

/**
 * Whether a subagent is reaching for a question that isn't its own. One left
 * behind by an agent that finished is open to whichever agent it reported to,
 * which is asked to settle it.
 */
export const isOthers = (agentId: string | undefined, question: Question): boolean =>
  agentId !== undefined && question.agentId !== agentId && question.orphan === undefined

export const notYours = (id: string): string =>
  `${id} is not yours to close: only the main conversation, or the agent that queued it, does that. Say in your report what you found.`

/** Told to Claude in place of closing a question the person has answered. */
export const heldAnswerNote = (question: Question, reply: string): string =>
  `The user has already answered ${question.id}: "${reply}". Use that answer. It is held${question.group === undefined ? '' : ` with its group "${question.group}"`} and arrives as a message once the rest of the group is answered or closed, so ${question.id} stays queued until then.`

/** How many options Claude may suggest. */
export const OPTIONS_CAP = 6

export const asOptions = (value: unknown, max = OPTIONS_CAP): string[] =>
  Array.isArray(value)
    ? [
        ...new Set(
          value.map(option => oneLine(option, 80)).filter(option => option !== ''),
        ),
      ].slice(0, max)
    : []

/**
 * Where a question stands among those of its priority: one Claude will not
 * guess comes before one it may, since something is being held for it.
 */
export const standing = (priority: Priority, isHeld: boolean): number =>
  PRIORITIES.indexOf(priority) * 2 + (isHeld ? 0 : 1)

/** Highest first, a question Claude will not guess ahead of its tier, then oldest first. */
export const byPriority = (list: readonly Question[]): Question[] => {
  // Questions ahead of things to do, as everywhere.
  const place = (one: Question): number =>
    (one.kind === 'task' ? PRIORITIES.length * 2 : 0) +
    standing(one.priority, modeOf(one) === 'wait')

  return [...list].sort((a, b) => place(a) - place(b))
}

/** "2 questions, 1 task waiting": how many of each kind a list holds. */
export const waitingWords = (list: readonly Question[]): string => {
  const tasks = list.filter(isTask).length
  const asked = list.length - tasks

  return `${[asked > 0 && count(asked, 'question'), tasks > 0 && count(tasks, 'task')]
    .filter(Boolean)
    .join(', ')} waiting`
}

/**
 * What waits, in the order it is dealt with. Questions first: what blocks
 * work, then by priority, a group taking the priority of its highest question.
 * Within a priority, what Claude will not guess comes first, and then the order
 * they were asked in. Things to do follow the questions, in the same order
 * among themselves.
 */
export const inQueueOrder = (all: readonly Question[]): Question[] => {
  const waiting = all.filter(isWaiting)
  const membersOf = (title: string) => waiting.filter(one => one.group === title)
  const priorityOf = (question: Question): Priority =>
    question.group === undefined
      ? question.priority
      : membersOf(question.group).reduce(
          (most, one) => higher(most, one.priority),
          question.priority,
        )
  const isPinned = (question: Question): boolean =>
    question.group === undefined
      ? isBlocker(question)
      : membersOf(question.group).some(isBlocker)
  const isHeld = (question: Question): boolean =>
    question.group === undefined
      ? modeOf(question) === 'wait'
      : membersOf(question.group).some(one => modeOf(one) === 'wait')
  // Every question comes before any task: see the pane's own order.
  const rank = (question: Question): number =>
    (isTask(question) ? PRIORITIES.length * 4 : 0) +
    (isPinned(question) ? 0 : PRIORITIES.length * 2) +
    standing(priorityOf(question), isHeld(question))

  return [...waiting].sort((a, b) => rank(a) - rank(b))
}
