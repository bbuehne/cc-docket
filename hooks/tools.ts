// The tools Claude calls: ask, task, assume, resolve, adjust and hold.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, ToolCallResult } from 'claude-code'
import { settleGroupOf } from './answers'
import { addQuestion, inTurn, updateQuestions } from './changes'
import { goneText } from './mods'
import { notifyAway } from './notify'
import {
  AGENT_CAP,
  FULL,
  GROUP_CAP,
  OPEN_CAP,
  OPTIONS_CAP,
  STEP_CAP,
  STEP_LENGTH,
  asMode,
  asOptions,
  asPriority,
  draftsNow,
  hasRoomFor,
  heldAnswerNote,
  isOthers,
  isTask,
  isTierKey,
  modeOf,
  notYours,
  noted,
  readQuestions,
} from './queue'
import { remember, takeQuestions } from './sending'
import { attachFiles, dropUnfinished, forgetFiles } from './server/files'
import { START } from './start'
import { asText, codeLine, cut, oneLine, prose } from './text'
import type { Mode, Question } from '../types'

// The session's state read or written here. Each file has to name its own.
const counter = atom({ plugin: 'cc-docket', key: 'counter' } as const, START.counter)
const history = atom({ plugin: 'cc-docket', key: 'history' } as const, START.history)
const elsewhere = atom({ plugin: 'cc-docket', key: 'elsewhere' } as const, START.elsewhere)
const taskCounter = atom({ plugin: 'cc-docket', key: 'taskCounter' } as const, START.taskCounter)
const isOff = atom({ plugin: 'cc-docket', key: 'isOff' } as const, START.isOff)
const hasAskedThisTurn = atom({ plugin: 'cc-docket', key: 'hasAskedThisTurn' } as const, START.hasAskedThisTurn)
const tiers = atom({ plugin: 'cc-docket', key: 'tiers' } as const, START.tiers)

/** What Claude gave a tool: its fields as they came, none of them trusted, and which subagent called, if one did. */
type Given = { readonly agentId?: string; readonly [field: string]: unknown }

