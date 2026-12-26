// `/docket`: the queue as text, and everything the pane does, typed.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { VERSION } from './version'
import {
  acceptPicks,
  changeAnswer,
  clearMovedOn,
  deferQuestion,
  discussQuestion,
  dismissQuestion,
  respondTo,
  settleGroup,
  takeBack,
} from './answers'
import { askedOf, filesLine, sizeText, standingText } from './files-words'
import { goneText, undelivered } from './mods'
import { pageOf } from './server/connection'
import { removeFiles, retryFiles } from './server/files'
import {
  PRIORITY_NAME,
  askerOf,
  inQueueOrder,
  isBlocker,
  isChangeable,
  isTask,
  isWaiting,
  modeOf,
  pickable,
  readQuestions,
  stepAtOf,
  stepsOf,
} from './queue'
import { post } from './sending'
import { checkText } from './settings'
import { START } from './start'
import { finishTask, markSteps, refuseTask, stepTo, stuckOn } from './tasks'
import { ago, clockOf, count, oneLine, withId } from './text'
import type { Past, Question, Walking } from '../types'

// The session's state read or written here. Each file has to name its own.
const cursor = atom({ plugin: 'cc-docket', key: 'cursor' } as const, START.cursor)
const lastFailure = atom({ plugin: 'cc-docket', key: 'lastFailure' } as const, START.lastFailure)
const seen = atom({ plugin: 'cc-docket', key: 'seen' } as const, START.seen)
const walking = atom({ plugin: 'cc-docket', key: 'walking' } as const, START.walking)
const history = atom({ plugin: 'cc-docket', key: 'history' } as const, START.history)
const notes = atom({ plugin: 'cc-docket', key: 'notes' } as const, START.notes)
const picked = atom({ plugin: 'cc-docket', key: 'picked' } as const, START.picked)
const drafts = atom({ plugin: 'cc-docket', key: 'drafts' } as const, START.drafts)
const isOff = atom({ plugin: 'cc-docket', key: 'isOff' } as const, START.isOff)
const uploads = atom({ plugin: 'cc-docket', key: 'uploads' } as const, START.uploads)

const HELP = [
  '**CC-Docket commands**',
  '- `/docket list`: every question waiting, in order',
  '- `/docket next`: show the next question in full',
  '- `/docket show q3`: show that one',
  '- `/docket answer 2`: answer the question on show with its option 2 (`1,3` for several)',
  '- `/docket answer 2: <a note>`: option 2 with a note of your own',
  '- `/docket answer use Postgres`: answer it in your own words',
  '- `/docket answer q3 2`: answer a particular question',
  '- `/docket accept`, `/docket accept q3 q4`: answer with what Claude would pick. `/docket accept Data layer` lists its picks for a group first',
  '- `/docket change q3 2`: change an answer already sent, or answer one you dismissed. `/docket change q3` shows what it was',
  '- `/docket unanswer q3`: take back an answer held for its group',
  '- `/docket files q3`: the files to open with a question or task. `/docket files q3 remove` takes them off, `again` uploads them again',
  '- `/docket correct q3 2`: answer a question Claude moved on from, as a correction',
  '- `/docket defer`, `/docket dismiss`, `/docket discuss`: for the question on show, or name one (`/docket defer q3`)',
  '- `/docket back q3`: bring a deferred question back',
  '- `/docket send Data layer`: send a group\'s answers so far',
  '- `/docket clear`: remove every question Claude moved on from',
  '- `/docket check`: have Claude look for decisions it has been guessing at, and queue them',
  '- `/docket asks sparingly`, `moderately`, `freely`: how readily Claude asks',
  '- `/docket on`, `/docket off`: switch the queue',
  '- `/docket dialog quiet`, `always`, `never`: when Claude\'s blocking dialog is queued instead of shown',
  '- `/docket notify blocked`, `never`: whether a question that stops Claude sends a notification',
  '- `/docket share counts`, `text`: whether your other sessions see only how many questions wait here, or the first one too',
  '- `/docket others hide`, `show`: leave your other sessions out of this conversation\'s pane, for when you share your screen',
  '- `/docket notify test`: send one in 20 seconds; `/docket notify` then says what became of it',
  '- `/docket done`, `/docket done t1 <note>`: say a task is done',
  '- `/docket cant t1 <why>`: say you cannot do a task',
  '- `/docket step`, `/docket step back`: the next step of a task, or the one before',
  '- `/docket steps t1`: every step of a task',
  '- `/docket tick 2`, `/docket untick t1 1,3`: tick a task\'s steps, or untick them',
  '- `/docket stuck`: ask Claude about the step you are on',
  '- `/docket tasks all`, `steps`, `summary`: how a task\'s steps are shown',
  '- `/docket text normal`, `large`, `largest`: the size of the pane\'s text',
  '- `/docket keys on`, `off`: whether 1 to 6 answer the question at the top while the pane has the keyboard',
  '- `/docket mods on`, `off`: whether other mods you installed may read the queue and answer it',
  '- `/docket server`, `on`, `off`: your own server, where the queue can be seen and answered from elsewhere',
  '- `/docket server connect <address>`: sign this computer in to your server with a code you approve there',
  '- `/docket server cancel`: stop a sign-in that is still waiting for its code to be approved',
  '- `/docket server off here`, `on here`: leave this project out of the server, or bring it back',
  '- `/docket devices`: the devices whose signed answers this computer trusts, and any waiting for you to trust',
  '- `/docket device trust <fingerprint>`, `forget <fingerprint>`, `keep <fingerprint>`: trust a waiting device here, let one go, or keep one your server no longer lists',
  '- `/docket width auto`, `min`, `narrow`, `medium`, `wide`: how wide the pane is in a terminal',
  '- `/docket idle shrink`, `keep`: whether the pane shrinks in a terminal while nothing is waiting',
  '- `/docket pane`: open the pane where the session runs',
  '- `/docket version`: the version this session has loaded',
  '',
  `CC-Docket ${VERSION} · latest release: https://github.com/bbuehne/cc-docket/releases`,
].join('\n')

