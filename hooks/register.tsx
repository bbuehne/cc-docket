import { atom, read, update } from 'claude-code'
import type { Color, EngineInterface, Register } from 'claude-code'
import { VERSION } from './version'
import { respondTo } from './answers'
import { updateQuestions } from './changes'
import { runDocket } from './docket-command'
import { loadTextSize } from './follow'
import { USAGE, USAGE_STAMP } from './instructions'
import {
  docketAnswer,
  docketDefer,
  docketDiscuss,
  docketFinish,
  docketOf,
  docketQueueOf,
  docketSend,
} from './mods'
import { ADJUST, ASK, ASK_STAKEHOLDERS, ASSUME, FEEDBACK_REPLY, FOLLOW, HOLD, LOOK, PANE, RESOLVE, TASK } from './names'
import { QUIET_MS, notifyAway } from './notify'
import { FOOT_GAP_MS, REPEATS, REPEATS_NAMED, closingQuestionOf, footListOf, pointsOf } from './nudges'
import { drawPane } from './pane'
import { PRIORITY_COLOR } from './pane-view'
import { openPane, placing } from './placement'
import { holdsBeads, projectRootFrom, topLevelFrom } from './projects'
import {
  OPEN_CAP,
  asOptions,
  byPriority,
  current,
  hasRoomFor,
  isBlocker,
  isTask,
  isTierKey,
  isWaiting,
  modeOf,
  readQuestions,
  waitingWords,
} from './queue'
import { ROW_TOOLS, queuedIdOf, rowLine, rowOf } from './rows'
import { flush, recoverLost, tryOutboxSoon } from './sending'
import { heldForTrust } from './server/apply'
import { configOf, connection } from './server/connection'
import { runFollow, runLook, takeDocketNews } from './server/dockets'
import { followMove, keepServerUp, startServer, stopServer } from './server/leaving-out'
import type { Link } from './server/link'
import { noteDocument, runFeedbackReply } from './server/feedback'
import { runAskStakeholders } from './server/stakeholders'
import { ENTRY, folderOf, publish, survey } from './sessions'
import { enlarged, levelNote, stamp } from './settings'
import type { Step } from './settings'
import { QUESTIONS_SHAPE, START } from './start'
import { asText, count, cut, oneLine, partsOf, prose } from './text'
import { runAdjust, runAsk, runAssume, runHold, runResolve, runTask } from './tools'
import type { Docket, DocketQueue, DocketSession, Parcel, Question } from '../types'

// The session's state read or written here. Each file has to name its own.
const questions = atom({ plugin: 'cc-docket', key: 'questions' } as const, [], { shape: QUESTIONS_SHAPE })
const outbox = atom({ plugin: 'cc-docket', key: 'outbox' } as const, START.outbox)
const counter = atom({ plugin: 'cc-docket', key: 'counter' } as const, START.counter)
const seen = atom({ plugin: 'cc-docket', key: 'seen' } as const, START.seen)
const tick = atom({ plugin: 'cc-docket', key: 'tick' } as const, START.tick)
const elsewhere = atom({ plugin: 'cc-docket', key: 'elsewhere' } as const, START.elsewhere)
const recentLines = atom({ plugin: 'cc-docket', key: 'recentLines' } as const, START.recentLines)
const repeated = atom({ plugin: 'cc-docket', key: 'repeated' } as const, START.repeated)
const textSize = atom({ plugin: 'cc-docket', key: 'textSize' } as const, START.textSize)
const drafts = atom({ plugin: 'cc-docket', key: 'drafts' } as const, START.drafts)
const level = atom({ plugin: 'cc-docket', key: 'level' } as const, START.level)
const isOff = atom({ plugin: 'cc-docket', key: 'isOff' } as const, START.isOff)
const heard = atom({ plugin: 'cc-docket', key: 'heard' } as const, START.heard)
const catching = atom({ plugin: 'cc-docket', key: 'catching' } as const, START.catching)
const lastActAt = atom({ plugin: 'cc-docket', key: 'lastActAt' } as const, START.lastActAt)
const hasAskedThisTurn = atom({ plugin: 'cc-docket', key: 'hasAskedThisTurn' } as const, START.hasAskedThisTurn)
const turnBeganAt = atom({ plugin: 'cc-docket', key: 'turnBeganAt' } as const, START.turnBeganAt)
const notes = atom({ plugin: 'cc-docket', key: 'notes' } as const, START.notes)
const announced = atom({ plugin: 'cc-docket', key: 'announced' } as const, START.announced)
const instructed = atom({ plugin: 'cc-docket', key: 'instructed' } as const, START.instructed)
const footNotedAt = atom({ plugin: 'cc-docket', key: 'footNotedAt' } as const, START.footNotedAt)
const tiers = atom({ plugin: 'cc-docket', key: 'tiers' } as const, START.tiers)

/**
 * The queue is kept with the conversation, so a resume brings back questions
 * whose subagent did not come back with it. Each is left for Claude to
 * settle, as one a finished agent leaves is.
 */
const markOrphans = async ($: EngineInterface): Promise<void> => {
  const running = await $.agent
    .list()
    .then(list => new Set(list.map(one => one.id)))
    .catch(() => undefined)

  if (running !== undefined) {
    await updateQuestions($, list =>
      list.map(one =>
        one.status === 'open' &&
        one.agentId !== undefined &&
        one.orphan === undefined &&
        !running.has(one.agentId)
          ? { ...one, orphan: 'unsettled' as const }
          : one,
      ),
    )
  }
}

// True from a /clear until the pane has been opened again by the first prompt
// after it: the last of three tries, for a surface that closes the pane late.
let isPaneOwed = false

/** Opens the pane again after a /clear, now and twice more as the surface settles. */
const reopenAfterClear = ($: EngineInterface): void => {
  isPaneOwed = true
  for (const ms of [0, 500, 2500]) {
    $.clock.after(ms, () => {
      void openPane($)
    })
  }
}

/** Whether the main conversation's turn is under way. */
let isTurnRunning = false