export async function runAsk($: EngineInterface, e: Given): Promise<ToolCallResult> {
  if (await read($, isOff)) {
    return {
      deny: 'The user has switched CC-Docket off. Ask what you need in your reply instead.',
    }
  }

  const text = oneLine(e.question, 300)

  if (text === '') {
    return { deny: '`question` is required and must not be blank.' }
  }

  const vote = e.fileVote === 'one' || e.fileVote === 'each' ? e.fileVote : undefined
  const hasComments = e.fileComments === true

  if ((vote !== undefined || hasComments) && (!Array.isArray(e.files) || e.files.length === 0)) {
    return { deny: 'Not queued. `fileVote` and `fileComments` are about `files`, and there are none.' }
  }

  if (vote === 'each' && asOptions(e.options).length > 0) {
    return { deny: 'Not queued. With `fileVote` "each" the user says yes or no to every file: leave `options` out.' }
  }

  // Asked for and never supposed: taking silence for "easy" would let Claude guess what can't be taken back.
  if (e.undo !== 'easy' && e.undo !== 'hard') {
    return {
      deny: 'Not queued. Say with `undo` whether the choice can be taken back once you have acted on it: "easy" or "hard". When you can\'t tell, "hard".',
    }
  }

  const isHard = e.undo === 'hard'
  const priority = asPriority(e.priority)
  const wanted = asMode(e.ifUnanswered)
  // What is hard to undo is never guessed, whatever else was asked for.
  const mode: Mode = isHard && wanted === 'assume' ? 'wait' : wanted
  const blocks = oneLine(e.blocks, 120)
  const agentId = e.agentId
  // A subagent may queue only what holds work up, says what, and says why it
  // cannot decide: the person's attention is the scarce thing here.
  const elsewhere =
    'Decide it yourself and record the decision with assume({ question, assumption }), or raise it in your final report.'

  if (agentId !== undefined) {
    if (mode === 'assume') {
      return {
        deny: `A subagent may queue only a question that holds work up: set ifUnanswered to "wait" or "blocked". ${elsewhere}`,
      }
    }

    if (blocks === '' || oneLine(e.whyNotDecide, 300) === '') {
      return {
        deny: `From a subagent, \`blocks\` (the work held up) and \`whyNotDecide\` are both required. ${elsewhere}`,
      }
    }
  }

  const group = oneLine(e.group, 60)
  const why = oneLine(e.whyNotDecide, 300)
  const pick = oneLine(e.recommend, 80)
  const because = oneLine(e.because, 200)
  const attached = await attachFiles($, e.files)

  if (typeof attached === 'string') {
    return { deny: `Not queued. ${attached} Put that right, or ask without the file.` }
  }

  const labels = attached.files?.items.map(one => one.label) ?? []

  // A vote comes back by label, so each must name one file.
  if (vote !== undefined && new Set(labels).size < labels.length) {
    forgetFiles(attached.files)

    return { deny: 'Not queued. In a vote every file needs a `label` of its own.' }
  }

  // Choosing a file is choosing an option too: so it is in the pane, and in an app that shows no votes.
  const options = vote === 'one'
    ? [...labels, ...asOptions(e.options, labels.length + OPTIONS_CAP).filter(one => !labels.includes(one)).slice(0, OPTIONS_CAP)]
    : asOptions(e.options)

  const askedAt = await $.clock.now()
  const asked: Omit<Question, 'id'> = {
    text,
    context: [prose(e.context, 1500), why === '' ? '' : `Why it needs you: ${why}`]
      .filter(Boolean)
      .join('\n'),
    options,
    isMulti: vote !== 'one' && e.multiSelect === true && options.length > 1,
    priority,
    status: 'open' as const,
    assumption: '',
    mode,
    ...(blocks !== ''
      ? mode === 'assume'
        ? {}
        : { blocks }
      : mode === 'blocked'
        ? { blocks: 'everything' }
        : {}),
    ...(agentId === undefined ? {} : { agentId }),
    ...(group === '' ? {} : { group }),
    askedAt,
    ...(pick === '' ? {} : { pick }),
    ...(pick === '' || because === '' ? {} : { why: because }),
    ...(isHard ? { isHardToUndo: true as const } : {}),
    ...(attached.files === undefined
      ? {}
      : { files: { ...attached.files, ...(vote === undefined ? {} : { vote }), ...(hasComments ? { hasComments } : {}) } }),
  }

  // Looked at before the question gets a number, and again as it goes in.
  const problemWith = (list: readonly Question[]): string | undefined => {
    const open = list.filter(one => one.status === 'open')
    const mine = open.filter(one => agentId !== undefined && one.agentId === agentId)

    if (open.length >= OPEN_CAP) {
      return `${OPEN_CAP} questions are already waiting on the user, which is the limit. Decide this one yourself and record it with assume({ question, assumption }), or wait until some are answered.`
    }

    if (mine.length >= AGENT_CAP) {
      return `You already have ${AGENT_CAP} unanswered questions queued (${mine.map(one => one.id).join(', ')}). ${elsewhere}`
    }

    if (group !== '' && open.filter(one => one.group === group).length >= GROUP_CAP) {
      return `The group "${group}" already holds ${GROUP_CAP} unanswered questions, which is its limit. Queue this one alone or under another group.`
    }

    return hasRoomFor(list, [{ ...asked, id: 'q00000' }])
      ? undefined
      : `${FULL} Decide this one yourself and record it with assume({ question, assumption }), or wait until some are answered.`
  }
  const early = problemWith(await readQuestions($))

  if (early !== undefined) {
    forgetFiles(attached.files)

    return { deny: early }
  }

  let id = ''
  await update($, counter, n => {
    id = `q${n + 1}`

    return n + 1
  }, { lasts: 'transcript' })
  const late = await addQuestion($, { ...asked, id }, problemWith)

  if (late !== undefined) {
    forgetFiles(attached.files)

    return { deny: late }
  }

  // The main conversation hears of a subagent's question in one line: it may
  // already know the answer, and it is the one that passes the answer on.
  if (agentId !== undefined) {
    await $.session
      .append({
        message: {
          type: 'user',
          content: [
            {
              type: 'text',
              text: `A subagent (${agentId}) queued question ${id} for the user: "${text}" (${mode}; holds up: ${blocks}). If you already know the answer, tell that agent and call resolve. The user's answer will come to you to pass on.`,
            },
          ],
        },
      })
      .catch(() => undefined)
  }

  // A new question puts the tiers back on the default, where only the
  // highest one with questions in it is open: what the person opened or
  // closed by hand was for the list as it stood.
  await update($, tiers, map =>
    Object.fromEntries(Object.entries(map).filter(([key]) => !isTierKey(key))),
    { lasts: 'transcript' },
  )

  await update($, hasAskedThisTurn, () => true)
  $.ui.toast(`Question queued: ${cut(text, 80)}`)

  if (mode === 'blocked') {
    await notifyAway($, `Claude is stopped on a question: ${text}`)
  }

  return {
    result: id,
    content: [
      {
        type: 'text',
        text:
          agentId !== undefined
            ? `Queued as ${id}. The answer goes to the main conversation, which passes it on to you. ${mode === 'blocked' ? 'Finish what you can and say in your report that this is unanswered.' : 'Keep working on what does not depend on it, and do not guess it.'}`
            : group !== ''
              ? `Queued as ${id} in the group "${group}". The group's answers arrive together, as one message.`
            : mode === 'assume'
              ? `Queued as ${id}. Keep working; the answer will arrive as a message naming ${id}. If you go ahead without it, call assume.`
              : `Queued as ${id}. The answer will arrive as a message naming ${id}. Do not guess this one.`,
      },
      ...(mode === wanted
        ? []
        : [{ type: 'text' as const, text: 'It is hard to undo, so it waits for the user: never guess it, and carry on with what does not depend on it.' }]),
      ...(attached.note === '' ? [] : [{ type: 'text' as const, text: attached.note }]),
      ...(vote === undefined && !hasComments
        ? []
        : [{
            type: 'text' as const,
            text: attached.files?.bundle === ''
              ? 'So there is nowhere to vote or comment on them: the user answers in their own words.'
              : `${vote === 'each' ? 'The votes come as words, file by file ("Map: no. Labels too small")' : 'What they say of a file comes as words ("About Voice 1: too bright")'}. They may answer in their own words instead${vote === 'one' && hasComments ? ', or choose without a comment' : ''}.`,
          }]),
    ],
  }
}