/**
 * What this session is running. A session keeps the code it loaded until it
 * is reloaded, so this can be older than what is installed.
 */
export const RELEASES = 'https://github.com/bbuehne/cc-docket/releases'
const VERSION_TEXT = `**CC-Docket ${VERSION}** is what this session has loaded. If a newer one is installed, \`/reload-plugins\` loads it here. The mod does not look for updates itself: the latest release is at ${RELEASES}`

/** The words for a question's state, as the pane's marks say them. */
const stateOf = (question: Question): string =>
  question.status === 'assumed'
    ? 'Moved on'
    : question.isDeferred === true
      ? 'Deferred'
      : isBlocker(question)
        ? 'Blocked'
        : modeOf(question) === 'wait'
          ? 'Waiting on you'
          : PRIORITY_NAME[question.priority]

const summaryOf = (all: readonly Question[]): string => {
  const waiting = all.filter(isWaiting)
  const blocking = waiting.filter(isBlocker).length
  const moved = all.filter(one => one.status === 'assumed').length
  const deferred = all.filter(
    one => one.status === 'open' && one.isDeferred === true,
  ).length

  return [
    blocking > 0 && `${blocking} blocking`,
    `${waiting.length - blocking} waiting`,
    deferred > 0 && `${deferred} deferred`,
    moved > 0 && `${moved} moved on`,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Every question, one line each, in the order they would come up. */
const listText = (
  all: readonly Question[],
  held: Record<string, string>,
  failure = '',
): string => {
  const waiting = inQueueOrder(all)
  const deferred = all.filter(
    one => one.status === 'open' && one.isDeferred === true,
  )
  const moved = all.filter(one => one.status === 'assumed')

  if (all.length === 0) {
    return [failure !== '' && `Not delivered, and put back: ${failure}`, '**CC-Docket:** nothing needs you.']
      .filter((part): part is string => typeof part === 'string')
      .join('\n\n')
  }

  const line = (question: Question): string =>
    `- **${question.id}** · ${stateOf(question)}${isTask(question) ? ' · for you to do' : ''}${question.isHardToUndo === true && question.status === 'open' ? ' · hard to undo' : ''}${question.group === undefined ? '' : ` · group "${question.group}"`}${held[question.id] === undefined ? '' : ' · answered, held'} · ${question.text}`

  return [
    failure !== '' && `Not delivered, and put back: ${failure}`,
    failure !== '' && '',
    `**CC-Docket:** ${summaryOf(all)}`,
    ...waiting.map(line),
    // A blank line ends the list: without it what follows is drawn as part
    // of the last question's bullet.
    waiting.length > 0 && '',
    deferred.length > 0 && `Deferred: ${deferred.map(one => one.id).join(', ')}`,
    moved.length > 0 &&
      `Moved on, still answerable: ${moved.map(one => one.id).join(', ')}`,
    waiting.length > 0
      ? '`/docket next` shows the first one. `/docket help` lists the commands.'
      : '`/docket show q1` shows one. `/docket help` lists the commands.',
  ]
    .filter((part): part is string => typeof part === 'string')
    .join('\n')
}

/** One question in full, with how to answer it. */
const questionText = (
  question: Question,
  all: readonly Question[],
  held: Record<string, string>,
  now: number,
  walk: Walking = 'all',
  isEveryStep = false,
): string => {
  const waiting = inQueueOrder(all)
  const place = waiting.findIndex(one => one.id === question.id)

  if (isTask(question)) {
    const steps = stepsOf(question)
    const at = stepAtOf(question)
    const ticked = question.ticked ?? []
    const isListed =
      isEveryStep || walk === 'all' || (walk === 'summary' && question.stepAt !== undefined)
    const head = [
      stateOf(question),
      question.status === 'open' &&
        question.blocks !== undefined &&
        `holds up: ${question.blocks}`,
      question.agentId !== undefined && `asked by ${askerOf(question)}`,
      question.askedAt !== undefined &&
        `${ago(now - question.askedAt) === 'now' ? 'just now' : `${ago(now - question.askedAt)} ago`}, at ${clockOf(question.askedAt, now)}`,
      place >= 0 && `${place + 1} of ${waiting.length} waiting`,
    ]
      .filter(Boolean)
      .join(' · ')

    return [
      `**${question.id}** · For you to do · ${head}`,
      '',
      `**${question.text}**`,
      question.context !== '' && '',
      question.context !== '' && question.context,
      question.files !== undefined && '',
      question.files !== undefined && filesLine(question.files),
      steps.length > 0 && '',
      ...(steps.length === 0
        ? []
        : isListed
          ? steps.map(
              (step, index) => `${index + 1}. ${ticked.includes(index) ? '[x]' : '[ ]'} ${step}`,
            )
          : walk === 'steps'
            ? [`Step ${at + 1} of ${steps.length}: ${steps[at] ?? ''}`]
            : [`${count(steps.length, 'step')}. \`/docket steps ${question.id}\` lists them.`]),
      question.check !== undefined && '',
      question.check !== undefined && `Claude will check: ${question.check}`,
      '',
      walk === 'steps' && steps.length > 0 && !isListed && at < steps.length - 1
        ? '`/docket step` for the next step, `/docket stuck` if this one stops you.'
        : '`/docket done` when it is done. Add a note if you like, never a password or key.',
      "Or `/docket cant <why>`, `/docket stuck`, `/docket defer`, `/docket discuss`, `/docket next`.",
    ]
      .filter((part): part is string => typeof part === 'string')
      .join('\n')
  }

  const facts = [
    stateOf(question),
    question.status === 'open' && question.isHardToUndo === true && 'hard to undo',
    question.status === 'open' &&
      question.blocks !== undefined &&
      `holds up: ${question.blocks}`,
    question.group !== undefined && `group "${question.group}"`,
    question.agentId !== undefined && `asked by ${askerOf(question)}`,
    question.askedAt !== undefined &&
      `${ago(now - question.askedAt) === 'now' ? 'just now' : `${ago(now - question.askedAt)} ago`}, at ${clockOf(question.askedAt, now)}`,
    place >= 0 && `${place + 1} of ${waiting.length} waiting`,
  ]
    .filter(Boolean)
    .join(' · ')
  const draft = held[question.id]

  return [
    `**${question.id}** · ${facts}`,
    '',
    `**${question.text}**`,
    question.context !== '' && '',
    question.context !== '' && question.context,
    question.files !== undefined && '',
    question.files !== undefined && filesLine(question.files),
    question.status === 'assumed' && '',
    question.status === 'assumed' && `Claude went with: ${question.assumption}`,
    draft !== undefined && '',
    draft !== undefined && `Your answer, held until the group is sent: ${draft}`,
    question.status === 'open' && question.pick !== undefined && '',
    question.status === 'open' &&
      question.pick !== undefined &&
      `Claude would pick: ${question.pick}${question.why === undefined ? '' : ` · ${question.why}`}`,
    question.options.length > 0 && '',
    ...question.options.map(
      (option, index) =>
        `${index + 1}. ${option}${option === question.pick ? "  (Claude's pick)" : ''}`,
    ),
    '',
    question.options.length === 0
      ? 'Answer with `/docket answer <your words>`.'
      : question.isMulti
        ? 'Answer with `/docket answer 1,3` (any that apply) or `/docket answer <your words>`.'
        : 'Answer with `/docket answer 1` or `/docket answer <your words>`.',
    question.status === 'open' && question.pick !== undefined && "`/docket accept` answers with Claude's pick.",
    'Or `/docket defer`, `/docket dismiss`, `/docket discuss`, `/docket next`.',
  ]
    .filter((part): part is string => typeof part === 'string')
    .join('\n')
}

/**
 * Reads what was typed after `answer`: option numbers where the question has
 * options and only numbers were typed, the words themselves otherwise.
 */
const replyFrom = (
  question: Pick<Question, 'id' | 'options' | 'isMulti'>,
  typed: string,
  verb = 'answer',
): { reply: string } | { problem: string } => {
  const words = typed.trim()

  if (words === '') {
    return { problem: `Say what the answer is: \`/docket ${verb} 2\` or \`/docket ${verb} <your words>\`.` }
  }

  // In quotation marks, words are words: "30" is thirty, never option 30.
  const quoted = /^(?:"([^"]+)"|“([^“”]+)”)$/s.exec(words)

  if (quoted !== null) {
    return { reply: (quoted[1] ?? quoted[2] ?? '').trim() || words }
  }

  // "2: only for staging" is option 2 with a note. The colon and the space
  // after it are what say so: "2 spaces" and "1:30pm" stay answers in the
  // person's own words.
  const split = /^(\d+(?:[\s,]+\d+)*)\s*:\s+(\S.*)$/s.exec(words)
  const picks = split?.[1] ?? words
  const note = split?.[2]?.trim() ?? ''

  if (question.options.length === 0 || !/^\d+([\s,]+\d+)*$/.test(picks)) {
    return { reply: words }
  }

  const numbers = [...new Set(picks.split(/[\s,]+/).map(Number))]
  const beyond = numbers.filter(n => n < 1 || n > question.options.length)

  if (beyond.length > 0) {
    return {
      problem: `${question.id} has options 1 to ${question.options.length}; ${beyond.join(', ')} is not one of them. If the number is your answer, put it in quotation marks: \`/docket ${verb} ${question.id} "${words}"\`.`,
    }
  }

  if (numbers.length > 1 && !question.isMulti) {
    return { problem: `${question.id} takes one option. Pick one, or answer in your own words.` }
  }

  return {
    reply: [
      ...numbers.sort((a, b) => a - b).map(n => question.options[n - 1] ?? ''),
      note,
    ]
      .filter(Boolean)
      .join('; '),
  }
}

/** An answer already sent, with how to give another. */
const changeText = (past: Past): string => {
  const options = past.options ?? []

  return [
    `**${past.id}** · ${past.kind === 'dismissed' ? 'dismissed' : `you answered: ${past.outcome}`}`,
    '',
    `**${past.text}**`,
    ...(options.length === 0 ? [] : ['', ...options.map((option, index) => `${index + 1}. ${option}`)]),
    '',
    `${options.length === 0 ? '' : `\`/docket change ${past.id} ${past.isMulti === true ? '1,3' : '1'}\` or `}\`/docket change ${past.id} <your words>\` sends a new answer. Claude may have built on ${past.kind === 'dismissed' ? 'having none' : 'the earlier one'}, and is told to check what depended on it.`,
  ].join('\n')
}

