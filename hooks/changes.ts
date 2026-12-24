// Every change to the queue, one at a time, and who is told of it.

import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { fit } from './placement'
import { current, fitted } from './queue'
import { publish } from './sessions'
import { QUESTIONS_SHAPE } from './start'
import type { Question } from '../types'

// The session's state read or written here. Each file has to name its own.
const questions = atom({ plugin: 'cc-docket', key: 'questions' } as const, [], { shape: QUESTIONS_SHAPE })

/** What another mod streaming the queue waits on: a count of its changes, and who to wake at the next. */
export const changes: { revision: number; waiters: (() => void)[] } = { revision: 0, waiters: [] }

export async function updateQuestions(
  $: EngineInterface,
  change: (list: Question[]) => Question[],
): Promise<void> {
  await update($, questions, list => fitted(change(list.map(current))), {
    lasts: 'transcript',
  })
  // Other sessions count what waits here: tell them, without holding this up.
  void publish($)
  // An empty queue may shrink the pane, and a new question widen it again.
  void fit($)
  // Another mod streaming the queue sees the change.
  wakeDocket()
}

/**
 * Adds a question if the queue takes it as it stands now: several may be
 * queued at the same moment, each having looked before the others were in.
 * `problemWith` says why the queue as it is won't take it. Answers with that,
 * or nothing once it is added.
 */
export async function addQuestion(
  $: EngineInterface,
  asked: Question,
  problemWith: (list: readonly Question[]) => string | undefined,
): Promise<string | undefined> {
  let problem: string | undefined
  await updateQuestions($, list => {
    problem = problemWith(list)

    return problem === undefined ? [...list, asked] : list
  })

  return problem
}

let queueTurn: Promise<unknown> = Promise.resolve()

/**
 * Runs one change to the queue at a time. An answer is written, its group
 * looked at and the group taken in several steps; an answer from elsewhere, or
 * Claude closing the same question, must not fall between them. Nothing is
 * sent inside a turn, since a send can wait on Claude, and a turn never takes
 * another.
 *
 * Inside one, what a decision rests on is read by `questionsNow` and
 * `draftsNow`, never by a plain read: that answers as things stood when the
 * press or call began, which may be before the turn it waited for.
 */
export const inTurn = <T,>(work: () => Promise<T>): Promise<T> => {
  const mine = queueTurn.then(work, work)
  queueTurn = mine.catch(() => undefined)

  return mine
}

/** Something another mod can see has changed: wakes whoever streams the queue. */
export function wakeDocket(): void {
  changes.revision += 1
  const woken = changes.waiters
  changes.waiters = []
  woken.forEach(wake => wake())
}
