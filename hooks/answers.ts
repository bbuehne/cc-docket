// Answering, dismissing, deferring and discussing questions, alone or in groups.
// A press, a typed command and an answer from elsewhere all come through here.

import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { inTurn, updateQuestions, wakeDocket } from './changes'
import { draftsNow, isChangeable, isTask, modeOf, noted, outcomeOf, questionsNow, saidOf } from './queue'
import {
  ANSWER_LENGTH,
  markOf,
  post,
  remember,
  sayGone,
  takeQuestions,
  withOrigin,
} from './sending'
import type { Origin, Via } from './sending'
import { START } from './start'
import { capped, withId, without } from './text'
import type { Given, Parcel, Past, Question, Said } from '../types'

// The session's state read or written here. Each file has to name its own.
const expanded = atom({ plugin: 'cc-docket', key: 'expanded' } as const, START.expanded)
const seen = atom({ plugin: 'cc-docket', key: 'seen' } as const, START.seen)
const picked = atom({ plugin: 'cc-docket', key: 'picked' } as const, START.picked)
const discussing = atom({ plugin: 'cc-docket', key: 'discussing' } as const, START.discussing)
const history = atom({ plugin: 'cc-docket', key: 'history' } as const, START.history)
const given = atom({ plugin: 'cc-docket', key: 'given' } as const, START.given)
const drafts = atom({ plugin: 'cc-docket', key: 'drafts' } as const, START.drafts)

/**
 * One question's answer as Claude reads it, with what it needs to act on it.
 * `sawGuess` is false when Claude moved on just as the person answered.
 */
const answerLine = (question: Question, reply: string, sawGuess = true): string => {
  const moved =
    question.status === 'assumed'
      ? ` This corrects a guess you already acted on: you had gone ahead assuming "${question.assumption}". ${sawGuess ? 'The person saw that and sends this as a correction.' : 'The person answered before they could see that.'} Check what you built on that assumption, and reconcile it with this answer.`
      : ''
  const stops =
    question.blocks === undefined ? '' : ` It holds up: ${question.blocks}.`
  const asker =
    question.agentId === undefined
      ? ''
      : question.orphan === undefined
        ? ` A subagent (${question.agentId}) asked it: pass the answer on to that agent.`
        : ` The subagent that asked (${question.agentId}) has finished: restart or redo that work with this answer.`

  // The answer first, then the question marked as what was asked: nothing a
  // model wrote stands between the id and the person's own words.
  return `${question.id}: ${reply}. (Asked as: "${question.text}")${stops}${asker}${moved}`
}

// The questions go first and the send follows: a card still standing reads as
// a press that did nothing. A send that fails or is dropped puts the questions
// back and says so. `wait: false`: the answer joins a running turn rather than
// waiting for the session to go idle.
//
// Only what is still queued is sent, written from the question as it stood
// when it was taken. Inside a turn the answers are taken and made into a
// parcel; it is posted once the turn is over.
async function packAnswers(
  $: EngineInterface,
  answers: readonly { id: string; reply: string; typed?: string; isRefused?: boolean; given?: Given }[],
  textOf: (answers: readonly { question: Question; reply: string }[]) => string,
): Promise<Parcel | undefined> {
  const held = await draftsNow($)
  const taken = await takeQuestions($, answers.map(one => one.id))
  const going = answers.flatMap(({ id, reply }) => {
    const question = taken.find(one => one.id === id)

    return question === undefined ? [] : [{ question, reply }]
  })

  if (going.length === 0) {
    return undefined
  }

  const kept = Object.fromEntries(
    going.flatMap(({ question }) => {
      const draft = held[question.id]

      return draft === undefined ? [] : [[question.id, draft]]
    }),
  )

  for (const { question, reply } of going) {
    const answer = answers.find(one => one.id === question.id)
    const said = answer?.given
    await remember($, question, 'answered', reply, {
      isRefused: answer?.isRefused === true,
      ...(said === undefined ? {} : { said: { choices: said.choices, text: said.text }, response: said.response }),
    })
  }

  const behind = Object.fromEntries(
    answers.flatMap(one => (one.given === undefined || kept[one.id] === undefined ? [] : [[one.id, one.given]])),
  )
  const typed = Object.fromEntries(
    answers.flatMap(one => (one.typed === undefined || one.typed === '' ? [] : [[one.id, capped(one.typed, TYPED_LENGTH)]])),
  )

  return { text: textOf(going), back: going.map(({ question }) => question), kept, given: behind, typed }
}