export async function runTask($: EngineInterface, e: Given): Promise<ToolCallResult> {
  if (await read($, isOff)) {
    return {
      deny: 'The user has switched CC-Docket off. Say what you need done in your reply instead.',
    }
  }

  const text = oneLine(e.task, 300)

  if (text === '') {
    return { deny: '`task` is required and must not be blank.' }
  }

  const steps = (Array.isArray(e.steps) ? e.steps : [])
    .map(step => codeLine(step, STEP_LENGTH))
    .filter(step => step !== '')
    .slice(0, STEP_CAP)
  const mode: Mode = e.ifUndone === 'blocked' ? 'blocked' : 'wait'
  const blocks = oneLine(e.blocks, 120)
  const check = oneLine(e.check, 200)
  const agentId = e.agentId

  if (agentId !== undefined && blocks === '') {
    return { deny: 'From a subagent, `blocks` (the work held up) is required.' }
  }

  const attached = await attachFiles($, e.files)

  if (typeof attached === 'string') {
    return { deny: `Not queued. ${attached} Put that right, or queue it without the file.` }
  }

  const askedAt = await $.clock.now()
  const asked: Omit<Question, 'id'> = {
    text,
    context: prose(e.why, 1500),
    options: [],
    isMulti: false,
    kind: 'task' as const,
    ...(steps.length === 0 ? {} : { steps }),
    ...(check === '' ? {} : { check }),
    priority: asPriority(e.priority),
    status: 'open' as const,
    assumption: '',
    mode,
    ...(blocks !== '' ? { blocks } : mode === 'blocked' ? { blocks: 'everything' } : {}),
    ...(agentId === undefined ? {} : { agentId }),
    askedAt,
    ...(attached.files === undefined ? {} : { files: attached.files }),
  }

  // As for `ask`: looked at now, and again as it goes in.
  const problemWith = (list: readonly Question[]): string | undefined => {
    const open = list.filter(one => one.status === 'open')
    const mine = open.filter(one => agentId !== undefined && one.agentId === agentId)

    if (open.length >= OPEN_CAP) {
      return `${OPEN_CAP} things are already waiting on the user, which is the limit. Say what you need done in your reply instead.`
    }

    if (mine.length >= AGENT_CAP) {
      return `You already have ${AGENT_CAP} things queued for the user (${mine.map(one => one.id).join(', ')}). Raise this one in your final report.`
    }

    return hasRoomFor(list, [{ ...asked, id: 't00000' }]) ? undefined : `${FULL} Say what you need done in your reply instead.`
  }
  const early = problemWith(await readQuestions($))

  if (early !== undefined) {
    forgetFiles(attached.files)

    return { deny: early }
  }

  let id = ''
  await update($, taskCounter, n => {
    id = `t${n + 1}`

    return n + 1
  }, { lasts: 'transcript' })
  const late = await addQuestion($, { ...asked, id }, problemWith)

  if (late !== undefined) {
    forgetFiles(attached.files)

    return { deny: late }
  }

  if (agentId !== undefined) {
    await $.session
      .append({
        message: {
          type: 'user',
          content: [
            {
              type: 'text',
              text: `A subagent (${agentId}) queued task ${id} for the user: "${text}" (${mode}; holds up: ${blocks}). If it is something you can do yourself, do it and call resolve. Word that it is done will come to you: pass it on to that agent.`,
            },
          ],
        },
      })
      .catch(() => undefined)
  }

  await update($, hasAskedThisTurn, () => true)
  $.ui.toast(`For you to do: ${cut(text, 80)}`)

  if (mode === 'blocked') {
    await notifyAway($, `Claude needs you to do something: ${text}`)
  }

  return {
    result: id,
    content: [
      {
        type: 'text',
        text: `Queued as ${id} for the user to do. A message naming ${id} arrives when they have done it or say they cannot. ${
          agentId !== undefined
            ? 'It goes to the main conversation, which passes it on to you. Finish what you can and say in your report what waits on it.'
            : mode === 'blocked'
              ? 'That work has stopped until then; carry on with anything else.'
              : 'Carry on with what does not need it.'
        } Say in your reply that you have queued it and what it is.`,
      },
      ...(attached.note === '' ? [] : [{ type: 'text' as const, text: attached.note }]),
    ],
  }
}

