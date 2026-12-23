// What a press in the pane does.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { respondTo } from './answers'
import { inTurn } from './changes'
import type { View } from './pane-view'
import { takeQuestions } from './sending'
import { START } from './start'
import { without } from './text'
import type { Question } from '../types'

// The session's state read or written here. Each file has to name its own.
const expanded = atom({ plugin: 'cc-docket', key: 'expanded' } as const, START.expanded)
const picked = atom({ plugin: 'cc-docket', key: 'picked' } as const, START.picked)
const seen = atom({ plugin: 'cc-docket', key: 'seen' } as const, START.seen)
const notes = atom({ plugin: 'cc-docket', key: 'notes' } as const, START.notes)
const confirming = atom({ plugin: 'cc-docket', key: 'confirming' } as const, START.confirming)

/** How long a question that takes the top from another is guarded against a press meant for the other. */
const LEAD_GUARD_MS = 1500
/** The question at the top of the pane, since when, and whether it took the place of one still waiting. */
let leadShown = { id: '', at: 0, hasDisplaced: false }

/** Keeps which question leads the pane, as it is drawn. */
export const noteLead = (id: string, at: number, unanswered: readonly Question[]): void => {
  if (id !== leadShown.id) {
    leadShown = { id, at, hasDisplaced: unanswered.some(one => one.id === leadShown.id) }
  }
}

/**
 * Opens a question's row, or closes the one open. Expanding a question is
 * what marks it seen: its "new" mark goes, and the row above the prompt stops
 * counting it as new.
 */
export async function expand($: EngineInterface, id: string, isOpen: boolean): Promise<void> {
  await update($, expanded, () => (isOpen ? null : id))
  await update($, seen, ids => (ids.includes(id) ? ids : [...ids, id]), {
    lasts: 'transcript',
  })
}

/** Clears what Claude moved on from: only the ones on show when it was pressed, which its label counted. */
export async function clearAssumed($: EngineInterface, v: View): Promise<void> {
  await inTurn(() => takeQuestions($, v.assumed.map(one => one.id), one => one.status === 'assumed'))
}

/** Ticks or unticks one option of a question that takes several. */
export async function toggle($: EngineInterface, id: string, option: string): Promise<void> {
  await update(
    $,
    picked,
    map => {
      const ticked = map[id] ?? []

      return {
        ...map,
        [id]: ticked.includes(option)
          ? ticked.filter(one => one !== option)
          : [...ticked, option],
      }
    },
    { lasts: 'transcript' },
  )
}

/**
 * Sends an answer from an option or "Send picks". What is in the question's
 * box goes with it, as a note after the choice: "Yes; only for staging".
 */
export async function respondByButton($: EngineInterface, question: Question, answer: string): Promise<void> {
  // A blocker that arrives takes the top, and its buttons and number keys
  // with it, from under a hand already on its way to the one before.
  if (
    leadShown.id === question.id &&
    leadShown.hasDisplaced &&
    (await $.clock.now()) - leadShown.at < LEAD_GUARD_MS
  ) {
    $.ui.toast(`${question.id} has only just come to the top, so that press was not sent. Press again if you meant it.`)

    return
  }

  await respond($, question, answer)
}

/**
 * Sends an answer. One to a question Claude moved on from waits for a second
 * press: Claude may have built more on its guess, so the person sees what it
 * went with before the answer goes as a correction.
 */
export async function respond($: EngineInterface, question: Question, answer: string): Promise<void> {
  if (question.status === 'assumed' && answer.trim() !== '') {
    await update($, confirming, map => ({ ...map, [question.id]: answer }))

    return
  }

  await update($, notes, map => without(map, question.id))

  await respondTo($, question, answer, 'press')
}

/** The second press: the answer goes as a correction. */
export async function sendCorrection($: EngineInterface, v: View, question: Question): Promise<void> {
  const answer = v.asking[question.id]

  if (answer === undefined) {
    return
  }

  await update($, confirming, map => without(map, question.id))
  await update($, notes, map => without(map, question.id))
  await respondTo($, question, answer, 'press')
}

/** Not yet: the question is as it was before the first press. */
export async function keepAnswering($: EngineInterface, question: Question): Promise<void> {
  await update($, confirming, map => without(map, question.id))
}