/** The person's own words in an answer, without the options at its head: those are pressed again. */
const ownWordsOf = (question: Pick<Question, 'options' | 'pick'>, answer: string): string =>
  saidOf([...question.options, ...(question.pick === undefined ? [] : [question.pick])], answer).text

/** What became of an answer: on its way, its question already gone, or not deliverable and back in the queue. */
export type Delivery = 'sent' | 'gone' | 'back'

/** The most of a person's own words kept to go back in the box they came from, in characters. */
const TYPED_LENGTH = 10000

/** Sends one answer or outcome, if its question is still queued. Answers what became of it. */
export async function deliverAnswer(
  $: EngineInterface,
  answer: { id: string; reply: string; typed?: string; isRefused?: boolean },
  textOf: (question: Question) => string,
  via: Via,
): Promise<Delivery> {
  const parcel = await inTurn(() =>
    packAnswers($, [answer], taken => taken.map(one => textOf(one.question)).join(' ')))

  if (parcel === undefined) {
    sayGone($, answer.id, via)

    return 'gone'
  }

  return (await post($, parcel, via)) ? 'sent' : 'back'
}

/**
 * Sends a group's held answers as one message: when every question in it has
 * one, or sooner when the person says to send what they have. Answers how many
 * it sent, or that they could not be delivered and are back in the queue.
 *
 * A question the person set aside is not waited for: they have said its
 * answer will be a while, and the others would otherwise be held behind it
 * with nothing to show why. Claude is told it is still to come. One set aside
 * after it was answered still has its answer, which goes with the others.
 *
 * It is called whenever a group may have become complete: at an answer, and
 * when a question leaves the group another way (dismissed, set aside, or
 * settled or guessed by Claude).
 */
export async function settleGroup(
  $: EngineInterface,
  title: string,
  isForced: boolean,
  via: Via,
  origin?: Origin,
): Promise<number | 'back'> {
  const parcel = await inTurn(() => packGroup($, title, isForced, origin))

  if (parcel !== undefined && !(await post($, parcel, via))) {
    return 'back'
  }

  return parcel?.back.length ?? 0
}

/** The group's part inside a turn: its answers taken and made into a parcel, or nothing if it isn't to go yet. */
async function packGroup(
  $: EngineInterface,
  title: string,
  isForced: boolean,
  origin?: Origin,
): Promise<Parcel | undefined> {
  const latest = await draftsNow($)
  const behind = await update($, given, map => map, { lasts: 'transcript' })
  const all = (await questionsNow($)).filter(
    one => one.status === 'open' && one.group === title,
  )
  const isAside = (one: Question): boolean => one.isDeferred === true && latest[one.id] === undefined
  const members = all.filter(one => !isAside(one))
  const aside = all.filter(isAside)
  const answered = members.filter(one => latest[one.id] !== undefined)
  const rest = members.filter(one => latest[one.id] === undefined)

  if (answered.length === 0 || (!isForced && rest.length > 0)) {
    return undefined
  }

  // Each answer carries its own mark; this is for who had them sent now.
  const sentFrom = origin === undefined || origin.marks.length === 0 ? '' : `${markOf(origin)}Sent on from ${origin.name}. `
  const more = [
    rest.length === 0
      ? ''
      : ` Still unanswered in this group: ${rest.map(one => one.id).join(', ')}.`,
    aside.length === 0
      ? ''
      : ` Deferred in this group, to be answered later: ${aside.map(one => one.id).join(', ')}.`,
  ].join('')

  return packAnswers(
    $,
    answered.map(({ id }) => ({ id, reply: latest[id] ?? '', given: behind[id] })),
    answers =>
      `${sentFrom}Answers to the queued group "${title}": ${answers
        .map(({ question, reply }) => answerLine(question, reply))
        .join(' ')}${more}`,
  )
}