export async function runAssume($: EngineInterface, e: Given): Promise<ToolCallResult> {
  const stated = oneLine(e.assumption, 400)
  const queued = (await readQuestions($)).find(
    one => one.id === asText(e.id),
  )
  // Left out, the assumption is what Claude said it would pick when it asked.
  const assumption =
    stated !== '' || queued?.pick === undefined
      ? stated
      : `${queued.pick}${queued.why === undefined ? '' : ` (${queued.why})`}`

  if (assumption === '') {
    return { deny: '`assumption` is required and must not be blank.' }
  }

  // No id: a decision made without queueing first, recorded so the person
  // can still see it and overrule it.
  if (asText(e.id) === '') {
    const text = oneLine(e.question, 300)

    if (text === '') {
      return { deny: 'Give the `id` of a queued question, or the `question` you decided.' }
    }

    const decidedAt = await $.clock.now()
    let made = ''
    await update($, counter, n => {
      made = `q${n + 1}`

      return n + 1
    }, { lasts: 'transcript' })
    const agentId = e.agentId
    await updateQuestions($, list => [
      ...list,
      {
        id: made,
        text,
        context: '',
        options: [],
        isMulti: false,
        priority: 'low' as const,
        status: 'assumed' as const,
        assumption,
        ...(agentId === undefined ? {} : { agentId }),
        askedAt: decidedAt,
      },
    ])
    await update(
      $,
      history,
      list =>
        noted(list, {
          id: made,
          text,
          kind: 'assumed',
          outcome: `Claude chose: ${assumption}`,
          at: decidedAt,
        }),
      { lasts: 'transcript' },
    )

    // With the queue full of what waits on the person, there is no room to list it.
    const isListed = (await readQuestions($)).some(one => one.id === made)

    return {
      result: made,
      content: [{ type: 'text', text: isListed ? `Recorded as ${made}.` : `Recorded as ${made}, in the record of decisions only: the queue is full, so the user can't overrule it from the list. Say it in your reply.` }],
    }
  }

  const id = asText(e.id)
  const found = (await readQuestions($)).find(one => one.id === id)

  if (found === undefined) {
    return { deny: `No queued question has the id "${id}".` }
  }

  if (isOthers(e.agentId, found)) {
    return { deny: notYours(id) }
  }

  // A question marked wait or blocked is one a guess is too costly for. The
  // one way past is a subagent that finished: whatever it did, it did.
  if (modeOf(found) !== 'assume' && found.orphan === undefined) {
    return {
      deny: `${id} was queued as "${modeOf(found)}": it waits for the user's answer and is not to be guessed.`,
    }
  }

  // The person may answer at this very moment: whether they have is looked
  // at, and the question moved on, in one turn.
  const refused = await inTurn(async () => {
    const answered = (await draftsNow($))[id]

    if (answered !== undefined) {
      return heldAnswerNote(found, answered)
    }

    let isThere = false
    await updateQuestions($, list => {
      isThere = list.some(one => one.id === id)

      return list.map(one =>
        one.id === id
          ? { ...one, status: 'assumed' as const, assumption, orphan: undefined }
          : one,
      )
    })

    return isThere ? undefined : goneText($, id)
  })

  if (refused !== undefined) {
    return { deny: refused }
  }

  await remember($, found, 'assumed', `Claude chose: ${assumption}`)
  // Its group no longer waits for it: what the person answered may go now.
  await settleGroupOf($, found, 'press')

  return {
    result: id,
    content: [{ type: 'text', text: `Demoted ${id} to a notification.` }],
  }
}

