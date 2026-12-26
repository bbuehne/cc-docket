// What the pane shows, worked out before any of it is drawn.

import { atom, read } from 'claude-code'
import type { Color, EngineInterface, RenderInput } from 'claude-code'
import { noteLead } from './pane-actions'
import { PRIORITY_NAME, askerOf, higher, isBlocker, isTask, isWaiting, modeOf, readQuestions, standing } from './queue'
import { enlarged } from './settings'
import type { Step } from './settings'
import { chosenLabel } from './settings-table'
import { START } from './start'
import { ago, clockOf, count, oneLine } from './text'
import { wordsFor } from './words'
import type { Priority, Question } from '../types'

// The session's state read or written here. Each file has to name its own.
const expanded = atom({ plugin: 'cc-docket', key: 'expanded' } as const, START.expanded)
const lastFailure = atom({ plugin: 'cc-docket', key: 'lastFailure' } as const, START.lastFailure)
const counter = atom({ plugin: 'cc-docket', key: 'counter' } as const, START.counter)
const picked = atom({ plugin: 'cc-docket', key: 'picked' } as const, START.picked)
const seen = atom({ plugin: 'cc-docket', key: 'seen' } as const, START.seen)
const discussing = atom({ plugin: 'cc-docket', key: 'discussing' } as const, START.discussing)
const history = atom({ plugin: 'cc-docket', key: 'history' } as const, START.history)
const tick = atom({ plugin: 'cc-docket', key: 'tick' } as const, START.tick)
const elsewhere = atom({ plugin: 'cc-docket', key: 'elsewhere' } as const, START.elsewhere)
const walking = atom({ plugin: 'cc-docket', key: 'walking' } as const, START.walking)
const textSize = atom({ plugin: 'cc-docket', key: 'textSize' } as const, START.textSize)
const hasKeys = atom({ plugin: 'cc-docket', key: 'hasKeys' } as const, START.hasKeys)
const drafts = atom({ plugin: 'cc-docket', key: 'drafts' } as const, START.drafts)
const isOff = atom({ plugin: 'cc-docket', key: 'isOff' } as const, START.isOff)
const notes = atom({ plugin: 'cc-docket', key: 'notes' } as const, START.notes)
const confirming = atom({ plugin: 'cc-docket', key: 'confirming' } as const, START.confirming)
const changing = atom({ plugin: 'cc-docket', key: 'changing' } as const, START.changing)
const openStep = atom({ plugin: 'cc-docket', key: 'openStep' } as const, START.openStep)
const isSettingsOpen = atom({ plugin: 'cc-docket', key: 'isSettingsOpen' } as const, START.isSettingsOpen)
const uploads = atom({ plugin: 'cc-docket', key: 'uploads' } as const, START.uploads)
const tiers = atom({ plugin: 'cc-docket', key: 'tiers' } as const, START.tiers)

/** Pane widths, in character columns, where the layout changes. */
const NARROW = 56
const WIDE = 110

export const PRIORITY_COLOR: Record<Priority, Color> = {
  high: 'error',
  medium: 'warning',
  low: 'suggestion',
}

/** A word beside a question saying what state it is in, in its colour. */
type Mark = { text: string; color: Color }

/** One drawing's view of the queue. What draws the pane reads from this and not from the session's state. */
export type View = Awaited<ReturnType<typeof readView>>