/**
 * A command as typed, with the mark after an id taken off: "answer q3: use
 * Postgres" is about q3, never an answer to whatever is on show. A group's
 * title is left as it is.
 */
const idApart = (args: string): string =>
  /^\s*send\b/i.test(args) ? args : args.replace(/^(\s*\S+\s+[qt]\d+)[:,]\s*/i, '$1 ')

/** Runs one `/docket` command given as words, and answers with text. */
export async function runText($: EngineInterface, given: string): Promise<string> {
  const args = idApart(given)
  const words = args.trim().split(/\s+/).filter(Boolean)
  const verb = (words[0] ?? '').toLowerCase()
  const all = await readQuestions($)
  const held = await read($, drafts)
  const now = await $.clock.now()
  const find = (id: string) =>
    all.find(one => one.id.toLowerCase() === id.toLowerCase())
  const isId = (word: string | undefined): word is string =>
    word !== undefined && /^[qt]\d+$/i.test(word)
  const walk = await read($, walking)
  // What was typed after the verb, and after the id where one was named, with
  // its own spacing.
  const rest = (named: string | undefined): string =>
    args
      .trim()
      .replace(/^\S+\s*/, '')
      .replace(named === undefined ? /^/ : /^\S+\s*/, '')

  // What comes after an action: the next question, put on show.
  const andNext = async (said: string): Promise<string> => {
    const left = await readQuestions($)
    const heldNow = await read($, drafts)
    const next = inQueueOrder(left).find(one => heldNow[one.id] === undefined)

    if (next === undefined) {
      await update($, cursor, () => null)

      return `${said}\n\n${left.some(isWaiting) ? listText(left, await read($, drafts)) : '**CC-Docket:** nothing else is waiting.'}`
    }

    await update($, cursor, () => next.id)
    await update($, seen, ids => withId(ids, next.id), { lasts: 'transcript' })

    return `${said}\n\nNext:\n\n${questionText(next, left, await read($, drafts), now, walk)}`
  }

  // The question a command is about: the one named, else the one last shown.
  // A command that acts never falls through to another question: the person
  // is answering what they read, and that may have gone since. It then shows
  // the next one and does nothing. With nothing shown yet, it acts only if
  // just one thing waits.
  const target = async (
    named: string | undefined,
    isActing = true,
  ): Promise<Question | string> => {
    if (isId(named)) {
      return find(named) ?? `No question has the id "${named}". \`/docket list\` shows them.`
    }

    const order = inQueueOrder(all)
    const shown = await read($, cursor)
    const onShow = shown === null ? undefined : find(shown)

    if (onShow !== undefined) {
      return onShow
    }

    if (isActing && shown !== null) {
      return andNext(`Nothing was done. You were last shown **${shown}**, and ${await goneText($, shown)}`)
    }

    if (isActing && order.length > 1) {
      return andNext('Nothing was done: no question had been shown yet, so it was not clear which you meant.')
    }

    return order[0] ?? 'Nothing is waiting. `/docket list` shows what there is.'
  }

  if (verb === 'help' || verb === '?') {
    return HELP
  }

  if (verb === 'version') {
    return VERSION_TEXT
  }

  if (verb === '' || verb === 'list' || verb === 'ls') {
    return listText(all, held, await read($, lastFailure))
  }

  if (verb === 'next' || verb === 'n') {
    const shown = await read($, cursor)
    const order = inQueueOrder(all)
    const at = order.findIndex(one => one.id === shown)
    const next = order[at + 1] ?? order[0]

    if (next === undefined) {
      return listText(all, held)
    }

    await update($, cursor, () => next.id)
    await update($, seen, ids => withId(ids, next.id), { lasts: 'transcript' })

    return questionText(next, all, held, now, walk)
  }

  if (verb === 'show' || verb === 's' || isId(words[0])) {
    const named = isId(words[0]) ? words[0] : words[1]
    const question = await target(named, false)

    if (typeof question === 'string') {
      return question
    }

    await update($, cursor, () => question.id)
    await update($, seen, ids => withId(ids, question.id), { lasts: 'transcript' })

    return questionText(question, all, held, now, walk)
  }

  if (
    verb === 'done' ||
    verb === 'cant' ||
    verb === "can't" ||
    verb === 'step' ||
    verb === 'steps' ||
    verb === 'tick' ||
    verb === 'untick' ||
    verb === 'stuck'
  ) {
    const named = isId(words[1]) ? words[1] : undefined
    const task = await target(named)

    if (typeof task === 'string') {
      return task
    }

    if (!isTask(task)) {
      return `**${task.id}** is a question, not something to do. Answer it with \`/docket answer ${task.id} <your words>\`.`
    }

    await update($, cursor, () => task.id)

    if (verb === 'done') {
      const became = await finishTask($, task, rest(named), 'command')

      return andNext(became === 'back' ? undelivered(`**${task.id}**`) : became === 'sent' ? `Told Claude **${task.id}** is done.` : `Nothing was sent: ${await goneText($, task.id)}`)
    }

    if (verb === 'cant' || verb === "can't") {
      const became = await refuseTask($, task, rest(named), 'command')

      return andNext(became === 'back' ? undelivered(`**${task.id}**`) : became === 'sent' ? `Told Claude you cannot do **${task.id}**.` : `Nothing was sent: ${await goneText($, task.id)}`)
    }

    if (verb === 'stuck') {
      await stuckOn($, task, 'command')

      return `Asked Claude to help with ${stepsOf(task).length === 0 ? `**${task.id}**` : `step ${stepAtOf(task) + 1} of **${task.id}**`} here. It stays in the queue.`
    }

    if (verb === 'steps') {
      return questionText(task, all, held, now, walk, true)
    }

    const steps = stepsOf(task)

    if (steps.length === 0) {
      return `**${task.id}** has no steps listed. \`/docket done\` when it is done.`
    }

    const which = rest(named).trim().toLowerCase()

    if (verb === 'tick' || verb === 'untick') {
      const numbers = /^\d+([\s,]+\d+)*$/.test(which) ? [...new Set(which.split(/[\s,]+/).map(Number))] : []

      if (numbers.length === 0 || numbers.some(n => n < 1 || n > steps.length)) {
        return `Nothing was done: say which steps of **${task.id}**, 1 to ${steps.length}, as in \`/docket ${verb} 2\` or \`/docket ${verb} ${task.id} 1,3\`.`
      }

      await markSteps($, task, numbers.map(n => n - 1), verb === 'tick')
      const after = await readQuestions($)
      const marked = after.find(one => one.id === task.id)

      return marked === undefined ? `Nothing was done: ${await goneText($, task.id)}` : questionText(marked, after, held, now, walk, true)
    }

    if (which !== '' && which !== 'back') {
      return `Nothing was done: \`/docket step\` goes to the next step, \`/docket step back\` to the one before. It takes no "${oneLine(which, 40)}".`
    }

    const isBack = which === 'back'
    const from = stepAtOf(task)
    const to = isBack ? from - 1 : from + 1

    if (to < 0) {
      return `**${task.id}** is on its first step: ${steps[0] ?? ''}`
    }

    if (to >= steps.length) {
      return `That was the last step of **${task.id}**. \`/docket done\` tells Claude, with a note if you like.`
    }

    await stepTo($, task, to)

    return `**${task.id}** · step ${to + 1} of ${steps.length}: ${steps[to] ?? ''}${to === steps.length - 1 ? '\n\nThe last one. `/docket done` when it is done.' : '\n\n`/docket step` for the next, `/docket stuck` if this one stops you.'}`
  }

  if (verb === 'answer' || verb === 'a' || verb === 'correct') {
    const named = isId(words[1]) ? words[1] : undefined
    const question = await target(named)

    if (typeof question === 'string') {
      return question
    }

    if (isTask(question)) {
      return `**${question.id}** is something to do, not a question. \`/docket done ${question.id}\` when it is done, or \`/docket cant ${question.id} <why>\`.`
    }

    // The words as typed, after the verb and the id: not the split words, so
    // the answer keeps its own spacing.
    const typed = args
      .trim()
      .replace(/^\S+\s*/, '')
      .replace(named === undefined ? /^/ : /^\S+\s*/, '')
    const read1 = replyFrom(question, typed)

    if ('problem' in read1) {
      return read1.problem
    }

    // Claude may have built on its guess: the person confirms they mean it.
    if (question.status === 'assumed' && verb !== 'correct') {
      return `**${question.id}** is one Claude moved on from: it went ahead with "${question.assumption}" and may have built on it. Your answer would reach it as a correction. To send it as one: \`/docket correct ${question.id} ${typed}\``
    }

    const done = await respondTo($, question, read1.reply, 'command')

    if (done.isGone) {
      return andNext(`Nothing was sent: ${await goneText($, question.id)}`)
    }

    if (done.isBack) {
      return undelivered(question.group === undefined || question.isDeferred === true ? `**${question.id}**` : `The group "${question.group}"`)
    }

    if (done.isHeld) {
      return andNext(
        `Held for the group "${question.group}": **${question.id}** ${read1.reply}. It is sent when the group's other questions are answered, or with \`/docket send ${question.group}\`.`,
      )
    }

    return andNext(
      done.sent > 1
        ? `Sent the group "${question.group}" to Claude: ${done.sent} answers.`
        : `Sent to Claude: **${question.id}** ${read1.reply}`,
    )
  }

  if (verb === 'change') {
    // Named, never guessed: what is on show is a question still waiting.
    if (!isId(words[1])) {
      return 'Nothing was done: `/docket change q3` names the question whose answer to change.'
    }

    const id = words[1].toLowerCase()
    const waiting = find(id)

    if (waiting !== undefined) {
      return `Nothing was done: **${waiting.id}** is still in the queue. ${waiting.status === 'assumed' ? `\`/docket correct ${waiting.id} <your answer>\` corrects what Claude went with.` : `\`/docket ${isTask(waiting) ? 'done' : 'answer'} ${waiting.id}\` answers it.`}`
    }

    const past = (await read($, history)).find(one => one.id === id)

    if (past === undefined || !isChangeable(past, all)) {
      return `Nothing was done: **${id}** has no answer of yours that can be changed here. Say it in the chat.`
    }

    const typed = rest(id)

    if (typed.trim() === '') {
      return changeText(past)
    }

    const said = replyFrom({ id, options: past.options ?? [], isMulti: past.isMulti === true }, typed, 'change')

    if ('problem' in said) {
      return said.problem
    }

    const became = await changeAnswer($, id, said.reply, 'command')

    return became === 'sent'
      ? `Sent to Claude: **${id}** is now ${said.reply}. It is told to rework what depended on the earlier answer.`
      : became === 'back'
        ? `Claude could not be told, so your earlier answer to **${id}** stands.`
        : became === 'same'
          ? `Nothing was sent: that is already your answer to **${id}**.`
          : `Nothing was done: **${id}** can no longer be changed here. Say it in the chat.`
  }

  if (verb === 'accept') {
    const named = words.slice(1)

    // A group's title: its picks are read before they are sent.
    if (named.length > 0 && !named.every(isId)) {
      const title = args.trim().replace(/^\S+\s*/, '')
      const members = all.filter(one => one.group?.toLowerCase() === title.toLowerCase())

      if (members.length === 0) {
        return `Nothing was done: no group is called "${title}". \`/docket accept q3\` answers one question with Claude's pick.`
      }

      const able = pickable(members, held, await read($, notes), await read($, picked))

      return able.length === 0
        ? `Nothing in "${title}" can be answered so: a question needs a pick of Claude's, no answer begun, and not to be hard to undo.`
        : [
            `Claude's picks in "${title}":`,
            ...able.map(one => `- **${one.id}** · ${one.text} **${one.pick}**`),
            '',
            `To answer with them: \`/docket accept ${able.map(one => one.id).join(' ')}\``,
          ].join('\n')
    }

    if (named.length > 1) {
      const wanted = named.map(id => id.toLowerCase())
      const able = all.filter(one => wanted.includes(one.id) && isWaiting(one) && one.pick !== undefined && one.isHardToUndo !== true && held[one.id] === undefined)
      const left = wanted.filter(id => !able.some(one => one.id === id))

      // All or none: a list that has changed since it was read is read again.
      if (left.length > 0) {
        return `Nothing was done: ${left.map(id => `**${id}**`).join(', ')} can't be answered along with others. It is gone, answered, has no pick of Claude's, or is hard to undo and needs an answer of its own.`
      }

      await acceptPicks($, able, 'command')
      const after = await readQuestions($)
      const heldNow = await read($, drafts)
      const waits = able.filter(one => after.some(now => now.id === one.id))
      const isKept = waits.every(one => heldNow[one.id] === one.pick)

      return andNext(
        waits.length === 0
          ? `Sent Claude's picks as your answers: ${able.map(one => `**${one.id}** ${one.pick}`).join('; ')}`
          : isKept
            ? `Answered with Claude's picks: ${able.map(one => `**${one.id}**`).join(', ')}. Held until the rest of the group is answered: ${waits.map(one => `**${one.id}**`).join(', ')}.`
            : undelivered(waits.map(one => `**${one.id}**`).join(', ')),
      )
    }

    const question = await target(named[0])

    if (typeof question === 'string') {
      return question
    }

    if (question.status !== 'open' || question.pick === undefined) {
      return `Nothing was done: ${question.status === 'open' ? `Claude gave no pick for **${question.id}**.` : `Claude already went ahead with its own answer to **${question.id}**.`}`
    }

    const done = await respondTo($, question, question.pick, 'command')

    return done.isGone
      ? andNext(`Nothing was sent: ${await goneText($, question.id)}`)
      : done.isBack
        ? undelivered(question.group === undefined || question.isDeferred === true ? `**${question.id}**` : `The group "${question.group}"`)
        : andNext(`${done.isHeld ? `Held for the group "${question.group}"` : 'Sent to Claude'}: **${question.id}** ${question.pick}`)
  }

  if (verb === 'defer' || verb === 'dismiss' || verb === 'discuss' || verb === 'back') {
    // A word it doesn't know may change what was meant: "dismiss all".
    if (words.length > 2 || (words[1] !== undefined && !isId(words[1]))) {
      return `Nothing was done: \`/docket ${verb}\` takes one id, as \`/docket ${verb} q3\`, or nothing for the question on show.`
    }

    const question = await target(words[1])

    if (typeof question === 'string') {
      return question
    }

    if (verb === 'discuss') {
      await discussQuestion($, question, 'command')

      return `Asked Claude to talk **${question.id}** through here. It stays in the queue.`
    }

    if (verb === 'dismiss' && isTask(question)) {
      return `A task Claude cannot do itself does not go away by being dismissed. \`/docket cant ${question.id} <why>\` tells Claude to find another way, and \`/docket defer ${question.id}\` sets it aside.`
    }

    if (verb === 'dismiss') {
      await dismissQuestion($, question, 'command')

      return andNext(
        question.status === 'open'
          ? `Dismissed **${question.id}**, and Claude is told. \`/docket change ${question.id} <your answer>\` answers it after all.`
          : `Dismissed **${question.id}**.`,
      )
    }

    if (question.status !== 'open') {
      return `**${question.id}** is one Claude moved on from. Answer it or dismiss it.`
    }

    if (verb === 'back') {
      await deferQuestion($, question, false, 'command')

      return `**${question.id}** is back in the queue.`
    }

    await deferQuestion($, question, true, 'command')

    return andNext(`Deferred **${question.id}**. \`/docket back ${question.id}\` brings it back.`)
  }

  if (verb === 'files' || verb === 'file') {
    const named = isId(words[1]) ? words[1] : undefined
    const what = (words[named === undefined ? 1 : 2] ?? '').toLowerCase()

    // To take off or send again, the question is named: which one is on show is easily mistaken.
    if (!['', 'remove', 'again'].includes(what) || (what !== '' && named === undefined)) {
      return 'Nothing was done: `/docket files q3` shows a question\'s files, `/docket files q3 remove` takes them off, and `/docket files q3 again` uploads them again.'
    }

    const question = await target(named, false)

    if (typeof question === 'string') {
      return question
    }

    if (what !== '') {
      return what === 'remove' ? removeFiles($, question.id) : retryFiles($, question.id)
    }

    const files = question.files

    if (files === undefined) {
      return `**${question.id}** has no files.`
    }

    const upload = (await read($, uploads))[files.bundle]
    const page = upload?.items.some(one => one.state === 'ready') === true ? pageOf(question.id) : undefined

    return [
      `**${question.id}** · ${count(files.items.length, 'file')}`,
      '',
      ...files.items.map((file, at) => `- **${file.label}** · ${sizeText(file.size)} · ${standingText(files, upload, at)} · \`${file.path}\``),
      ...(page === undefined ? [] : ['', `[${files.vote === undefined && files.hasComments !== true ? 'Open them' : `Open them, ${askedOf(files)},`} on your docket page](${page})`]),
    ].join('\n')
  }

  if (verb === 'unanswer') {
    // Named, never guessed: after an answer the one on show is already the next.
    if (!isId(words[1]) || words.length > 2) {
      return 'Nothing was done: `/docket unanswer q3` names the question whose held answer to take back.'
    }

    const question = find(words[1])

    if (question === undefined) {
      return `Nothing was done: ${await goneText($, words[1])}`
    }

    if (!(await takeBack($, question.id))) {
      return `Nothing was done: **${question.id}** has no answer held here.`
    }

    await update($, cursor, () => question.id)

    return `Took back your answer to **${question.id}**. Its group waits for a new one.`
  }

  if (verb === 'clear') {
    if (words.length > 1) {
      return 'Nothing was done: `/docket clear` takes no other words. It removes every question Claude moved on from. For one, use `/docket dismiss q3`.'
    }

    const cleared = await clearMovedOn($)

    return cleared.length === 0
      ? 'There was nothing to clear: Claude has not moved on from any question here.'
      : `Cleared ${cleared.map(one => `**${one.id}**`).join(', ')}. Claude is not told, since it already went ahead.`
  }

  if (verb === 'check') {
    if (await read($, isOff)) {
      return 'Nothing was asked: CC-Docket is switched off here. `/docket on` switches it back.'
    }

    await post($, { text: checkText('typed /docket check'), back: [], kept: {} }, 'command')

    return 'Asked Claude to look for decisions it has been guessing at. Any it finds are queued here.'
  }

  if (verb === 'send') {
    const title = args.trim().replace(/^\S+\s*/, '')
    const group = [...new Set(all.flatMap(one => one.group ?? []))].find(
      one => one.toLowerCase() === title.toLowerCase(),
    )

    if (group === undefined) {
      return `No group is called "${title}". \`/docket list\` shows the groups.`
    }

    const sent = await settleGroup($, group, true, 'command')

    return sent === 'back'
      ? undelivered(`The group "${group}"`)
      : sent === 0
      ? `Nothing in "${group}" has an answer yet.`
      : andNext(`Sent the group "${group}" to Claude: ${count(sent, 'answer')}.`)
  }

  return `\`/docket ${verb}\` is not a command.\n\n${HELP}`
}