export async function runResolve($: EngineInterface, e: Given): Promise<ToolCallResult> {
  const id = asText(e.id)
  const found = (await readQuestions($)).find(one => one.id === id)

  if (found === undefined) {
    return { deny: `No queued question has the id "${id}".` }
  }

  if (isOthers(e.agentId, found)) {
    return { deny: notYours(id) }
  }

  // As for `assume`: looked at and taken in one turn.
  const taken = await inTurn(async () => {
    const answered = (await draftsNow($))[id]

    return answered !== undefined
      ? heldAnswerNote(found, answered)
      : (await takeQuestions($, [id]))[0] ?? goneText($, id)
  })

  if (typeof taken === 'string') {
    return { deny: taken }
  }

  await dropUnfinished($, taken)
  await remember($, taken, 'settled', 'Settled in chat')
  // Its group no longer waits for it: what the person answered may go now.
  await settleGroupOf($, taken, 'press')

  return {
    result: id,
    content: [{ type: 'text', text: `Removed ${id} from the queue.` }],
  }
}

export async function runAdjust($: EngineInterface, e: Given): Promise<ToolCallResult> {
  const id = asText(e.id)
  const found = (await readQuestions($)).find(one => one.id === id)

  if (found === undefined || found.status !== 'open') {
    return { deny: `No question waiting on the user has the id "${id}".` }
  }

  // Ranking one question against the rest is for whoever sees them all.
  if (e.agentId !== undefined) {
    return { deny: 'Only the main conversation re-ranks queued questions.' }
  }

  // Only the person can do a task, so there is nothing to guess at.
  if (isTask(found) && e.ifUnanswered === 'assume') {
    return { deny: `${id} is a task for the user, so it can't be guessed: use wait or blocked. If it is no longer needed, call resolve.` }
  }

  if (found.isHardToUndo === true && e.ifUnanswered === 'assume') {
    return { deny: `${id} is hard to undo, so it can't be guessed: use wait or blocked.` }
  }

  const priority = e.priority === undefined ? found.priority : asPriority(e.priority)
  const mode = e.ifUnanswered === undefined ? modeOf(found) : asMode(e.ifUnanswered)
  const blocks =
    mode === 'assume'
      ? undefined
      : oneLine(e.blocks, 120) || found.blocks || 'everything'

  if (
    priority === found.priority &&
    mode === modeOf(found) &&
    blocks === found.blocks
  ) {
    return { deny: `Nothing to change: give a priority, ifUnanswered or blocks that differs from what ${id} has.` }
  }

  await updateQuestions($,
    list =>
      list.map(one => (one.id === id ? { ...one, priority, mode, blocks } : one)))

  // Work that was going on around the question has now stopped on it.
  if (mode === 'blocked' && modeOf(found) !== 'blocked') {
    await notifyAway($, `Claude is stopped on a question: ${found.text}`)
  }

  // The list's order changed: the tiers go back on the default.
  await update(
    $,
    tiers,
    map =>
      Object.fromEntries(
        Object.entries(map).filter(([key]) => !isTierKey(key)),
      ),
    { lasts: 'transcript' },
  )

  return {
    result: id,
    content: [
      {
        type: 'text',
        text: `${id} is now ${priority} priority, ${mode}${blocks === undefined ? '' : `, holding up: ${blocks}`}.`,
      },
    ],
  }
}

export async function runHold($: EngineInterface, e: Given): Promise<ToolCallResult> {
  const id = asText(e.id)
  const found = (await readQuestions($)).find(one => one.id === id)

  if (found === undefined) {
    return { deny: `No queued question has the id "${id}".` }
  }

  if (found.orphan === undefined) {
    return { deny: `${id} was not left behind by a finished subagent.` }
  }

  await updateQuestions($, list =>
    list.map(one => (one.id === id ? { ...one, orphan: 'held' as const } : one)))

  return {
    result: id,
    content: [
      {
        type: 'text',
        text: `${id} is yours now. When the answer arrives, restart or redo: ${found.blocks ?? 'the work it held up'}.`,
      },
    ],
  }
}