/** Reads the session's state for one drawing. A change to anything read here draws the pane again. */
export async function readView($: EngineInterface, e: RenderInput<'Pane'>) {
  const ui = $.ui.resolve(e)
  const big = await read($, textSize)
  const z = (step: Step = 'body') => enlarged(step, big)
  const { linked, copies, written } = wordsFor($, e, big)
  const all = await readQuestions($)
  const open = await read($, expanded)
  const ticks = await read($, picked)
  const looked = await read($, seen)
  const byHand = await read($, tiers)
  const talking = await read($, discussing)
  const held = await read($, drafts)
  const past = await read($, history)
  const readiness = await chosenLabel($, 'level')
  const isOpenSettings = await read($, isSettingsOpen)
  const wholeStep = await read($, openStep)
  const typed = await read($, notes)
  const asking = await read($, confirming)
  const beingChanged = await read($, changing)
  const keyed = await read($, hasKeys)
  const walk = await read($, walking)
  const failure = await read($, lastFailure)
  const sending = await read($, uploads)
  const asked = await read($, counter)
  const clock = await $.clock.now()
  // Read so that the minute's write redraws this.
  await read($, tick)

  // The pane says how wide it is in character columns, and the layout
  // follows: one column when narrow, tiles when there is room for them, two
  // columns when wide. As a widget it is a glance and nothing else.
  const columns = e.props.bodyColumns
  // Space above a section, beyond the row between any two parts. A terminal's
  // row is a whole line of text, so one is enough there.
  const sectionGap = e.surface === 'terminal' ? 0 : 1
  const width: 'narrow' | 'medium' | 'wide' =
    columns < NARROW ? 'narrow' : columns < WIDE ? 'medium' : 'wide'

  const off = await read($, isOff)
  const others = await read($, elsewhere)
  const unanswered = all.filter(isWaiting)
  const deferred = all.filter(
    one => one.status === 'open' && one.isDeferred === true,
  )
  // A group sits where its highest question would, and is pinned with the
  // blockers when any question in it blocks work.
  const membersOf = (title: string): Question[] =>
    unanswered.filter(one => one.group === title)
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
  // Within a tier, what Claude will not guess is listed first.
  const isHeld = (question: Question): boolean =>
    question.group === undefined
      ? modeOf(question) === 'wait'
      : membersOf(question.group).some(one => modeOf(one) === 'wait')
  const inOrder = (list: readonly Question[]): Question[] =>
    [...list].sort(
      (a, b) =>
        standing(priorityOf(a), isHeld(a)) - standing(priorityOf(b), isHeld(b)),
    )
  // Questions come before things to do, everywhere: a question is answered
  // in a moment, and a task takes the person away for a while.
  const posed = unanswered.filter(one => !isTask(one))
  const pinned = inOrder(posed.filter(isPinned))
  const queued = inOrder(posed.filter(one => !isPinned(one)))
  // Among the things to do, those Claude has stopped on come first.
  const tasks = [
    ...inOrder(unanswered.filter(one => isTask(one) && isPinned(one))),
    ...inOrder(unanswered.filter(one => isTask(one) && !isPinned(one))),
  ]
  // The one drawn large and already open: the first blocking question, or
  // with none the highest question waiting. A task leads only when no
  // question waits. A group is never the hero; it leads its own section.
  const first = pinned[0] ?? queued[0] ?? tasks[0]
  const hero = first?.group === undefined ? first : undefined

  noteLead(hero?.id ?? '', clock, unanswered)

  const blockers = pinned.filter(one => one !== hero)
  const waiting = queued.filter(one => one !== hero)
  const todo = tasks.filter(one => one !== hero)
  const assumed = all.filter(one => one.status === 'assumed')
  const mine = assumed.filter(one => one.agentId === undefined)
  const agents = [...new Set(assumed.flatMap(one => one.agentId ?? []))]
  const blocking = unanswered.filter(isBlocker).length
  const pending = unanswered.length - blocking
  // Only the highest tier with questions in its list is open. What the
  // person opens or closes by hand holds while that tier stays the highest,
  // and until a new question arrives: after either, the default again.
  const lead = waiting[0]
  const highest = lead === undefined ? undefined : priorityOf(lead)
  const isByHand = byHand[`at:${highest}`] === true
  const isTierOpen = (priority: Priority): boolean =>
    (isByHand ? byHand[priority] : undefined) ?? priority === highest

  // What was typed in a question's box goes after what was picked.
  const withNote = (question: Question, choice: string[]) =>
    [...choice, (typed[question.id] ?? '').trim()].filter(Boolean).join('; ')

  // A multi-select answer is the ticked options in the order Claude listed
  // them, with anything typed added last.
  const chosen = (question: Question): string[] =>
    question.options.filter(option =>
      (ticks[question.id] ?? []).includes(option),
    )

  // What one question is, in a few plain words: its colour and the marks
  // that go beside it. Colour is in the text, never behind it.
  const tintOf = (question: Question): Color =>
    question.status === 'assumed' || question.isDeferred === true
      ? 'inactive'
      : isBlocker(question)
        ? 'error'
        : PRIORITY_COLOR[priorityOf(question)]
  // A row is one line, so it leaves out the mark a card has room for.
  const marksOf = (question: Question, isCard = true): Mark[] => {
    const isAssumed = question.status === 'assumed'
    const mode = modeOf(question)

    const marks: (Mark | false)[] = [
      isAssumed && { text: 'Moved on', color: 'inactive' },
      !isAssumed && isTask(question) && { text: 'For you to do', color: 'permission' },
      !isAssumed && mode === 'blocked' && { text: 'Blocked', color: 'error' },
      !isAssumed &&
        mode === 'wait' &&
        (isCard || question.isHardToUndo !== true) && { text: 'Waiting on you', color: 'warning' },
      !isAssumed && question.isHardToUndo === true && { text: 'Hard to undo', color: 'warning' },
      !isAssumed &&
        isCard &&
        !isTask(question) &&
        mode === 'assume' && { text: 'Claude may guess', color: 'inactive' },
      !isAssumed &&
        held[question.id] !== undefined && { text: 'Answered', color: 'success' },
      talking.includes(question.id) && { text: 'Discussing', color: 'permission' },
    ]

    return marks.filter((mark): mark is Mark => mark !== false)
  }
  const isUnread = (question: Question): boolean =>
    question.status === 'open' &&
    held[question.id] === undefined &&
    !looked.includes(question.id)
  const factsOf = (question: Question): string[] =>
    [
      question.status === 'open' &&
        question.blocks !== undefined &&
        `Holds up: ${question.blocks}`,
      question.files !== undefined && count(question.files.items.length, 'file'),
      question.agentId !== undefined && `Asked by ${askerOf(question)}`,
      question.orphan === 'held' && 'Asker finished · Claude holds this',
      question.orphan === 'unsettled' &&
        'Asker finished · Claude is settling it',
    ].filter((fact): fact is string => typeof fact === 'string')
  // What a screen reader says of a row: its id, what the colours show, and its words.
  const spokenOf = (question: Question): string =>
    `${question.id}, ${question.status === 'assumed' ? 'moved on' : isBlocker(question) ? 'blocking work' : `${PRIORITY_NAME[question.priority]} priority`}: ${oneLine(question.text, 120)}`

  const ageOf = (question: Question): string =>
    question.askedAt === undefined
      ? ''
      : `${ago(clock - question.askedAt)} · ${clockOf(question.askedAt, clock)}`

  return {
    ui,
    z,
    linked,
    copies,
    written,
    all,
    open,
    ticks,
    looked,
    byHand,
    talking,
    held,
    past,
    readiness,
    isOpenSettings,
    wholeStep,
    typed,
    asking,
    beingChanged,
    keyed,
    walk,
    failure,
    sending,
    asked,
    clock,
    columns,
    sectionGap,
    width,
    off,
    others,
    unanswered,
    deferred,
    membersOf,
    priorityOf,
    pinned,
    queued,
    hero,
    blockers,
    waiting,
    todo,
    assumed,
    mine,
    agents,
    blocking,
    pending,
    highest,
    isByHand,
    isTierOpen,
    withNote,
    chosen,
    tintOf,
    marksOf,
    isUnread,
    factsOf,
    spokenOf,
    ageOf,
  }
}