/** Settles the group a question has just left, if it waited in one. */
export async function settleGroupOf($: EngineInterface, left: Question, via: Via): Promise<void> {
  if (left.group !== undefined && left.status === 'open') {
    await settleGroup($, left.group, false, via)
  }
}

/**
 * Answers a question. In a group the answer is held, and goes with the others:
 * `isHeld` then says so, and `sent` how many went if this one completed it.
 * One set aside has left its group's wait, so its answer goes on its own.
 * `isGone` says the question had already left the queue, and nothing was sent.
 * `isBack` says the answer could not be delivered, and is undone.
 */
export async function respondTo(
  $: EngineInterface,
  { id, status }: Question,
  answer: string,
  via: Via,
  origin?: Origin,
): Promise<{ isBlank: boolean; isHeld: boolean; isGone: boolean; isBack: boolean; sent: number }> {
  if (answer.trim() === '') {
    return { isBlank: true, isHeld: false, isGone: false, isBack: false, sent: 0 }
  }

  const reply = withOrigin(answer, ANSWER_LENGTH, 'answered in', origin)
  const { isHeld, parcel } = await inTurn(async () => {
    // As it stands now, not as it was drawn: Claude may have moved on from it.
    const question = (await questionsNow($)).find(one => one.id === id)

    const said: Given | undefined = question === undefined
      ? undefined
      : { ...saidOf(question.options, answer), ...(origin?.response === undefined ? {} : { response: origin.response }) }

    if (said !== undefined && question?.group !== undefined && question.status === 'open' && question.isDeferred !== true) {
      await update($, drafts, map => ({ ...map, [id]: reply }), {
        lasts: 'transcript',
      })
      await update($, given, map => ({ ...map, [id]: said }), { lasts: 'transcript' })
      wakeDocket()
      await update($, expanded, open => (open === id ? null : open))
      const group = await packGroup($, question.group, false)

      return { isHeld: group === undefined, parcel: group }
    }

    return {
      isHeld: false,
      parcel: await packAnswers($, [{ id, reply, given: said, ...(question === undefined || origin !== undefined ? {} : { typed: ownWordsOf(question, answer) }) }], answers =>
        `Answer to queued question ${answers.map(one => answerLine(one.question, one.reply, status === 'assumed')).join(' ')}`),
    }
  })

  let isBack = false

  if (parcel !== undefined) {
    isBack = !(await post($, parcel, via))
  } else if (!isHeld) {
    sayGone($, id, via)
  }

  return { isBlank: false, isHeld, isGone: !isHeld && parcel === undefined, isBack, sent: isBack ? 0 : parcel?.back.length ?? 0 }
}

/**
 * Takes back an answer held for its group, ticks and all: the question is
 * unanswered again, and its group waits for it. Answers false when there was
 * none to take back, as when the group has just gone.
 */
export function takeBack($: EngineInterface, id: string): Promise<boolean> {
  return inTurn(async () => {
    if ((await draftsNow($))[id] === undefined || !(await questionsNow($)).some(one => one.id === id)) {
      return false
    }

    await update($, drafts, map => without(map, id), { lasts: 'transcript' })
    await update($, given, map => without(map, id), { lasts: 'transcript' })
    await update($, picked, map => without(map, id), { lasts: 'transcript' })
    wakeDocket()

    return true
  })
}

/**
 * Drops every question Claude moved on from, and nothing still waiting, and
 * answers the ones dropped. Claude is not told: it already went ahead on each.
 */
export function clearMovedOn($: EngineInterface): Promise<Question[]> {
  return inTurn(async () => {
    const assumed = (await questionsNow($)).filter(one => one.status === 'assumed')

    return assumed.length === 0 ? [] : takeQuestions($, assumed.map(one => one.id), one => one.status === 'assumed')
  })
}

/**
 * Removes a question unanswered. The last unanswered one of a group completes
 * it. Claude is told, or it would go on waiting for an answer that isn't
 * coming; not of one it had already moved on from. From elsewhere (`origin`)
 * only one that waits is dismissed. False when it had gone.
 */
