// What a press in the pane does.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { acceptPicks, changeAnswer, respondTo } from './answers'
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
const changing = atom({ plugin: 'cc-docket', key: 'changing' } as const, START.changing)
const lastFailure = atom({ plugin: 'cc-docket', key: 'lastFailure' } as const, START.lastFailure)
const confirming = atom({ plugin: 'cc-docket', key: 'confirming' } as const, START.confirming)

/** How long a question that takes the top from one still waiting is guarded against a press meant for that one. */
const DISPLACED_GUARD_MS = 1500
/**
 * And one that moves up because the question before it was answered or closed:
 * long enough that the second press of a double-click, or a key held down,
 * doesn't answer a question nobody has read.
 */
const NEXT_GUARD_MS = 500
/** What is at the top of the pane, since when, and how long presses on it are held off from then. */
let leadShown = { id: '', at: 0, guard: 0 }

/** Keeps which question leads the pane, as it is drawn. */
export const noteLead = (id: string, at: number, unanswered: readonly Question[]): void => {
  if (id !== leadShown.id) {
    const before = leadShown.id
    leadShown = {
      id,
      at,
      guard: before === '' ? 0 : unanswered.some(one => one.id === before) ? DISPLACED_GUARD_MS : NEXT_GUARD_MS,
    }
  }
}

/**
 * Whether a press on a question's or a task's button comes too soon after it
 * took the top of the pane, and the buttons there with it, from under a hand
 * already on its way to the one before. The person is told if so.
 */
export async function isTooSoon($: EngineInterface, id: string): Promise<boolean> {
  if (leadShown.id !== id || leadShown.guard === 0 || (await $.clock.now()) - leadShown.at >= leadShown.guard) {
    return false
  }

  $.ui.toast(`${id} has only just come to the top, so that press was not sent. Press again if you meant it.`)

  return true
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
  if (!(await isTooSoon($, question.id))) {
    await respond($, question, answer)
  }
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

/**
 * Lists the questions of a group that would be answered with Claude's picks,
 * for a second press: the ones listed are the ones answered, and one asked
 * since is not among them. Without any, puts the list away.
 */
export async function listPicks($: EngineInterface, key: string, listed: readonly Question[]): Promise<void> {
  await update($, confirming, map =>
    listed.length === 0 ? without(map, key) : { ...map, [key]: listed.map(one => one.id).join(' ') })
}

/** The second press: each question listed is answered with what Claude would pick. */
export async function sendPicks($: EngineInterface, key: string, listed: readonly Question[]): Promise<void> {
  await listPicks($, key, [])
  await acceptPicks($, listed, 'press')
}

/** Opens an answered question to be answered differently, or with no id closes the one open. What was begun there is dropped. */
export async function openChange($: EngineInterface, id: string, was: string): Promise<void> {
  const begun = id === '' ? was : id
  await update($, notes, map => without(map, begun))
  await update($, picked, map => without(map, begun), { lasts: 'transcript' })
  await update($, changing, () => id)
  // With the earlier answer kept, a new one that failed is no longer worth a line.
  await update($, lastFailure, said => (said.startsWith(`${begun}: your changed answer`) ? '' : said))
}

/** Sends the new answer to a question already answered. */
export async function sendChange($: EngineInterface, id: string, answer: string): Promise<void> {
  const became = await changeAnswer($, id, answer, 'press')

  if (became === 'blank') {
    return
  }

  if (became === 'same') {
    $.ui.toast(`That is already your answer to ${id}, so nothing was sent.`)

    return
  }

  if (became === 'gone') {
    $.ui.toast(`${id} can no longer be changed here, so nothing was sent. Say it in the chat.`)
  }

  // Not delivered: the box stays open, with the person's words back in it.
  if (became !== 'back') {
    await openChange($, '', id)
  }
}

/** Not yet: the question is as it was before the first press. */
export async function keepAnswering($: EngineInterface, question: Question): Promise<void> {
  await update($, confirming, map => without(map, question.id))
}