/** What Claude reads when a tool of the mod's failed: the reason, and what to do instead. */
const failedNote = (error: unknown, instead: string): string => {
  const message = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : ''

  return `CC-Docket failed on this call${message === '' ? '' : ` (${oneLine(message, 200)})`}. ${instead} Tell the user that CC-Docket had an error.`
}

export const register: Register = (on, options) => {
  connection.config = configOf(options)
  // `$.docket`, for other mods. The reads are closures over the engine
  // beneath; the writes are answered by the hooks below.
  on('engine.create', async ($, e, next) => {
    const beneath: Omit<EngineInterface, 'docket'> = await next(e)
    const isOpen = async (): Promise<boolean> =>
      (await beneath.state.get({ plugin: 'cc-docket', key: 'opensToMods' })).value === true
    const session = async (): Promise<DocketSession> => {
      const cwd = await beneath.session.cwd()
      const mainRoot = (await beneath.session.repo())?.root ?? null
      const hasBeads = (folder: string) => holdsBeads(folder, path => beneath.fs.exists(path))
      const detect = () => beneath.vcs.detect({ path: cwd })

      return {
        id: await beneath.session.id(),
        name: folderOf(cwd),
        cwd,
        root: await beneath.session.root(),
        repoRoot: await topLevelFrom(detect, mainRoot),
        project: await projectRootFrom(mainRoot, cwd, hasBeads),
      }
    }
    const queue = async (): Promise<DocketQueue> => {
      // Kept as the questions atom keeps it, in a wrapper naming its shape;
      // another shape is one this code cannot read, so nothing is offered.
      const stored = (await beneath.state.get({ plugin: 'cc-docket', key: 'questions' })).value
      const list = stored?.shape === QUESTIONS_SHAPE ? stored.value : []
      const held = (await beneath.state.get({ plugin: 'cc-docket', key: 'drafts' })).value ?? {}

      return docketQueueOf(list.map(current), held, await session())
    }

    return { ...beneath, docket: docketOf({ isOpen, session, queue }) }
  })

  on('docket.answer', async ($, e) => ({ value: await docketAnswer($, e) }))
  on('docket.discuss', async ($, e) => ({ value: await docketDiscuss($, e) }))
  on('docket.finish', async ($, e) => ({ value: await docketFinish($, e) }))
  on('docket.defer', async ($, e) => ({ value: await docketDefer($, e) }))
  on('docket.send', async ($, e) => ({ value: await docketSend($, e) }))

  on('session.start', async ($, e, next) => {
    await loadTextSize($)
    // Opened before anything else here: the registrations below are awaited
    // one by one, and the pane should not wait on them after a restart.
    await $.tool.register({
      name: 'adjust',
      title: 'Re-rank a queued question',
      description:
        'Changes a queued question after the fact: its priority, what you do without an answer, or the work it holds up. Use it when a question has become more or less urgent, or to re-rank a question a subagent queued against everything else. Give only what changes.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['id'],
        properties: {
          id: { type: 'string', description: 'The id of the question.' },
          priority: { type: 'string', enum: ['low', 'medium', 'high'] },
          ifUnanswered: { type: 'string', enum: ['assume', 'wait', 'blocked'] },
          blocks: {
            type: 'string',
            description: 'With wait or blocked: the work held up, in a few words.',
          },
        },
      },
      isDeferred: false,
    })
    void openPane($)
    // The pane shows how long ago each thing was asked or decided, and nothing
    // else redraws it as time passes: once a minute, this does.
    $.clock.every(60000, () => {
      void update($, tick, n => n + 1)
      // The same minute renews this session's entry and reads the others'.
      void publish($).then(() => survey($)).then(() => loadTextSize($)).then(() => keepServerUp($)).catch(() => undefined)
    })
    void publish($).then(() => survey($)).then(() => loadTextSize($))
    void loadTextSize($).then(() => startServer($))
    await $.command.register({
      name: 'docket',
      description: "Show CC-Docket, Claude's queue of questions for you (on | off switches it)",
    })
    await $.tool.register({
      name: 'task',
      title: 'Queue something only the user can do',
      description:
        'Queue something you need done that only the user can do, outside this session: merge a pull request, put a credential where it belongs, approve something in a console, plug in a device. Not for a question, which is `ask`. It is listed for them under "For you to do" with your steps; a message naming its id arrives when they have done it, or say they cannot. NEVER ask for the value of a password, key or token here: what the user types is kept in the transcript. Ask them to put it where it belongs and say when that is done. Returns the task id.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          task: { type: 'string', description: 'What to do, one line: "Merge pull request 42".' },
          why: { type: 'string', description: 'What it unblocks, and anything they need to know first. A few lines. Text to paste goes in backticks, or between lines of three backticks when it runs over several lines: it gets a Copy button.' },
          steps: {
            type: 'array',
            items: { type: 'string' },
            description:
              'The steps, in order, up to 12. Each is one thing the user can finish, saying exactly what to open, press or type and what they should then see. They may be shown one at a time, so no step should lean on the wording of another, or on anything else in the queue still being there. Put what they must paste or type exactly, such as a command, in backticks: it gets a Copy button. A step is one line, so several lines to paste go in `why`. Write a web address in full: it becomes a link.',
          },
          files: {
            type: 'array',
            description:
              'Files the user needs for the task, such as a picture of where to click. Each is a path on this computer and a short label. They are uploaded if the user has a server for files, and can then be opened from a phone too; otherwise the pane shows where they are. Formats that open everywhere: mp3 or m4a, png or jpg, pdf, and mp4 with H.264 video.',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['path'],
              properties: {
                path: { type: 'string', description: 'Where the file is, in full.' },
                label: { type: 'string', description: 'What to call it, a few words: "Voice 1". Use the same words in the question and its options.' },
              },
            },
          },
          check: {
            type: 'string',
            description:
              'How you will check it is done once they say so ("I will look for the merge commit on main"). Leave out if you cannot check.',
          },
          ifUndone: {
            type: 'string',
            enum: ['wait', 'blocked'],
            description:
              'wait (default): you keep working on what does not need it. blocked: the work named in `blocks` has stopped until it is done.',
          },
          blocks: { type: 'string', description: 'The work held up, in a few words, or "everything".' },
          priority: { type: 'string', enum: ['low', 'medium', 'high'], description: 'How urgent it is. Defaults to medium.' },
        },
        required: ['task'],
      },
      isDeferred: false,
    })
    await $.tool.register({
      name: 'ask',
      title: 'Queue a question',
      description:
        'Queue a question for the user without pausing your work. It is listed in their CC-Docket pane; their answer arrives later as a message naming the question id. Use it for a question you can keep working past. Returns the question id.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['question', 'undo'],
        properties: {
          question: { type: 'string', description: 'The question, one line.' },
          undo: {
            type: 'string',
            enum: ['easy', 'hard'],
            description:
              'Always say which. hard: once you have acted on the answer it can\'t be taken back, or only at a real cost, such as deleting data, sending something out, a release or a public name. The user sees it marked, and it always waits for them: never with `assume`. easy: it can be changed later with little lost. When you can\'t tell, hard.',
          },
          context: {
            type: 'string',
            description: 'A few lines the user reads when they expand it. Text to paste goes in backticks, or between lines of three backticks when it runs over several lines: it gets a Copy button. Web addresses become links.',
          },
          options: {
            type: 'array',
            items: { type: 'string' },
            description: 'Up to 6 suggested answers, each a button.',
          },
          multiSelect: {
            type: 'boolean',
            description:
              'True when several options can apply at once: the user ticks any number and sends them together. Defaults to false, where one press answers.',
          },
          priority: {
            type: 'string',
            enum: ['low', 'medium', 'high'],
            description: 'How urgent the answer is. Defaults to medium.',
          },
          ifUnanswered: {
            type: 'string',
            enum: ['assume', 'wait', 'blocked'],
            description:
              'What you do without an answer. assume (default): keep working, and go ahead on a guess if it goes stale. wait: keep working on other things but never guess this one, because a wrong guess is costly. blocked: the work named in `blocks` has stopped until the answer arrives.',
          },
          blocks: {
            type: 'string',
            description:
              'With wait or blocked: the work held up, in a few words ("the migration step", "auth refactor"), or "everything".',
          },
          group: {
            type: 'string',
            description:
              'A short title shared by questions that must be answered together, because one answer changes another or you cannot start until you have them all. The user answers them in one container and the answers arrive as a single message. At most 5 per group; use sparingly.',
          },
          recommend: {
            type: 'string',
            description:
              'What you would choose if you had to: the exact text of one of your options, or your own words. Give it whenever you have a lean. The user sees it before answering, and it is what you go with if you call assume without saying otherwise.',
          },
          because: {
            type: 'string',
            description: 'Why you would choose that, in a line.',
          },
          files: {
            type: 'array',
            description:
              'Files the user has to see or hear to answer: recordings to choose between, a screenshot, a PDF. Give them here and not only in your reply, where they scroll away. Each is a path on this computer and a short label. They are uploaded if the user has a server for files, and can then be opened from a phone too; otherwise the pane shows where they are. Formats that open everywhere: mp3 or m4a, png or jpg, pdf, and mp4 with H.264 video.',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['path'],
              properties: {
                path: { type: 'string', description: 'Where the file is, in full.' },
                label: { type: 'string', description: 'What to call it, a few words: "Voice 1". Use the same words in the question and its options.' },
              },
            },
          },
          fileVote: {
            type: 'string',
            enum: ['one', 'each'],
            description:
              'With files, what you want to know of them. one: which one the user chooses; every label becomes an option by itself, so give in `options` only what is no file, such as "Neither". each: yes or no to every file; give no `options`. Leave out when they are only to be looked at. Voting is on the page of the user\'s server.',
          },
          fileComments: {
            type: 'boolean',
            description: 'True for a box beside each file where the user can say what they think of it. With or without `fileVote`.',
          },
          whyNotDecide: {
            type: 'string',
            description:
              'Required from a subagent: why you cannot reasonably decide this yourself, in a line.',
          },
        },
      },
      isDeferred: false,
    })
    await $.tool.register({
      name: 'assume',
      title: 'Record an assumed answer',
      description:
        'Call when you stopped waiting on a queued question and went ahead with an answer of your own. The question stays in the pane, demoted to a notification that shows what you assumed; the user may still answer it. Not for a choice that is hard to undo: ask that one.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: {
            type: 'string',
            description:
              'The id `ask` returned. Leave out to record a decision you made without queueing a question first, and give `question` instead.',
          },
          question: {
            type: 'string',
            description:
              'Without `id`: the question you decided for yourself, one line.',
          },
          assumption: {
            type: 'string',
            description:
              'The answer you went with, and why, in a line. May be left out for a question you queued with `recommend`: that is then what is recorded.',
          },
        },
      },
      isDeferred: false,
    })
    await $.tool.register({
      name: 'resolve',
      title: 'Close a settled question',
      description:
        'Removes a queued question from the pane. Call it once a question was settled in conversation rather than answered in the pane, as after the user pressed "Let\'s discuss" and you reached an answer together. Not for a question you went ahead on alone: that is `assume`.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['id'],
        properties: {
          id: { type: 'string', description: 'The id `ask` returned.' },
        },
      },
      isDeferred: false,
    })
    await $.tool.register({
      name: 'hold',
      title: 'Take over a finished subagent\'s question',
      description:
        'Call when a subagent finished with a question still unanswered and the answer is still needed from the user. You take the question over: it stays queued, and when the answer arrives you restart or redo the work it blocks. If you can answer it yourself use `resolve`; if the agent went ahead on a guess use `assume`.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['id'],
        properties: {
          id: { type: 'string', description: 'The id of the question.' },
        },
      },
      isDeferred: false,
    })
    await markOrphans($)

    return next(e)
  })

  // A press, an entry or a pick on the pane is the person being there.
  on('ui.press', async ($, e, next) => {
    const now = await $.clock.now()
    await update($, lastActAt, () => now)

    return next(e)
  })
  on('ui.input', async ($, e, next) => {
    const now = await $.clock.now()
    await update($, lastActAt, () => now)

    return next(e)
  })

  on('command.run', { command: 'docket' }, ($, e) => runDocket($, e))

  // The session is going: its entry goes with it, so nobody waits on it.
  on('ui.close', async ($, e, next) => {
    if (e.id === PANE && e.origin.kind === 'person') {
      placing.isShut = true
    }

    return next(e)
  })

  on('session.end', async ($, e, next) => {
    await $.store.delete(`${ENTRY}${e.sessionId}`).catch(() => undefined)
    await stopServer($, true).catch(() => undefined)
    // What waited for a device's trust was for the session that ended. The
    // server offers it again when that one connects.
    heldForTrust.clear()
    // What stopped its link may not hold for the session that follows.
    connection.isHalted = false
    connection.hasSessionEnded = true

    const ended = await next(e)

    // A /clear ends the conversation and starts no new session, so nothing
    // else would open the pane again where the surface closed it.
    if (e.reason === 'clear') {
      reopenAfterClear($)
    }

    return ended
  })

  // The settings hooks hear a clear, and a resume inside a running session,
  // as a session starting, which the mod's own session.start does not: a
  // second chance to put the pane back, and the time to bring back what the
  // last session took down when it ended.
  on('classic.SessionStart', async ($, e, next) => {
    if (e.source === 'clear') {
      reopenAfterClear($)
    }

    // A conversation begun again after Claude Code closed. A plugin reload is
    // not one: what was on its way then still is.
    if (e.source === 'startup' || e.source === 'resume' || e.source === 'fork') {
      void recoverLost($).catch(() => undefined)
    }

    if (connection.hasSessionEnded && (e.source === 'clear' || e.source === 'resume')) {
      connection.hasSessionEnded = false
      void markOrphans($).catch(() => undefined)
      void loadTextSize($).then(() => keepServerUp($)).catch(() => undefined)
    }

    return next(e)
  })

  on('tool.run', { tool: 'mcp__cc-docket__ask' }, ($, e) => runAsk($, e)).catch(($, e, next) => ({ deny: failedNote(next.error, 'Ask it in your reply instead.') }))

  on('tool.run', { tool: 'mcp__cc-docket__task' }, ($, e) => runTask($, e)).catch(($, e, next) => ({ deny: failedNote(next.error, 'Say what you need done in your reply instead.') }))

  on('tool.run', { tool: 'mcp__cc-docket__assume' }, ($, e) => runAssume($, e)).catch(($, e, next) => ({ deny: failedNote(next.error, 'Say in your reply what you decided.') }))

  on('tool.run', { tool: 'mcp__cc-docket__resolve' }, ($, e) => runResolve($, e)).catch(($, e, next) => ({ deny: failedNote(next.error, 'The question may still be listed; carry on.') }))

  on('tool.run', { tool: 'mcp__cc-docket__adjust' }, ($, e) => runAdjust($, e)).catch(($, e, next) => ({ deny: failedNote(next.error, 'The question may stand as it was; carry on.') }))

  on('tool.run', { tool: 'mcp__cc-docket__hold' }, ($, e) => runHold($, e)).catch(($, e, next) => ({ deny: failedNote(next.error, 'Say in your reply what still waits on the user.') }))

  on('tool.run', { tool: 'mcp__cc-docket__ask_stakeholders' }, async ($, e) => {
    // It goes to the server at once, so a move is followed first.
    await followMove($)

    return runAskStakeholders($, e)
  }).catch(($, e, next) => ({ deny: failedNote(next.error, 'It may or may not have reached the server: ask the user to look there before you ask again.') }))

  on('tool.run', { tool: 'mcp__cc-docket__look_at_dockets' }, ($, e) => runLook($, e)).catch(($, e, next) => ({ deny: failedNote(next.error, 'Carry on without having looked.') }))

  on('tool.run', { tool: 'mcp__cc-docket__follow_docket' }, ($, e) => runFollow($, e)).catch(($, e, next) => ({ deny: failedNote(next.error, 'Look again later instead.') }))

  on('tool.run', { tool: 'mcp__cc-docket__feedback_reply' }, ($, e) => runFeedbackReply($, e)).catch(($, e, next) => ({ deny: failedNote(next.error, 'It may or may not have arrived: try once more.') }))

  // A subagent's report on its way to its parent: whatever it queued and never
  // had answered is marked, and listed under the report, so nothing it asked
  // is left with no one waiting for the answer.
  on('agent.report', async ($, e, next) => {
    const reported = await next(e)
    const left = (await readQuestions($)).filter(
      one => one.status === 'open' && one.agentId === e.agentId,
    )

    if (left.length === 0) {
      return reported
    }

    await updateQuestions($, list =>
      list.map(one =>
        one.status === 'open' && one.agentId === e.agentId
          ? { ...one, agentType: e.subagentType, orphan: one.orphan ?? ('unsettled' as const) }
          : one,
      ))

    if (reported.consumed !== undefined) {
      return reported
    }

    const lines = left.map(
      one => `- ${one.id}: "${one.text}" (holds up: ${one.blocks ?? 'unstated'})`,
    )

    return {
      ...reported,
      text: `${reported.text}\n\n[cc-docket] This agent finished with ${count(left.length, 'question')} it queued for the user still unanswered:\n${lines.join('\n')}\nSettle each one: resolve (you know the answer), assume (the agent went ahead on a guess: say which), or hold (the user's answer is still needed, and you will restart that work when it comes).`,
    }
  })

  // What rides beside a prompt for Claude alone. Until each leftover is
  // settled, every prompt carries the reminder. The queueing level goes with
  // the first prompt after each start, and is told again only when the pane
  // changes it (there, at once), never on every prompt.
  on('prompt.submit', async ($, e, next) => {
    if (isPaneOwed) {
      isPaneOwed = false
      void openPane($)
    }

    const at = await $.clock.now()
    const kind = e.origin?.kind

    // Typed by the person, here or from a client attached to the session.
    if (kind === undefined || kind === 'composer' || kind === 'bridge') {
      await update($, lastActAt, () => at)
    }

    // One sent while Claude works joins that turn: what was queued in it still counts.
    if (!isTurnRunning) {
      await update($, turnBeganAt, () => at)
      await update($, hasAskedThisTurn, () => false)
    }

    // Anything typed as a command and still unsent rides with the person's
    // own next prompt, which is as good as sending it.
    let unsent: Parcel[] = []

    if (kind === undefined || kind === 'composer' || kind === 'bridge') {
      await update(
        $,
        outbox,
        list => {
          unsent = list

          return []
        },
        { lasts: 'transcript' },
      )
    }

    const unsettled = (await readQuestions($)).filter(
      one => one.orphan === 'unsettled',
    )
    const now = await read($, level)
    const off = await read($, isOff)
    const isLevelNews = (await read($, announced)) !== stamp(now, off)
    // A conversation's system prompt is fixed when it starts. One that began
    // before the mod was installed, or under other instructions, would go on
    // without the present ones: it is given them here, once.
    const given = await read($, instructed)
    const wasAnnounced = await read($, announced)
    let isRetold = false

    // Switched off, it is given nothing, so it is not marked as told either.
    if (given !== USAGE_STAMP && !off) {
      const turns = await $.session.turns().catch(() => 0)
      isRetold = given !== '' || turns > 0
      await update($, instructed, () => USAGE_STAMP, { lasts: 'transcript' })
    }

    // What was decided before this session: told once, beside its first prompt.
    let brief = ''

    if (!off && (await read($, heard)).brief !== '') {
      await update($, heard, was => {
        brief = was.brief

        return { ...was, brief: '' }
      }, { lasts: 'transcript' })
    }

    // What changed in other projects' dockets, for the session that may look.
    const news = off ? undefined : await takeDocketNews($)

    // A prompt another hook turns away never reaches Claude, and neither does
    // what rode with it: that goes back, to be sent another way or next time.
    const putRidersBack = async (): Promise<void> => {
      await update($, instructed, () => given, { lasts: 'transcript' })
      await update($, announced, () => wasAnnounced)
      await news?.putBack()

      if (brief !== '') {
        await update($, heard, was => ({ ...was, brief: [brief, was.brief].filter(Boolean).join('\n\n') }), { lasts: 'transcript' })
      }

      if (unsent.length > 0) {
        await update($, outbox, list => [...unsent, ...list], { lasts: 'transcript' })
        tryOutboxSoon($)
      }
    }

    const notes = [
      isRetold &&
        `[cc-docket] CC-Docket has changed since this conversation was told how to use it, or was added after it began. It is now ${VERSION}. These instructions replace any earlier ones:\n\n${USAGE}`,
      unsettled.length > 0 &&
        `[cc-docket] Still to settle with resolve, assume or hold: ${unsettled.map(one => `${one.id} ("${one.text}")`).join(', ')}. Each was queued by a subagent that has since finished.`,
      isLevelNews && levelNote(now, off),
      brief !== '' && brief,
      news !== undefined && news.text !== '' && news.text,
      ...unsent.map(parcel => `[cc-docket] ${parcel.text}`),
    ].filter((note): note is string => typeof note === 'string')

    if (notes.length === 0) {
      return next(e)
    }

    if (isLevelNews) {
      await update($, announced, () => stamp(now, off))
    }

    try {
      const entered = await next({ ...e, context: [...(e.context ?? []), ...notes] })

      if (typeof entered?.drop === 'string') {
        await putRidersBack()
      }

      return entered
    } catch (error) {
      await putRidersBack()
      throw error
    }
  })

  // Claude's own question dialog stops the session until it is answered. When
  // the person is not there to answer, its questions are queued here instead
  // and Claude is told to carry on. Whether they are there is a guess, made
  // from how long ago they last did anything: see QUIET_MS.
  // A document this session writes is one it looks after: see noteDocument.
  on('tool.call', { tool: 'Edit' }, async ($, e, next) => {
    const done = await next(e)

    // One that was refused, or failed, wrote nothing.
    if (done.deny === undefined && done.isError !== true) {
      void noteDocument($, e.file_path).catch(() => undefined)
    }

    return done
  })

  on('tool.call', { tool: 'Write' }, async ($, e, next) => {
    const done = await next(e)

    // One that was refused, or failed, wrote nothing.
    if (done.deny === undefined && done.isError !== true) {
      void noteDocument($, e.file_path).catch(() => undefined)
    }

    return done
  })

  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    const mode = await read($, catching)
    const now = await $.clock.now()
    const isThere = now - (await read($, lastActAt)) < QUIET_MS
    const asked = Array.isArray(e.questions) ? e.questions : []
    const before = await readQuestions($)

    if (
      (await read($, isOff)) ||
      mode === 'never' ||
      (mode === 'quiet' && isThere) ||
      // A subagent's dialog is not the person's session to keep moving.
      e.agentId !== undefined ||
      asked.length === 0 ||
      before.filter(one => one.status === 'open').length + asked.length > OPEN_CAP
    ) {
      return next(e)
    }

    const group =
      asked.length > 1
        ? oneLine(asked.map(one => one.header).join(', '), 60) || 'Asked together'
        : ''
    const made: Question[] = []

    for (const one of asked) {
      const text = oneLine(one.question, 300)

      if (text === '') {
        continue
      }

      let id = ''
      await update(
        $,
        counter,
        n => {
          id = `q${n + 1}`

          return n + 1
        },
        { lasts: 'transcript' },
      )
      const said = Array.isArray(one.options) ? one.options : []
      made.push({
        id,
        text,
        // The dialog explains each option beside it; here that is the context.
        context: prose(
          said
            .filter(option => asText(option.description) !== '')
            .map(option => `${asText(option.label)}: ${asText(option.description)}`)
            .join('\n'),
          1500,
        ),
        options: asOptions(said.map(option => option.label)),
        isMulti: one.multiSelect === true,
        priority: 'high',
        status: 'open',
        assumption: '',
        // Claude stopped to ask, so a guess is the wrong way on.
        mode: 'wait',
        blocks: 'what Claude stopped to ask about',
        askedAt: now,
        isCaught: true,
        ...(group === '' ? {} : { group }),
      })
    }

    if (made.length === 0 || !hasRoomFor(before, made)) {
      return next(e)
    }

    await updateQuestions($, list => [...list, ...made])
    await update(
      $,
      tiers,
      map => Object.fromEntries(Object.entries(map).filter(([key]) => !isTierKey(key))),
      { lasts: 'transcript' },
    )
    await update($, hasAskedThisTurn, () => true)
    $.ui.toast(
      `${count(made.length, 'question')} from Claude's dialog queued: ${cut(made[0]?.text ?? '', 60)}`,
    )
    await notifyAway(
      $,
      made.length === 1
        ? `Claude has a question for you: ${made[0]?.text ?? ''}`
        : `Claude has ${made.length} questions for you: ${made[0]?.text ?? ''}`,
    )

    // Say which it was: Claude repeats the reason to the person.
    const reason =
      (await read($, catching)) === 'always'
        ? 'the user has set CC-Docket to queue its questions always'
        : 'the user has not been at the keyboard'

    return {
      deny: `[cc-docket] The dialog was not shown: ${reason}, so CC-Docket queued ${made.length === 1 ? 'this question' : 'these questions'} for them instead, as ${made.map(one => one.id).join(', ')}. The ${made.length === 1 ? 'answer' : 'answers'} will arrive as a message naming ${made.length === 1 ? 'that id' : 'those ids'}. Do not guess ${made.length === 1 ? 'it' : 'them'}. Carry on with whatever does not depend on ${made.length === 1 ? 'it' : 'them'}; if nothing is left, end your turn saying what is waiting.`,
    }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      // Moved to a project since the last turn, as when the app opens one in a
      // session it kept ready. Not waited for: until it is followed, the link
      // sends nothing.
      void followMove($).catch(() => undefined)
      isTurnRunning = true
      const at = await $.clock.now()
      await update($, turnBeganAt, () => at)
      await update($, hasAskedThisTurn, () => false)
    }

    return next(e)
  })

  // A reply about to end on a question, with nothing queued, is the stall this
  // mod exists to prevent. The turn is held open once, so that Claude queues it
  // while it still can. Not where nobody could see the queue: a script's run
  // keeps the answer it was given.
  on('classic.Stop', async ($, e, next) => {
    const asked = e.stop_hook_active ? undefined : closingQuestionOf(e.last_assistant_message ?? '')

    if (
      asked === undefined ||
      (await read($, hasAskedThisTurn)) ||
      (await read($, isOff)) ||
      (await read($, level)) === 'sparingly' ||
      (connection.target === '' && (await $.session.surfaces()).length === 0)
    ) {
      return next(e)
    }

    return {
      block: `[cc-docket] Your reply ends on a question that is not queued: "${oneLine(asked, 200)}". Users of the docket stop looking for questions in chat, so this one may never be seen. Before you stop, queue it with ask, or with task if it is something only the user can do. Then end with a line that names its id; do not repeat your reply. If it needs no answer from the user, queue nothing and say only that nothing waits on them.`,
    }
  })

  // What else in a reply waits on the person and was not queued.
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      isTurnRunning = false
    }

    const done = await next(e)
    // The turn a command held is over: what it left in the outbox can go.
    void flush($)

    // A list for the person at the foot of the reply, and nothing queued.
    const foot = e.agentId === undefined && !e.isAborted ? footListOf(e.answer) : undefined

    if (
      foot !== undefined &&
      !(await read($, hasAskedThisTurn)) &&
      !(await read($, isOff)) &&
      (await read($, level)) !== 'sparingly' &&
      (await $.clock.now()) - (await read($, footNotedAt)) > FOOT_GAP_MS
    ) {
      const notedAt = await $.clock.now()
      await update($, footNotedAt, () => notedAt)
      await $.session
        .append({
          message: {
            type: 'user',
            content: [
              {
                type: 'text',
                text: `[cc-docket] Your reply ended with a list for the user under "${oneLine(foot, 60)}", and nothing was queued this turn. That list is what the docket is for, and in chat it scrolls away. Queue each item that waits on them now: ask for a question, task for something only they can do. Then say each once, with its id. Leave out what needs nothing from them.`,
              },
            ],
          },
        })
        .catch(() => undefined)
    }

    // The same open point at the foot of three replies running, and never
    // queued: said once for each such point.
    if (e.agentId === undefined && !e.isAborted) {
      const points = pointsOf(e.answer)
      const before = await read($, recentLines)
      await update($, recentLines, () => [...before, points].slice(1 - REPEATS))

      const told = await read($, repeated)
      const again =
        before.length < REPEATS - 1
          ? []
          : points.filter(
              point => before.every(earlier => earlier.includes(point)) && !told.includes(point),
            )

      if (
        again.length > 0 &&
        !(await read($, hasAskedThisTurn)) &&
        !(await read($, isOff)) &&
        (await read($, level)) !== 'sparingly'
      ) {
        await update($, repeated, list => [...list, ...again].slice(-100))
        await $.session
          .append({
            message: {
              type: 'user',
              content: [
                {
                  type: 'text',
                  text: `[cc-docket] Your last ${REPEATS} replies each carried ${again.length === 1 ? 'this line' : 'these lines'}: ${again
                    .slice(0, REPEATS_NAMED)
                    .map(point => `"${oneLine(point, 120)}"`)
                    .join('; ')}. If one is a decision or an answer you are waiting on from the user, queue it with ask: raised in passing, it scrolls away each time. If it needs nothing from them, leave it out of your next reply. This is said once for each line.`,
                },
              ],
            },
          })
          .catch(() => undefined)
      }
    }

    return done
  })

  // A compaction replaces the conversation with a summary. The queue itself
  // is kept, but Claude's memory of which questions it must not guess is in
  // the conversation, so the summary is asked to keep them and Claude is told
  // again afterwards.
  on('session.compact', async ($, e, next) => {
    const open = (await readQuestions($)).filter(one => one.status === 'open')

    if (e.agentId !== undefined) {
      return next(e)
    }

    const lines = open.map(
      one =>
        `${one.id} ("${one.text}"): ${modeOf(one) === 'assume' ? 'you may go ahead on a guess, and record it with assume' : 'do not guess this one'}${one.blocks === undefined ? '' : `; it holds up ${one.blocks}`}`,
    )
    const done = await next(open.length === 0 ? e : {
      ...e,
      instructions: [
        e.instructions ?? '',
        `Keep the ids of the questions queued for the user in CC-Docket and still unanswered: ${open.map(one => one.id).join(', ')}.`,
      ]
        .filter(Boolean)
        .join('\n'),
    })

    // A summary made ahead of time, as while the session sits idle, compacts
    // nothing: the note is for the compaction that uses it, which comes here too.
    if (done.skip !== undefined || e.trigger === 'precompute') {
      return done
    }

    // The person's setting was a note in the conversation too. Without one
    // Claude goes by the usual level, so only another needs saying.
    const now = await read($, level)
    const off = await read($, isOff)
    const told = [
      open.length > 0 &&
        `[cc-docket] The conversation was compacted. These questions are still queued for the user and unanswered:\n${lines.join('\n')}\nAn answer will arrive as a message naming the id.`,
      (off || now !== START.level) && levelNote(now, off),
    ].filter((note): note is string => typeof note === 'string')

    if (told.length === 0) {
      return done
    }

    await $.session
      .append({ message: { type: 'user', content: [{ type: 'text', text: told.join('\n\n') }] } })
      .catch(() => undefined)

    return done
  })

  // A call of one of the mod's tools is one line in the chat saying what it
  // did. The full call is still there when the row is expanded, and a call
  // that failed keeps the engine's row, which says why.
  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    const { calls } = e.props
    const isOurs =
      calls.length > 0 &&
      calls.every(call => (ROW_TOOLS as readonly string[]).includes(call.tool))

    if (!isOurs || e.props.isExpanded || e.props.isCallsOnly === false) {
      return next(e)
    }

    const lines = calls.map(call =>
      call.isErrored || call.isInterrupted
        ? undefined
        : rowOf(call.tool, call.input, call.output, call.isRunning),
    )

    // One that failed or was refused has nothing true to say in a line: the
    // engine's own count stands, and expanding it shows why.
    if (lines.some(line => line === undefined)) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        {lines.map(line => (
          <Text>
            <Text weight="semibold">Docket</Text>
            <Text dimColor> · {line}</Text>
          </Text>
        ))}
      </Box>
    )
  })

  // One hook for each tool, written out whole. The engine reads a matcher and
  // its hook where they stand: hooks made in a loop, with the tool's name
  // filled in, were heard in the desktop app but not in a terminal.
  on('ui.render', { component: 'ToolUse', props: { tool: 'mcp__cc-docket__ask' } }, async ($, e, next) => {
    const line = rowLine(ASK, e.props)

    if (line === undefined) {
      return next(e)
    }

    const { Box, Button, Link, Text } = $.ui.resolve(e)
    const linked = (text: string) =>
      partsOf(text).map(part => (typeof part === 'string' ? part : <Link href={part.href}>{part.href}</Link>))
    const row = (
      <Text>
        <Text bold>Docket</Text>
        <Text dimColor> · {line}</Text>
      </Text>
    )

    // The phone app draws no pane, so there a question still waiting shows as
    // a card under its row, with its options to press. Read here, it is drawn
    // again when the queue changes, and goes back to its line once answered.
    if (e.surface !== 'mobile' || e.props.isRunning) {
      return row
    }

    const id = queuedIdOf(e.props.output)
    const question = id === undefined ? undefined : (await readQuestions($)).find(one => one.id === id)

    if (question === undefined || question.status !== 'open' || question.isDeferred === true) {
      return row
    }

    const held = (await read($, drafts))[question.id]
    const isPressable = !question.isMulti && question.options.length > 0 && held === undefined

    return (
      <Box key={`phone-card-${question.id}`} flexDirection="column" gap={1} borderStyle="round" paddingX={1}>
        {row}
        <Text weight="semibold">{linked(question.text)}</Text>
        {question.context !== '' && <Text>{linked(question.context)}</Text>}
        {question.pick !== undefined && (
          <Text dimColor>Claude would pick: {question.pick}</Text>
        )}
        {held !== undefined && (
          <Text color="success">Your answer, held until the group is sent: {held}</Text>
        )}
        {isPressable && (
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            {question.options.map((option, index) => (
              <Button
                key={`phone-${question.id}-${index}`}
                label={option === question.pick ? `${option} · Claude's pick` : option}
                onPress={() => respondTo($, question, option, 'press')}
              />
            ))}
          </Box>
        )}
        {!isPressable && held === undefined && (
          <Text dimColor>
            {question.isMulti ? 'Several can be picked: ' : ''}answer it with /docket answer {question.id}, or in the pane.
          </Text>
        )}
      </Box>
    )
  })

  on('ui.render', { component: 'ToolUse', props: { tool: 'mcp__cc-docket__task' } }, async ($, e, next) => {
    const line = rowLine(TASK, e.props)

    if (line === undefined) {
      return next(e)
    }

    const { Text } = $.ui.resolve(e)

    return (
      <Text>
        <Text bold>Docket</Text>
        <Text dimColor> · {line}</Text>
      </Text>
    )
  })

  on('ui.render', { component: 'ToolUse', props: { tool: 'mcp__cc-docket__look_at_dockets' } }, async ($, e, next) => {
    const line = rowLine(LOOK, e.props)

    if (line === undefined) {
      return next(e)
    }

    const { Text } = $.ui.resolve(e)

    return (
      <Text>
        <Text bold>Docket</Text>
        <Text dimColor> · {line}</Text>
      </Text>
    )
  })

  on('ui.render', { component: 'ToolUse', props: { tool: 'mcp__cc-docket__follow_docket' } }, async ($, e, next) => {
    const line = rowLine(FOLLOW, e.props)

    if (line === undefined) {
      return next(e)
    }

    const { Text } = $.ui.resolve(e)

    return (
      <Text>
        <Text bold>Docket</Text>
        <Text dimColor> · {line}</Text>
      </Text>
    )
  })

  on('ui.render', { component: 'ToolUse', props: { tool: 'mcp__cc-docket__ask_stakeholders' } }, async ($, e, next) => {
    const line = rowLine(ASK_STAKEHOLDERS, e.props)

    if (line === undefined) {
      return next(e)
    }

    const { Text } = $.ui.resolve(e)

    return (
      <Text>
        <Text bold>Docket</Text>
        <Text dimColor> · {line}</Text>
      </Text>
    )
  })

  on('ui.render', { component: 'ToolUse', props: { tool: 'mcp__cc-docket__feedback_reply' } }, async ($, e, next) => {
    const line = rowLine(FEEDBACK_REPLY, e.props)

    if (line === undefined) {
      return next(e)
    }

    const { Text } = $.ui.resolve(e)

    return (
      <Text>
        <Text bold>Docket</Text>
        <Text dimColor> · {line}</Text>
      </Text>
    )
  })

  on('ui.render', { component: 'ToolUse', props: { tool: 'mcp__cc-docket__assume' } }, async ($, e, next) => {
    const line = rowLine(ASSUME, e.props)

    if (line === undefined) {
      return next(e)
    }

    const { Text } = $.ui.resolve(e)

    return (
      <Text>
        <Text bold>Docket</Text>
        <Text dimColor> · {line}</Text>
      </Text>
    )
  })

  on('ui.render', { component: 'ToolUse', props: { tool: 'mcp__cc-docket__resolve' } }, async ($, e, next) => {
    const line = rowLine(RESOLVE, e.props)

    if (line === undefined) {
      return next(e)
    }

    const { Text } = $.ui.resolve(e)

    return (
      <Text>
        <Text bold>Docket</Text>
        <Text dimColor> · {line}</Text>
      </Text>
    )
  })

  on('ui.render', { component: 'ToolUse', props: { tool: 'mcp__cc-docket__adjust' } }, async ($, e, next) => {
    const line = rowLine(ADJUST, e.props)

    if (line === undefined) {
      return next(e)
    }

    const { Text } = $.ui.resolve(e)

    return (
      <Text>
        <Text bold>Docket</Text>
        <Text dimColor> · {line}</Text>
      </Text>
    )
  })

  on('ui.render', { component: 'ToolUse', props: { tool: 'mcp__cc-docket__hold' } }, async ($, e, next) => {
    const line = rowLine(HOLD, e.props)

    if (line === undefined) {
      return next(e)
    }

    const { Text } = $.ui.resolve(e)

    return (
      <Text>
        <Text bold>Docket</Text>
        <Text dimColor> · {line}</Text>
      </Text>
    )
  })

  on('ui.render', { component: 'Pane', requestId: 'cc-docket' }, ($, e) => drawPane($, e))

  // The row above the prompt: what says the queue changed while the pane is
  // closed, scrolled away or simply not looked at. Gone once nothing waits.
  // One dot, one sentence, one button: it is beside the prompt all session.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const waiting = byPriority((await readQuestions($)).filter(isWaiting))
    const blockers = waiting.filter(isBlocker)
    // A blocker leads the row whatever its priority, and a question leads a
    // thing to do: `waiting` has the questions first.
    const highest = blockers.find(one => !isTask(one)) ?? waiting[0]

    const stopped = (await read($, elsewhere)).filter(one => one.blocking > 0)

    if (e.props.hasSurvey || (highest === undefined && stopped.length === 0)) {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)
    const big = await read($, textSize)
    const z = (step: Step = 'body') => enlarged(step, big)
    const elsewhereNote =
      stopped.length > 0 &&
      `Blocked in ${stopped.length === 1 ? 'another session' : `${stopped.length} other sessions`}: ${stopped.map(one => one.folder).join(', ').slice(0, 50)}`

    // Nothing waits here, but Claude has stopped on a question somewhere else.
    if (highest === undefined) {
      return (
        <Box flexDirection="row" gap={1} alignItems="center">
          <Text size={z()} color="error">●</Text>
          <Text size={z()} key="elsewhere-row" color="error" weight="semibold">
            {elsewhereNote}
          </Text>
        </Box>
      )
    }

    const looked = await read($, seen)
    const answered = await read($, drafts)
    const fresh = waiting.filter(one => !looked.includes(one.id) && answered[one.id] === undefined).length
    const tint: Color = blockers.length > 0 ? 'error' : PRIORITY_COLOR[highest.priority]
    const summary = [
      blockers.length > 0 &&
        `${count(blockers.length, 'blocker')}: ${cut([...new Set(blockers.map(one => one.blocks ?? 'everything'))].join(', '), 50)}`,
      waitingWords(waiting),
      fresh > 0 && `${fresh} new`,
    ]
      .filter(Boolean)
      .join(' · ')

    return (
      <Box flexDirection="row" gap={1} alignItems="center">
        <Text size={z()} color={tint}>●</Text>
        <Text size={z()} color={blockers.length > 0 ? 'error' : 'text'} weight="semibold">
          {summary}
        </Text>
        <Text size={z()} dimColor>{cut(highest.text, 60)}</Text>
        {elsewhereNote !== false && (
          <Text size={z()} key="elsewhere-row" color="error">
            {elsewhereNote}
          </Text>
        )}
        <Button
          key="show-questions"
          label="Show"
          onPress={() => openPane($, { focus: true })}
        />
      </Box>
    )
  })

  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)

    return {
      sections: [
        ...composed.sections,
        { id: 'cc-docket:usage', text: USAGE, scope: 'session' as const },
      ],
    }
  })
}