export async function dismissQuestion(
  $: EngineInterface,
  question: Question,
  via: Via,
  origin?: Origin,
): Promise<boolean> {
  const [taken] = await inTurn(() => takeQuestions($, [question.id], one => origin === undefined || one.status === 'open'))

  if (taken === undefined) {
    return false
  }

  await remember($, taken, 'dismissed', origin === undefined ? 'Dismissed' : `${markOf(origin)}Dismissed (in ${origin.name})`, { response: origin?.response })

  if (taken.status === 'open') {
    await tellDismissed($, taken, origin)
  }

  await settleGroupOf($, taken, via)

  return true
}

/** Tells Claude a question won't be answered, and what that leaves it to do. A note, as for one set aside: it starts no turn. */
async function tellDismissed($: EngineInterface, question: Question, origin?: Origin): Promise<void> {
  const then =
    modeOf(question) === 'assume'
      ? 'Where the work needs it, go ahead on your best judgement and say in your reply what you chose.'
      : `Do not guess it: leave undone what depends on it${question.blocks === undefined ? '' : ` (${question.blocks})`}, and say so in your reply.`
  const asker = question.agentId === undefined ? '' : ` A subagent (${question.agentId}) asked it: tell that agent, if it is still at work.`

  try {
    await $.session.append({
      message: {
        type: 'user',
        content: [
          {
            type: 'text',
            text: `[cc-docket] ${markOf(origin)}The user dismissed ${question.id} ("${question.text}")${origin === undefined ? '' : ` in ${origin.name}`}: they won't answer it. Don't ask it again unless they bring it up. ${then}${asker}`,
          },
        ],
      },
    })
  } catch {
    $.ui.toast(`${question.id} is dismissed, but Claude could not be told. Say it in the chat if it matters.`)
  }
}

/** What became of a new answer: sent, not deliverable, the same as before, empty, or its question not one to change. */
export type Changed = 'sent' | 'back' | 'same' | 'blank' | 'gone'

/** Whether a new answer says what the last one did, wherever each was given. */
const isSame = (was: Past, reply: string, said: Said): boolean =>
  was.said === undefined
    ? was.outcome === outcomeOf(reply)
    : was.said.text === outcomeOf(said.text) &&
      was.said.choices.length === said.choices.length &&
      was.said.choices.every(one => said.choices.includes(one))

/**
 * Gives a new answer to a question already answered or dismissed. Claude may
 * have built on the earlier one, so it is told both, and to rework what
 * depended on it. If the message can't be delivered, the record goes back too.
 */
export async function changeAnswer($: EngineInterface, id: string, answer: string, via: Via, origin?: Origin): Promise<Changed> {
  if (answer.trim() === '') {
    return 'blank'
  }

  const reply = withOrigin(answer, ANSWER_LENGTH, 'answered in', origin)

  const at = await $.clock.now()
  const parcel = await inTurn(async (): Promise<Parcel | 'same' | 'gone'> => {
    const all = await questionsNow($)
    // An update is the one read that is never out of date.
    const was = (await update($, history, list => list, { lasts: 'transcript' })).find(one => one.id === id)

    if (was === undefined || !isChangeable(was, all)) {
      return 'gone'
    }

    const said = saidOf(was.options ?? [], answer)

    if (was.kind === 'answered' && isSame(was, reply, said)) {
      return 'same'
    }

    const { response: _response, ...rest } = was
    await update($, history, list => noted(list, {
      ...rest,
      kind: 'answered',
      outcome: reply,
      at,
      said: { ...said, text: outcomeOf(said.text) },
      ...(origin?.response === undefined ? {} : { response: origin.response }),
    }), { lasts: 'transcript' })
    wakeDocket()

    const asked = `(Asked as: "${was.text}")`
    const asker = was.agentId === undefined ? '' : ` A subagent (${was.agentId}) asked it: pass this on, or redo that work if it has finished.`

    return {
      text:
        was.kind === 'dismissed'
          ? `Answer to question ${id}, which the user had dismissed: ${reply}. ${asked} Take up again what depended on it.${asker}`
          : `Changed answer to question ${id}: ${reply}. ${asked} It replaces the user's earlier answer: "${was.outcome}". Check what you built on that one, and rework what depended on it.${asker}`,
      back: [],
      kept: {},
      ...(origin === undefined ? { typed: { [id]: said.text } } : {}),
      change: { was, to: reply },
    }
  })

  if (typeof parcel === 'string') {
    return parcel
  }

  return (await post($, parcel, via)) ? 'sent' : 'back'
}

/**
 * Answers several questions of a group with what Claude would pick, as the
 * person was shown it. One answered, gone or asked anew meanwhile is left be.
 */
export async function acceptPicks($: EngineInterface, shown: readonly Question[], via: Via): Promise<void> {
  for (const one of shown) {
    const isAsShown = (await questionsNow($)).some(now => now.id === one.id && now.status === 'open' && now.pick === one.pick)

    if (one.pick !== undefined && isAsShown && (await draftsNow($))[one.id] === undefined) {
      await respondTo($, one, one.pick, via)
    }
  }
}

/**
 * Opens the question in chat instead of answering it. It stays queued, marked
 * as under discussion, until it is answered, dismissed, or Claude closes it
 * with `resolve`.
 */
export async function discussQuestion(
  $: EngineInterface,
  question: Question,
  via: Via,
  origin?: Origin,
): Promise<void> {
  const options =
    question.options.length > 0
      ? ` The options you offered: ${question.options.join('; ')}.`
      : ''
  const moved =
    question.status === 'assumed'
      ? ` You had gone ahead assuming: "${question.assumption}".`
      : ''
  // Asked from another mod: said, as an answer from there is.
  const raised = origin === undefined ? '' : ` (${markOf(origin)}Asked from ${origin.name}.)`
  // Marked first and sent unawaited, as an answer is: see `packAnswers`.
  await update($, discussing, ids => withId(ids, question.id), {
    lasts: 'transcript',
  })
  await update($, seen, ids => withId(ids, question.id), { lasts: 'transcript' })
  await post(
    $,
    {
      text: isTask(question)
        ? `Let's discuss task ${question.id} ("${question.text}") before I do it.${raised} Say here in chat what it involves, what could go wrong, and whether there is another way. The task stays in the queue: if we settle that it is not needed, call resolve with its id.`
        : `Let's discuss queued question ${question.id} ("${question.text}") before I answer it.${raised}${options}${moved} Lay out the trade-offs and your recommendation here in chat. The question stays in the queue: once we settle it in conversation, call resolve with its id.`,
      back: [],
      kept: {},
      unmark: question.id,
    },
    via,
  )
}

/**
 * Sets a question aside, or brings it back. Set aside it leaves the list and
 * the counts, and Claude is told not to expect the answer soon. False when it
 * no longer waits, and nothing was done.
 */
export async function deferQuestion(
  $: EngineInterface,
  question: Question,
  isDeferred: boolean,
  via: Via,
  origin?: Origin,
): Promise<boolean> {
  let isThere = false
  await updateQuestions($, list => {
    isThere = list.some(one => one.id === question.id && one.status === 'open')

    return list.map(one => (one.id === question.id && one.status === 'open' ? { ...one, isDeferred } : one))
  })

  if (!isThere) {
    return false
  }

  await update($, expanded, id => (id === question.id ? null : id))
  await update($, seen, ids => withId(ids, question.id), { lasts: 'transcript' })

  if (!isDeferred) {
    // A no-op unless it came back with its answer already given.
    await settleGroupOf($, question, via)

    return true
  }

  const then =
    modeOf(question) === 'assume'
      ? 'Go ahead on your best judgement, and call assume with what you went with.'
      : 'Do not guess it: carry on with what does not depend on it.'
  await $.session
    .append({
      message: {
        type: 'user',
        content: [
          {
            type: 'text',
            text: `[cc-docket] ${markOf(origin)}The user deferred ${question.id} ("${question.text}")${origin === undefined ? '' : ` in ${origin.name}`}: they will answer it later. ${then}`,
          },
        ],
      },
    })
    .catch(() => undefined)

  // Set aside, it was the last one its group was waiting for: the answers
  // already given go now.
  await settleGroupOf($, question, via)

  return true
}
