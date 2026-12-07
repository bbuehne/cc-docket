import { atom, read, update } from 'claude-code'
import type { Color, EngineInterface, Register } from 'claude-code'

import type { Heat, Level, Mode, Past, Question } from '../types'

// A queue of the questions Claude has for the person: tools Claude calls that
// do not pause the session, a pane that lists what they queued, and answers
// that reach Claude as messages. The queue is kept with the conversation.
// Not built: a way for the person to defer a question, and a tool for Claude
// to change a queued question's heat.

const PANE = 'cc-docket'
const TITLE = 'CC-Docket'
/** What the pane is, said at its top in the largest text it has. */
const HEADING = 'CC-Docket'
const ASK = 'mcp__cc-docket__ask'
const ASSUME = 'mcp__cc-docket__assume'
const RESOLVE = 'mcp__cc-docket__resolve'
const HOLD = 'mcp__cc-docket__hold'
const ADJUST = 'mcp__cc-docket__adjust'

/** How many unanswered questions one subagent may have queued at a time. */
const AGENT_CAP = 2
/** How many unanswered questions one group may hold: past this it is a form. */
const GROUP_CAP = 5
/** How many decisions the record keeps. */
const HISTORY_CAP = 30
/** Pane widths, in character columns, where the layout changes. */
const NARROW = 56
const WIDE = 110
const MODES: readonly Mode[] = ['assume', 'wait', 'blocked']

const HEATS: readonly Heat[] = ['high', 'medium', 'low']
const HEAT_NAME: Record<Heat, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}
const HEAT_COLOR: Record<Heat, Color> = {
  high: 'error',
  medium: 'warning',
  low: 'suggestion',
}

// Change the tag when a question's fields change: it declines what an earlier
// version stored, which outlives a reload.
const questions = atom({ plugin: 'cc-docket', key: 'questions' } as const, [], {
  shape: 'questions-2',
})
const expanded = atom({ plugin: 'cc-docket', key: 'expanded' } as const, null)
const counter = atom({ plugin: 'cc-docket', key: 'counter' } as const, 0)
const picked = atom({ plugin: 'cc-docket', key: 'picked' } as const, {})
const seen = atom({ plugin: 'cc-docket', key: 'seen' } as const, [])
const discussing = atom(
  { plugin: 'cc-docket', key: 'discussing' } as const,
  [],
)
const history = atom({ plugin: 'cc-docket', key: 'history' } as const, [])
const tick = atom({ plugin: 'cc-docket', key: 'tick' } as const, 0)
const drafts = atom({ plugin: 'cc-docket', key: 'drafts' } as const, {})
const level = atom(
  { plugin: 'cc-docket', key: 'level' } as const,
  'moderately',
)
const isOff = atom({ plugin: 'cc-docket', key: 'isOff' } as const, false)
const isSettingsOpen = atom(
  { plugin: 'cc-docket', key: 'isSettingsOpen' } as const,
  false,
)
const announced = atom({ plugin: 'cc-docket', key: 'announced' } as const, '')
const tiers = atom({ plugin: 'cc-docket', key: 'tiers' } as const, {})

const asText = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : ''

const asHeat = (value: unknown): Heat =>
  HEATS.find(heat => heat === value) ?? 'medium'

const asMode = (value: unknown): Mode =>
  MODES.find(mode => mode === value) ?? 'assume'

const modeOf = (question: Question): Mode => question.mode ?? 'assume'

/** Waiting on the person, and not set aside by them. */
const isWaiting = (question: Question): boolean =>
  question.status === 'open' && question.isDeferred !== true

const isBlocker = (question: Question): boolean =>
  isWaiting(question) && modeOf(question) === 'blocked'

const askerOf = (question: Question): string =>
  question.agentId === undefined
    ? ''
    : `${question.agentType ?? 'subagent'} ${question.agentId.slice(0, 8)}`

const LEVELS: readonly Level[] = ['sparingly', 'moderately', 'freely']
const LEVEL_NAME: Record<Level, string> = {
  sparingly: 'Sparingly',
  moderately: 'Moderately',
  freely: 'Freely',
}
const LEVEL_RULE: Record<Level, string> = {
  sparingly:
    'queue a question only when a wrong guess would cost real rework or cannot be undone. Decide everything else yourself, and record a decision the user might have wanted a say in with assume({ question, assumption }).',
  moderately:
    'queue a question at a real fork in approach: where reasonable people would choose differently and the choice changes what gets built. Decide small things (naming, formatting, obvious defaults) yourself.',
  freely:
    'queue a question wherever you would otherwise guess at what the user wants, preferences of style and naming included. Still decide by yourself what has one sensible answer.',
}

/** Each level in the person's words, shown under the control in settings. */
const LEVEL_HELP: Record<Level, string> = {
  sparingly: 'Only when a wrong guess would cost real rework. Claude decides the rest and notes it under "moved on".',
  moderately: 'At real forks in approach. Claude decides small things itself.',
  freely: 'Whenever Claude would otherwise guess at what you want.',
}

/** What Claude is told when a setting changes, and once after each start. */
const levelNote = (now: Level, off = false): string =>
  off
    ? '[cc-docket] The user has switched CC-Docket off. Ask what you need in your reply, not with the ask tool, until they switch it back on. Questions already queued can still be answered.'
    : `[cc-docket] The user's queueing level is "${now}": ${LEVEL_RULE[now]}`

/** The settings as one word, to tell whether Claude has been told of them. */
const stamp = (now: Level, off: boolean): string => (off ? `${now}|off` : now)

/** Switches the queue off or on, and tells Claude at once. */
const setOff = async ($: EngineInterface, off: boolean): Promise<void> => {
  const now = await read($, level)
  await update($, isOff, () => off, { lasts: 'transcript' })
  await update($, announced, () => stamp(now, off))
  await $.session
    .append({
      message: {
        type: 'user',
        content: [{ type: 'text', text: levelNote(now, off) }],
      },
    })
    .catch(() => undefined)
}

// The standing instruction. It reads the same whatever the level, which
// arrives as a note: a system prompt that changed would not be sent again in
// a conversation already under way.
const USAGE = `# CC-Docket: queueing questions for the user

The user has a pane called CC-Docket. A question you can keep working past goes there with the ask tool (mcp__cc-docket__ask), not into your reply as prose, where it scrolls away, and not into a blocking dialog, which stops the session. Ask in your reply a single thing the user must answer before you can do anything at all, and what they are discussing with you right now.

- How readily to queue is the user's setting, given to you in a note that begins "[cc-docket] The user's queueing level". With no such note, queue at a real fork in approach and decide small things yourself.
- Give each question what the user needs to answer it cold: one line, a few lines of context, and options where the answers are known. Set multiSelect when several can apply.
- heat is how soon you want the answer. ifUnanswered is what you do meanwhile: assume (keep working, and go ahead on a guess if it goes unanswered), wait (keep working on other things, never guess this one), blocked (the work named in blocks has stopped).
- Put questions in one group only when they must be answered together. When you need several answers before you can start, queue them as a group even if the user is in the conversation with you: say in your reply what you need and why, and let the pane collect the answers.
- When you go ahead without an answer, call assume with what you went with. The user may still answer: reconcile your work with it then.
- When a question is settled in conversation, call resolve.
- To change a queued question's heat or what you do without an answer, call adjust.
- If the user defers a question, a note tells you: they will answer it later.
- If a note says the queue is switched off, ask in your reply instead until it is back on.
- An answer arrives as a message naming the question id. For one a subagent asked, pass it on, or restart that work if the agent has finished.`

/**
 * Whether a key of the `tiers` value is about the heat tiers: a tier's own
 * name, or the mark of which tier was hottest when the person set them.
 */
const isTierKey = (key: string): boolean =>
  HEATS.some(heat => heat === key) || key.startsWith('at:')

const slug = (title: string): string =>
  title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** The hotter of two heats. */
const hotter = (a: Heat, b: Heat): Heat =>
  HEATS.indexOf(a) <= HEATS.indexOf(b) ? a : b

/** A word beside a question saying what state it is in, in its colour. */
type Mark = { text: string; color: Color }

/** The record with one more decision at its head. */
const noted = (list: readonly Past[], entry: Past): Past[] =>
  [entry, ...list.filter(one => one.id !== entry.id)].slice(0, HISTORY_CAP)

/** How long ago, in the fewest characters: `now`, `4m`, `2h`, `3d`. */
const ago = (ms: number): string => {
  const minutes = Math.floor(Math.max(0, ms) / 60000)

  if (minutes < 1) {
    return 'now'
  }

  if (minutes < 60) {
    return `${minutes}m`
  }

  const hours = Math.floor(minutes / 60)

  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`
}

// Text a model wrote is shown to the person and, for some fields, put back in
// front of Claude inside a message that reports the person's answer. A
// subagent that read something hostile could try to make its question read as
// that answer. So every such text is held to one line of bounded length with
// no control characters, and no double quote: the messages put these texts in
// double quotes, and a text that cannot hold one cannot close them early.

/** How many questions may wait at once, deferred ones included. */
const OPEN_CAP = 40

/** One line of a model's text: no control characters, no double quotes, cut at `max`. */
const oneLine = (value: unknown, max: number): string =>
  asText(value)
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/["\u201c\u201d\u201e\u00ab\u00bb]/g, "'")
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, max)

/** Several lines of a model's text, only ever shown: line breaks kept, the rest as `oneLine`. */
const prose = (value: unknown, max: number): string =>
  asText(value)
    .split(/\r?\n/)
    .map(line => oneLine(line, max))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)

const asOptions = (value: unknown): string[] =>
  Array.isArray(value)
    ? [
        ...new Set(
          value.map(option => oneLine(option, 80)).filter(option => option !== ''),
        ),
      ].slice(0, 6)
    : []

/** Hottest first, then oldest first. */
const byHeat = (list: readonly Question[]): Question[] =>
  [...list].sort((a, b) => HEATS.indexOf(a.heat) - HEATS.indexOf(b.heat))

const count = (n: number, word: string): string =>
  `${n} ${word}${n === 1 ? '' : 's'}`

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // Opened before anything else here: the registrations below are awaited
    // one by one, and the pane should not wait on them after a restart.
    await $.tool.register({
      name: 'adjust',
      title: 'Re-rank a queued question',
      description:
        'Changes a queued question after the fact: its heat, what you do without an answer, or the work it holds up. Use it when a question has become more or less urgent, or to re-rank a question a subagent queued against everything else. Give only what changes.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['id'],
        properties: {
          id: { type: 'string', description: 'The id of the question.' },
          heat: { type: 'string', enum: ['low', 'medium', 'high'] },
          ifUnanswered: { type: 'string', enum: ['assume', 'wait', 'blocked'] },
          blocks: {
            type: 'string',
            description: 'With wait or blocked: the work held up, in a few words.',
          },
        },
      },
      isDeferred: false,
    })
    void $.ui.open({ id: PANE, title: TITLE })
    // The pane shows how long ago each thing was asked or decided, and nothing
    // else redraws it as time passes: once a minute, this does.
    $.clock.every(60000, () => {
      void update($, tick, n => n + 1)
    })
    await $.command.register({
      name: 'docket',
      description: "Show CC-Docket, Claude's queue of questions for you (on | off switches it)",
    })
    await $.tool.register({
      name: 'ask',
      title: 'Queue a question',
      description:
        'Queue a question for the user without pausing your work. It is listed in their CC-Docket pane; their answer arrives later as a message naming the question id. Use it for a question you can keep working past. Returns the question id.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['question'],
        properties: {
          question: { type: 'string', description: 'The question, one line.' },
          context: {
            type: 'string',
            description: 'A few lines the user reads when they expand it.',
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
          heat: {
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
        'Call when you stopped waiting on a queued question and went ahead with an answer of your own. The question stays in the pane, demoted to a notification that shows what you assumed; the user may still answer it.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['assumption'],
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
            description: 'The answer you went with, and why, in a line.',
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
    // The queue is kept with the conversation, so a resume brings back
    // questions whose subagent did not come back with it. Each is left for
    // Claude to settle, as one a finished agent leaves is.
    const running = await $.agent
      .list()
      .then(list => new Set(list.map(one => one.id)))
      .catch(() => undefined)

    if (running !== undefined) {
      await update($, questions, list =>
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

    return next(e)
  })

  on('command.run', { command: 'docket' }, async ($, e) => {
    const word = e.args.trim().toLowerCase()

    if (word === 'off' || word === 'on') {
      await setOff($, word === 'off')

      return {
        text:
          word === 'off'
            ? 'CC-Docket switched off: Claude will ask in chat. `/docket on` switches it back.'
            : 'CC-Docket switched on.',
      }
    }

    const opened = await $.ui.open({ id: PANE, title: TITLE })

    return {
      text: opened.isPlaced
        ? 'CC-Docket pane opened.'
        : 'The CC-Docket pane is open, but no surface is drawing it.',
    }
  })

  on('tool.run', { tool: ASK }, async ($, e) => {
    if (await read($, isOff)) {
      return {
        deny: 'The user has switched CC-Docket off. Ask what you need in your reply instead.',
      }
    }

    const text = oneLine(e.question, 300)

    if (text === '') {
      return { deny: '`question` is required and must not be blank.' }
    }

    const options = asOptions(e.options)
    const heat = asHeat(e.heat)
    const mode = asMode(e.ifUnanswered)
    const blocks = oneLine(e.blocks, 120)
    const agentId = e.agentId
    const before = await read($, questions)

    if (before.filter(one => one.status === 'open').length >= OPEN_CAP) {
      return {
        deny: `${OPEN_CAP} questions are already waiting on the user, which is the limit. Decide this one yourself and record it with assume({ question, assumption }), or wait until some are answered.`,
      }
    }

    // A subagent may queue only what holds work up, says what, and says why it
    // cannot decide: the person's attention is the scarce thing here.
    if (agentId !== undefined) {
      const elsewhere =
        'Decide it yourself and record the decision with assume({ question, assumption }), or raise it in your final report.'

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

      const mine = before.filter(
        one => one.status === 'open' && one.agentId === agentId,
      )

      if (mine.length >= AGENT_CAP) {
        return {
          deny: `You already have ${AGENT_CAP} unanswered questions queued (${mine.map(one => one.id).join(', ')}). ${elsewhere}`,
        }
      }
    }

    const group = oneLine(e.group, 60)

    if (
      group !== '' &&
      before.filter(one => one.status === 'open' && one.group === group).length >=
        GROUP_CAP
    ) {
      return {
        deny: `The group "${group}" already holds ${GROUP_CAP} unanswered questions, which is its limit. Queue this one alone or under another group.`,
      }
    }

    const why = oneLine(e.whyNotDecide, 300)
    const askedAt = await $.clock.now()
    let id = ''
    await update($, counter, n => {
      id = `q${n + 1}`

      return n + 1
    }, { lasts: 'transcript' })
    await update($, questions, list => [
      ...list,
      {
        id,
        text,
        context: [prose(e.context, 1500), why === '' ? '' : `Why it needs you: ${why}`]
          .filter(Boolean)
          .join('\n'),
        options,
        isMulti: e.multiSelect === true && options.length > 1,
        heat,
        status: 'open' as const,
        assumption: '',
        mode,
        ...(mode === 'assume' ? {} : { blocks: blocks === '' ? 'everything' : blocks }),
        ...(agentId === undefined ? {} : { agentId }),
        ...(group === '' ? {} : { group }),
        askedAt,
      },
    ], { lasts: 'transcript' })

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
    // hottest one with questions in it is open: what the person opened or
    // closed by hand was for the list as it stood.
    await update($, tiers, map =>
      Object.fromEntries(Object.entries(map).filter(([key]) => !isTierKey(key))),
      { lasts: 'transcript' },
    )

    $.ui.toast(`Question queued: ${text.slice(0, 80)}`)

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
      ],
    }
  })

  on('tool.run', { tool: ASSUME }, async ($, e) => {
    const assumption = oneLine(e.assumption, 400)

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
      await update($, questions, list => [
        ...list,
        {
          id: made,
          text,
          context: '',
          options: [],
          isMulti: false,
          heat: 'low' as const,
          status: 'assumed' as const,
          assumption,
          ...(agentId === undefined ? {} : { agentId }),
          askedAt: decidedAt,
        },
      ], { lasts: 'transcript' })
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

      return {
        result: made,
        content: [{ type: 'text', text: `Recorded as ${made}.` }],
      }
    }

    const id = asText(e.id)
    const found = (await read($, questions)).find(one => one.id === id)

    if (found === undefined) {
      return { deny: `No queued question has the id "${id}".` }
    }

    // A question marked wait or blocked is one a guess is too costly for. The
    // one way past is a subagent that finished: whatever it did, it did.
    if (modeOf(found) !== 'assume' && found.orphan === undefined) {
      return {
        deny: `${id} was queued as "${modeOf(found)}": it waits for the user's answer and is not to be guessed.`,
      }
    }

    await update($, questions, list =>
      list.map(one =>
        one.id === id
          ? { ...one, status: 'assumed' as const, assumption, orphan: undefined }
          : one,
      ),
      { lasts: 'transcript' },
    )

    const movedAt = await $.clock.now()
    await update(
      $,
      history,
      list =>
        noted(list, {
          id,
          text: found.text,
          kind: 'assumed',
          outcome: `Claude chose: ${assumption}`,
          at: movedAt,
        }),
      { lasts: 'transcript' },
    )

    return {
      result: id,
      content: [{ type: 'text', text: `${id} demoted to a notification.` }],
    }
  })

  on('tool.run', { tool: RESOLVE }, async ($, e) => {
    const id = asText(e.id)
    const found = (await read($, questions)).find(one => one.id === id)

    if (found === undefined) {
      return { deny: `No queued question has the id "${id}".` }
    }

    const settledAt = await $.clock.now()
    await update(
      $,
      history,
      list =>
        noted(list, {
          id,
          text: found.text,
          kind: 'settled',
          outcome: 'Settled in chat',
          at: settledAt,
        }),
      { lasts: 'transcript' },
    )
    await update($, questions, list => list.filter(one => one.id !== id), { lasts: 'transcript' })
    await update($, picked, map =>
      Object.fromEntries(Object.entries(map).filter(([key]) => key !== id)),
      { lasts: 'transcript' },
    )
    await update($, seen, ids => ids.filter(one => one !== id), { lasts: 'transcript' })
    await update($, discussing, ids => ids.filter(one => one !== id), { lasts: 'transcript' })
    await update($, drafts, map =>
      Object.fromEntries(Object.entries(map).filter(([key]) => key !== id)),
      { lasts: 'transcript' },
    )
    await update($, expanded, open => (open === id ? null : open))

    return {
      result: id,
      content: [{ type: 'text', text: `${id} removed from the queue.` }],
    }
  })

  on('tool.run', { tool: ADJUST }, async ($, e) => {
    const id = asText(e.id)
    const found = (await read($, questions)).find(one => one.id === id)

    if (found === undefined || found.status !== 'open') {
      return { deny: `No question waiting on the user has the id "${id}".` }
    }

    // Ranking one question against the rest is for whoever sees them all.
    if (e.agentId !== undefined) {
      return { deny: 'Only the main conversation re-ranks queued questions.' }
    }

    const heat = e.heat === undefined ? found.heat : asHeat(e.heat)
    const mode = e.ifUnanswered === undefined ? modeOf(found) : asMode(e.ifUnanswered)
    const blocks =
      mode === 'assume'
        ? undefined
        : oneLine(e.blocks, 120) || found.blocks || 'everything'

    if (
      heat === found.heat &&
      mode === modeOf(found) &&
      blocks === found.blocks
    ) {
      return { deny: `Nothing to change: give a heat, ifUnanswered or blocks that differs from what ${id} has.` }
    }

    await update(
      $,
      questions,
      list =>
        list.map(one => (one.id === id ? { ...one, heat, mode, blocks } : one)),
      { lasts: 'transcript' },
    )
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
          text: `${id} is now ${heat} heat, ${mode}${blocks === undefined ? '' : `, holding up: ${blocks}`}.`,
        },
      ],
    }
  })

  on('tool.run', { tool: HOLD }, async ($, e) => {
    const id = asText(e.id)
    const found = (await read($, questions)).find(one => one.id === id)

    if (found === undefined) {
      return { deny: `No queued question has the id "${id}".` }
    }

    if (found.orphan === undefined) {
      return { deny: `${id} was not left behind by a finished subagent.` }
    }

    await update($, questions, list =>
      list.map(one => (one.id === id ? { ...one, orphan: 'held' as const } : one)),
      { lasts: 'transcript' },
    )

    return {
      result: id,
      content: [
        {
          type: 'text',
          text: `${id} is yours now. When the answer arrives, restart or redo: ${found.blocks ?? 'the work it held up'}.`,
        },
      ],
    }
  })

  // A subagent's report on its way to its parent: whatever it queued and never
  // had answered is marked, and listed under the report, so nothing it asked
  // is left with no one waiting for the answer.
  on('agent.report', async ($, e, next) => {
    const reported = await next(e)
    const left = (await read($, questions)).filter(
      one => one.status === 'open' && one.agentId === e.agentId,
    )

    if (left.length === 0) {
      return reported
    }

    await update($, questions, list =>
      list.map(one =>
        one.status === 'open' && one.agentId === e.agentId
          ? { ...one, agentType: e.subagentType, orphan: one.orphan ?? ('unsettled' as const) }
          : one,
      ),
      { lasts: 'transcript' },
    )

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
    const unsettled = (await read($, questions)).filter(
      one => one.orphan === 'unsettled',
    )
    const now = await read($, level)
    const off = await read($, isOff)
    const isLevelNews = (await read($, announced)) !== stamp(now, off)
    const notes = [
      unsettled.length > 0 &&
        `[cc-docket] Still to settle with resolve, assume or hold: ${unsettled.map(one => `${one.id} ("${one.text}")`).join(', ')}. Each was queued by a subagent that has since finished.`,
      isLevelNews && levelNote(now, off),
    ].filter((note): note is string => typeof note === 'string')

    if (notes.length === 0) {
      return next(e)
    }

    if (isLevelNews) {
      await update($, announced, () => stamp(now, off))
    }

    return next({ ...e, context: [...(e.context ?? []), ...notes] })
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Input, Text } = $.ui.resolve(e)
    const all = await read($, questions)
    const open = await read($, expanded)
    const ticks = await read($, picked)
    const looked = await read($, seen)
    const byHand = await read($, tiers)
    const talking = await read($, discussing)
    const held = await read($, drafts)
    const past = await read($, history)
    const now = await read($, level)
    const isOpenSettings = await read($, isSettingsOpen)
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
    const unanswered = all.filter(isWaiting)
    const deferred = all.filter(
      one => one.status === 'open' && one.isDeferred === true,
    )
    // A group sits where its hottest question would, and is pinned with the
    // blockers when any question in it blocks work.
    const membersOf = (title: string): Question[] =>
      unanswered.filter(one => one.group === title)
    const heatOf = (question: Question): Heat =>
      question.group === undefined
        ? question.heat
        : membersOf(question.group).reduce(
            (most, one) => hotter(most, one.heat),
            question.heat,
          )
    const isPinned = (question: Question): boolean =>
      question.group === undefined
        ? isBlocker(question)
        : membersOf(question.group).some(isBlocker)
    const inOrder = (list: readonly Question[]): Question[] =>
      [...list].sort(
        (a, b) => HEATS.indexOf(heatOf(a)) - HEATS.indexOf(heatOf(b)),
      )
    const pinned = inOrder(unanswered.filter(isPinned))
    const queued = inOrder(unanswered.filter(one => !isPinned(one)))
    // The one question drawn large and already open: the first blocker, or
    // with none the hottest waiting. A group is never the hero; it leads its
    // own section instead.
    const first = pinned[0] ?? queued[0]
    const hero = first?.group === undefined ? first : undefined
    const blockers = pinned.filter(one => one !== hero)
    const waiting = queued.filter(one => one !== hero)
    const assumed = all.filter(one => one.status === 'assumed')
    const mine = assumed.filter(one => one.agentId === undefined)
    const agents = [...new Set(assumed.flatMap(one => one.agentId ?? []))]
    const blocking = unanswered.filter(isBlocker).length
    const pending = unanswered.length - blocking
    // Only the hottest tier with questions in its list is open. What the
    // person opens or closes by hand holds while that tier stays the hottest,
    // and until a new question arrives: after either, the default again.
    const lead = waiting[0]
    const hottest = lead === undefined ? undefined : heatOf(lead)
    const isByHand = byHand[`at:${hottest}`] === true
    const isTierOpen = (heat: Heat): boolean =>
      (isByHand ? byHand[heat] : undefined) ?? heat === hottest

    const remove = async (id: string) => {
      await update($, questions, list => list.filter(one => one.id !== id), {
        lasts: 'transcript',
      })
      await update(
        $,
        picked,
        map =>
          Object.fromEntries(Object.entries(map).filter(([key]) => key !== id)),
        { lasts: 'transcript' },
      )
      await update($, seen, ids => ids.filter(one => one !== id), {
        lasts: 'transcript',
      })
      await update($, discussing, ids => ids.filter(one => one !== id), {
        lasts: 'transcript',
      })
      await update(
        $,
        drafts,
        map =>
          Object.fromEntries(Object.entries(map).filter(([key]) => key !== id)),
        { lasts: 'transcript' },
      )
    }

    const note = (question: Question, kind: Past['kind'], outcome: string) =>
      update(
        $,
        history,
        list =>
          noted(list, {
            id: question.id,
            text: question.text,
            kind,
            outcome,
            at: clock,
          }),
        { lasts: 'transcript' },
      )

    // Expanding a question is what marks it seen: its "new" mark goes, and the
    // row above the prompt stops counting it as new.
    const expand = async (id: string, isOpen: boolean) => {
      await update($, expanded, () => (isOpen ? null : id))
      await update($, seen, ids => (ids.includes(id) ? ids : [...ids, id]), {
        lasts: 'transcript',
      })
    }

    // Drops every question Claude moved on from, and nothing still waiting.
    // Claude is not told: it already went ahead on each.
    const clearAssumed = async () => {
      const gone = new Set(assumed.map(one => one.id))
      await update(
        $,
        questions,
        list => list.filter(one => !gone.has(one.id)),
        { lasts: 'transcript' },
      )
      await update(
        $,
        picked,
        map =>
          Object.fromEntries(
            Object.entries(map).filter(([key]) => !gone.has(key)),
          ),
        { lasts: 'transcript' },
      )
      await update($, expanded, id => (id !== null && gone.has(id) ? null : id))
      await update($, seen, ids => ids.filter(one => !gone.has(one)), {
        lasts: 'transcript',
      })
      await update($, discussing, ids => ids.filter(one => !gone.has(one)), {
        lasts: 'transcript',
      })
    }

    const toggle = (id: string, option: string) =>
      update(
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

    // One question's answer as Claude reads it, with what it needs to act on it.
    const answerLine = (question: Question, reply: string): string => {
      const moved =
        question.status === 'assumed'
          ? ` You had gone ahead assuming: "${question.assumption}". Reconcile your work with this answer.`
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

    // The cards go first and the send is not awaited: while Claude is in a
    // long tool call the send resolves late, past a press's ten seconds, and
    // a card still standing reads as a press that did nothing. A send that
    // fails or is dropped puts the questions back and says so.
    // `wait: false`: the answer joins a running turn rather than waiting for
    // the session to go idle.
    const deliver = async (
      answers: readonly { question: Question; reply: string }[],
      text: string,
    ) => {
      const kept = Object.fromEntries(
        answers.flatMap(({ question }) => {
          const draft = held[question.id]

          return draft === undefined ? [] : [[question.id, draft]]
        }),
      )

      for (const { question, reply } of answers) {
        await remove(question.id)
        await note(question, 'answered', reply)
      }

      const names = answers.map(({ question }) => question.id).join(', ')
      const restore = async (reason: string) => {
        await update(
          $,
          questions,
          list => [
            ...list,
            ...answers
              .map(({ question }) => question)
              .filter(one => !list.some(other => other.id === one.id)),
          ],
          { lasts: 'transcript' },
        )
        await update($, drafts, map => ({ ...map, ...kept }), {
          lasts: 'transcript',
        })
        await update(
          $,
          history,
          list =>
            list.filter(
              one => !answers.some(({ question }) => question.id === one.id),
            ),
          { lasts: 'transcript' },
        )
        $.ui.toast(
          `Answer to ${names} was not delivered (${reason}). Back in the queue.`,
        )
      }
      void $.prompt
        .submit({ text, wait: false })
        .then(sent => (sent.drop === undefined ? undefined : restore(sent.drop)))
        .catch(() => restore('the send failed'))
    }

    // Sends a group's held answers as one message: when every question in it
    // has one, or sooner when the person says to send what they have.
    const settle = async (title: string, isForced: boolean) => {
      const latest = await read($, drafts)
      const members = (await read($, questions)).filter(
        one => one.status === 'open' && one.group === title,
      )
      const answered = members.filter(one => latest[one.id] !== undefined)
      const rest = members.filter(one => latest[one.id] === undefined)

      if (answered.length === 0 || (!isForced && rest.length > 0)) {
        return
      }

      const answers = answered.map(question => ({
        question,
        reply: latest[question.id] ?? '',
      }))
      const more =
        rest.length === 0
          ? ''
          : ` Still unanswered in this group: ${rest.map(one => one.id).join(', ')}.`

      await deliver(
        answers,
        `Answers to the queued group "${title}": ${answers
          .map(({ question, reply }) => answerLine(question, reply))
          .join(' ')}${more}`,
      )
    }

    const respond = async (question: Question, answer: string) => {
      const reply = answer.trim()

      if (reply === '') {
        return
      }

      // In a group the answer is held, and goes with the others.
      if (question.group !== undefined && question.status === 'open') {
        await update($, drafts, map => ({ ...map, [question.id]: reply }), {
          lasts: 'transcript',
        })
        await update($, expanded, id => (id === question.id ? null : id))
        await settle(question.group, false)

        return
      }

      await deliver(
        [{ question, reply }],
        `Answer to queued question ${answerLine(question, reply)}`,
      )
    }

    // Dismissing the last unanswered question of a group completes it.
    const dismiss = async (question: Question) => {
      await remove(question.id)
      await note(question, 'dismissed', 'Dismissed')

      if (question.group !== undefined && question.status === 'open') {
        await settle(question.group, false)
      }
    }

    // Opens the question in chat instead of answering it. It stays queued,
    // marked as under discussion, until it is answered here, dismissed, or
    // Claude closes it with `resolve`.
    const discuss = async (question: Question) => {
      const options =
        question.options.length > 0
          ? ` The options you offered: ${question.options.join('; ')}.`
          : ''
      const moved =
        question.status === 'assumed'
          ? ` You had gone ahead assuming: "${question.assumption}".`
          : ''
      // Marked first and sent unawaited, as an answer is: see `deliver`.
      await update(
        $,
        discussing,
        ids => (ids.includes(question.id) ? ids : [...ids, question.id]),
        { lasts: 'transcript' },
      )
      await update(
        $,
        seen,
        ids => (ids.includes(question.id) ? ids : [...ids, question.id]),
        { lasts: 'transcript' },
      )
      const unmark = async (reason: string) => {
        await update(
          $,
          discussing,
          ids => ids.filter(one => one !== question.id),
          { lasts: 'transcript' },
        )
        $.ui.toast(
          `"Let's discuss" for ${question.id} was not delivered (${reason}).`,
        )
      }
      void $.prompt
        .submit({
          text: `Let's discuss queued question ${question.id} ("${question.text}") before I answer it.${options}${moved} Lay out the trade-offs and your recommendation here in chat. The question stays in the queue: once we settle it in conversation, call resolve with its id.`,
          wait: false,
        })
        .then(sent => (sent.drop === undefined ? undefined : unmark(sent.drop)))
        .catch(() => unmark('the send failed'))
    }

    // A multi-select answer is the ticked options in the order Claude listed
    // them, with anything typed added last.
    const chosen = (question: Question): string[] =>
      question.options.filter(option =>
        (ticks[question.id] ?? []).includes(option),
      )

    // Set here, told to Claude at once: the note joins its next request, in
    // the middle of a turn too.
    const setLevel = async (next: Level) => {
      await update($, level, () => next, { lasts: 'transcript' })
      await update($, announced, () => stamp(next, off))
      await $.session
        .append({
          message: {
            type: 'user',
            content: [{ type: 'text', text: levelNote(next, off) }],
          },
        })
        .catch(() =>
          $.ui.toast('The new level will reach Claude with your next prompt.'),
        )
    }

    // Sets a question aside, or brings it back. Set aside it leaves the list
    // and the counts, and Claude is told not to expect the answer soon.
    const defer = async (question: Question, isDeferred: boolean) => {
      await update(
        $,
        questions,
        list =>
          list.map(one =>
            one.id === question.id ? { ...one, isDeferred } : one,
          ),
        { lasts: 'transcript' },
      )
      await update($, expanded, id => (id === question.id ? null : id))
      await update(
        $,
        seen,
        ids => (ids.includes(question.id) ? ids : [...ids, question.id]),
        { lasts: 'transcript' },
      )

      if (!isDeferred) {
        return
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
                text: `[cc-docket] The user deferred ${question.id} ("${question.text}"): they will answer it later. ${then}`,
              },
            ],
          },
        })
        .catch(() => undefined)
    }

    // Has Claude look over its work for decisions it has been guessing at.
    const sweep = () => {
      void $.prompt
        .submit({
          text: 'I pressed "Check for open questions" in the CC-Docket pane. Look over what you are working on and queue, with the ask tool, any decision you have been guessing at or are about to guess at, at my queueing level. If there is none, say so in a line.',
          wait: false,
        })
        .catch(() =>
          $.ui.toast('That did not reach Claude. Try again in a moment.'),
        )
      $.ui.toast('Asked Claude to check for open questions.')
    }

    // What one question is, in a few plain words: its colour and the marks
    // that go beside it. Colour is in the text, never behind it.
    const tintOf = (question: Question): Color =>
      question.status === 'assumed' || question.isDeferred === true
        ? 'inactive'
        : isBlocker(question)
          ? 'error'
          : HEAT_COLOR[heatOf(question)]
    const marksOf = (question: Question): Mark[] => {
      const isAssumed = question.status === 'assumed'
      const mode = modeOf(question)

      const marks: (Mark | false)[] = [
        isAssumed && { text: 'Moved on', color: 'inactive' },
        !isAssumed && mode === 'blocked' && { text: 'Blocked', color: 'error' },
        !isAssumed &&
          mode === 'wait' && { text: 'Waiting on you', color: 'warning' },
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
        question.agentId !== undefined && `Asked by ${askerOf(question)}`,
        question.orphan === 'held' && 'Asker finished · Claude holds this',
        question.orphan === 'unsettled' &&
          'Asker finished · Claude is settling it',
        question.askedAt !== undefined && ago(clock - question.askedAt),
      ].filter((fact): fact is string => typeof fact === 'string')

    // What answers a question: its context, its options, a field for words of
    // the person's own, and the two ways out. The same under the hero and
    // under an opened row.
    const body = (question: Question) => {
      const isAssumed = question.status === 'assumed'
      const selection = chosen(question)
      const draft = isAssumed ? undefined : held[question.id]

      return (
        <Box key={`body-${question.id}`} flexDirection="column" gap={1}>
          {question.context !== '' && <Text>{question.context}</Text>}
          {isAssumed && (
            <Text dimColor>
              {question.agentId === undefined ? 'Claude' : 'It'} went with:{' '}
              {question.assumption}
            </Text>
          )}
          {draft !== undefined && (
            <Text color="success" size="footnote">
              Your answer, held until the group is sent: {draft}
            </Text>
          )}
          {question.isMulti && (
            <Text dimColor size="footnote">
              Pick any that apply, then send.
            </Text>
          )}
          {question.options.length > 0 && (
            <Box flexDirection="row" flexWrap="wrap" gap={1}>
              {question.options.map((option, index) => {
                const isTicked = selection.includes(option)

                return question.isMulti ? (
                  <Button
                    key={`option-${question.id}-${index}`}
                    label={`${isTicked ? '☑' : '☐'} ${option}`}
                    variant={isTicked ? 'primary' : 'secondary'}
                    onPress={() => toggle(question.id, option)}
                  />
                ) : (
                  <Button
                    key={`option-${question.id}-${index}`}
                    label={option}
                    variant={draft === option ? 'primary' : 'secondary'}
                    onPress={() => respond(question, option)}
                  />
                )
              })}
            </Box>
          )}
          <Input
            key={`answer-${question.id}`}
            placeholder={
              question.isMulti
                ? 'Add a note to your picks, or type your own answer'
                : 'Or type your own answer'
            }
            submitLabel="send"
            onSubmit={value => {
              void respond(
                question,
                [...selection, value.trim()].filter(Boolean).join('; '),
              )
            }}
          />
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            {question.isMulti && (
              <Button
                key={`send-${question.id}`}
                label={
                  selection.length === 0
                    ? 'Pick at least one'
                    : `Send ${count(selection.length, 'pick')}`
                }
                variant={selection.length === 0 ? 'secondary' : 'primary'}
                dimColor={selection.length === 0}
                onPress={() => respond(question, selection.join('; '))}
              />
            )}
            <Button
              key={`discuss-${question.id}`}
              label={
                talking.includes(question.id) ? 'Discuss again' : "Let's discuss"
              }
              onPress={() => discuss(question)}
            />
            {question.status === 'open' && (
              <Button
                key={`defer-${question.id}`}
                label={question.isDeferred === true ? 'Bring back' : 'Defer'}
                dimColor={question.isDeferred !== true}
                onPress={() => defer(question, question.isDeferred !== true)}
              />
            )}
            <Button
              key={`dismiss-${question.id}`}
              label="Dismiss"
              dimColor
              onPress={() => dismiss(question)}
            />
          </Box>
        </Box>
      )
    }

    // A question laid open: one bordered card that holds its state, its text
    // in full and what answers it. The question that leads the pane is one,
    // open until the person closes it and its text the largest on the pane;
    // any other row becomes one while it is open, in place of its line.
    const card = (question: Question, isLead: boolean) => {
      const isOpen = isLead ? open !== `closed:${question.id}` : true

      return (
        <Box
          key={`card-${question.id}`}
          flexDirection="column"
          gap={1}
          borderStyle="round"
          borderColor={tintOf(question)}
          borderDimColor={question.status === 'assumed'}
          paddingX={1}
        >
          <Button
            key={`toggle-${question.id}`}
            plain
            label={`${isOpen ? 'Collapse' : 'Expand'} ${question.id}`}
            onPress={async () => {
              await update($, expanded, () =>
                isLead && isOpen ? `closed:${question.id}` : null,
              )
              await update(
                $,
                seen,
                ids => (ids.includes(question.id) ? ids : [...ids, question.id]),
                { lasts: 'transcript' },
              )
            }}
          >
            <Text color={tintOf(question)}>●</Text>{' '}
            {marksOf(question).map(mark => (
              <Text color={mark.color} weight="semibold" size="footnote">
                {mark.text}{' '}
              </Text>
            ))}
            <Text dimColor size="footnote">
              {[...factsOf(question), question.id].join(' · ')} {isOpen ? '▾' : '▸'}
            </Text>
          </Button>
          <Text size={isLead ? 'heading' : 'body'} weight="semibold">
            {question.text}
          </Text>
          {isOpen && body(question)}
        </Box>
      )
    }

    // Every other question: one line, on the list's one left edge. Its text
    // is heavy until the person has opened it, as unread mail is. Opened, it
    // is a card.
    const row = (question: Question) => {
      const isAssumed = question.status === 'assumed'

      if (open === question.id) {
        return card(question, false)
      }

      return (
        <Box key={`row-${question.id}`} flexDirection="column">
          <Button
            key={`toggle-${question.id}`}
            plain
            label={`Expand ${question.id}`}
            onPress={() => expand(question.id, false)}
          >
            <Text color={tintOf(question)}>●</Text>{' '}
            {marksOf(question).map(mark => (
              <Text color={mark.color} size="footnote">
                {mark.text}{' '}
              </Text>
            ))}
            <Text
              dimColor={isAssumed}
              weight={isUnread(question) ? 'semibold' : 'regular'}
            >
              {question.text}
            </Text>{' '}
            <Text dimColor>▸</Text>
          </Button>
          {!isAssumed && held[question.id] !== undefined && (
            <Box paddingLeft={2}>
              <Text color="success" size="footnote">
                Your answer, held until the group is sent: {held[question.id]}
              </Text>
            </Box>
          )}
          {isAssumed && (
            <Box paddingLeft={2}>
              <Text dimColor size="footnote">
                {question.agentId === undefined ? 'Claude' : 'It'} went with:{' '}
                {question.assumption}
              </Text>
            </Box>
          )}
        </Box>
      )
    }

    // A group: one line that says what it is and how far along, opened to
    // its questions by a press. The group that leads its list starts open.
    const container = (title: string) => {
      const members = membersOf(title)
      const one = members[0]

      if (one === undefined) {
        return null
      }

      const done = members.filter(each => held[each.id] !== undefined).length
      const isLeading = pinned[0]?.group === title || queued[0]?.group === title
      const isShown = byHand[`group:${slug(title)}`] ?? isLeading
      const isFresh = members.some(isUnread)

      return (
        <Box key={`group-${slug(title)}`} flexDirection="column">
          <Button
            key={`group-toggle-${slug(title)}`}
            plain
            label={`${isShown ? 'Collapse' : 'Expand'} ${title}`}
            onPress={() =>
              update(
                $,
                tiers,
                map => ({ ...map, [`group:${slug(title)}`]: !isShown }),
                { lasts: 'transcript' },
              )
            }
          >
            <Text color={tintOf(one)}>●</Text>{' '}
            <Text weight={isFresh ? 'semibold' : 'regular'}>{title}</Text>{' '}
            <Text dimColor>
              · {count(members.length, 'question')} · {done} answered{' '}
              {isShown ? '▾' : '▸'}
            </Text>
          </Button>
          {isShown && (
            <Box flexDirection="column" paddingLeft={2}>
              <Text dimColor size="footnote">
                Answered together, sent as one message.
              </Text>
              {members.map(row)}
              {done > 0 && done < members.length && (
                <Button
                  key={`group-send-${slug(title)}`}
                  label={`Send what I have (${done} of ${members.length})`}
                  onPress={() => settle(title, true)}
                />
              )}
            </Box>
          )}
        </Box>
      )
    }

    // A list's rows, each group drawn once, where its first question falls.
    const laidOut = (list: readonly Question[]) => {
      const drawn = new Set<string>()

      return list.flatMap(one => {
        if (one.group === undefined) {
          return [row(one)]
        }

        if (drawn.has(one.group)) {
          return []
        }

        drawn.add(one.group)

        return [container(one.group)]
      })
    }

    const section = (heat: Heat) => {
      const inTier = waiting.filter(one => heatOf(one) === heat)

      if (inTier.length === 0) {
        return null
      }

      const isShown = isTierOpen(heat)
      const fresh = inTier.filter(one => !looked.includes(one.id)).length

      return (
        <Box key={`tier-${heat}`} flexDirection="column">
          <Button
            key={`tier-toggle-${heat}`}
            plain
            label={`${isShown ? 'Collapse' : 'Expand'} ${HEAT_NAME[heat]} tier`}
            onPress={() =>
              update(
                $,
                tiers,
                map => ({
                  // What was set under another hottest tier is dropped here.
                  ...Object.fromEntries(
                    Object.entries(map).filter(
                      ([key]) => !isTierKey(key) || isByHand,
                    ),
                  ),
                  [heat]: !isShown,
                  [`at:${hottest}`]: true,
                }),
                { lasts: 'transcript' },
              )
            }
          >
            <Text dimColor>{isShown ? '▾' : '▸'}</Text>{' '}
            <Text color={HEAT_COLOR[heat]} weight="semibold">
              {HEAT_NAME[heat]}
            </Text>{' '}
            <Text dimColor>
              {count(inTier.length, 'question')}
              {fresh > 0 && ` · ${fresh} new`}
            </Text>
          </Button>
          {isShown && laidOut(inTier)}
        </Box>
      )
    }

    // One line per subagent for what it decided alone, closed until asked for.
    const roll = (agentId: string) => {
      const theirs = assumed.filter(one => one.agentId === agentId)
      const one = theirs[0]
      const isShown = byHand[`agent:${agentId}`] ?? false

      if (one === undefined) {
        return null
      }

      return (
        <Box key={`agent-${agentId}`} flexDirection="column">
          <Button
            key={`agent-toggle-${agentId}`}
            plain
            dimColor
            label={`${isShown ? 'Collapse' : 'Expand'} ${askerOf(one)}`}
            onPress={() =>
              update(
                $,
                tiers,
                map => ({ ...map, [`agent:${agentId}`]: !isShown }),
                { lasts: 'transcript' },
              )
            }
          >
            {isShown ? '▾' : '▸'} {askerOf(one)} made{' '}
            {count(theirs.length, 'assumption')}
          </Button>
          {isShown && (
            <Box flexDirection="column" paddingLeft={2}>
              {theirs.map(row)}
            </Box>
          )}
        </Box>
      )
    }

    const headline =
      blocking > 0
        ? `${count(blocking, 'thing')} blocking work`
        : pending > 0
          ? `${count(pending, 'question')} waiting`
          : assumed.length > 0
            ? `${assumed.length} decided without you`
            : 'Nothing needs you'
    // Nothing waits, yet Claude went ahead on guesses: that is worth a look,
    // and is said at full strength where "nothing needs you" is said quietly.
    const isReviewDue = blocking === 0 && pending === 0 && assumed.length > 0
    const headlineColor: Color =
      blocking > 0 ? 'error' : pending > 0 || isReviewDue ? 'text' : 'success'

    // As a widget: the headline and the counts, and nothing to press.
    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="column" paddingX={1}>
          <Text color={headlineColor} weight="semibold">
            {headline}
          </Text>
          <Text dimColor size="footnote">
            {HEADING}: {blocking} blocking · {pending} waiting ·{' '}
            {assumed.length} moved on
          </Text>
        </Box>
      )
    }

    // The top of the pane, the same whatever the queue holds.
    const header = (
      <Box
        key="header"
        flexDirection="row"
        justifyContent="space-between"
        alignItems="center"
      >
        <Box flexDirection="column">
          <Text size="title" weight="semibold">
            {HEADING}
          </Text>
          {blocking > 0 ? (
            <Text color="error">{headline}</Text>
          ) : isReviewDue ? (
            <Text>
              {headline}
              {off && ' · switched off'}
            </Text>
          ) : (
            <Text dimColor>
              {headline}
              {off && ' · switched off'}
            </Text>
          )}
        </Box>
        <Button
          key="settings-toggle"
          plain
          dimColor
          label={isOpenSettings ? 'Hide settings' : 'Settings'}
          onPress={() => update($, isSettingsOpen, isOpen => !isOpen)}
        >
          ⚙ {isOpenSettings ? '▾' : '▸'}
        </Button>
      </Box>
    )
    const settings = isOpenSettings && (
      <Box
        key="settings"
        flexDirection="column"
        gap={1}
        borderStyle="round"
        borderDimColor
        paddingX={1}
      >
        <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
          <Text weight="semibold">CC-Docket</Text>
          <Button
            key="switch-on"
            label="On"
            variant={off ? 'secondary' : 'primary'}
            onPress={() => setOff($, false)}
          />
          <Button
            key="switch-off"
            label="Off"
            variant={off ? 'primary' : 'secondary'}
            onPress={() => setOff($, true)}
          />
        </Box>
        <Text dimColor size="footnote">
          {off
            ? 'Off: Claude asks in chat. Questions already here can still be answered.'
            : 'On: Claude parks questions here and keeps working.'}
        </Text>
        <Text weight="semibold">How readily Claude asks</Text>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {LEVELS.map(one => (
            <Button
              key={`level-${one}`}
              label={LEVEL_NAME[one]}
              variant={one === now ? 'primary' : 'secondary'}
              onPress={() => setLevel(one)}
            />
          ))}
        </Box>
        <Text dimColor size="footnote">
          {LEVEL_HELP[now]}
        </Text>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          <Button
            key="sweep-settings"
            label="Check for open questions"
            onPress={sweep}
          />
          <Button
            key="settings-done"
            label="Done"
            dimColor
            onPress={() => update($, isSettingsOpen, () => false)}
          />
        </Box>
        <Text dimColor size="caption">
          Pane width: {columns} columns ({width} layout)
        </Text>
      </Box>
    )

    // The three counts, always there, at nought too: tiles where there is
    // room for them, one line where there is not.
    const tile = (label: string, value: number, tint: Color) => (
      <Box
        key={`tile-${slug(label)}`}
        flexDirection="column"
        flexGrow={1}
        borderStyle="round"
        borderColor="inactive"
        paddingX={1}
      >
        <Text
          size="title"
          weight="semibold"
          tabular
          color={value === 0 ? 'inactive' : tint}
        >
          {String(value)}
        </Text>
        <Text dimColor size="footnote">
          {label}
        </Text>
      </Box>
    )
    const counters =
      width === 'narrow' ? (
        <Text key="counters" dimColor size="footnote">
          {blocking} blocking · {pending} waiting · {assumed.length} moved on
        </Text>
      ) : (
        <Box key="counters" flexDirection="row" gap={1}>
          {tile('Blocking', blocking, 'error')}
          {tile('Waiting', pending, 'text')}
          {tile('Moved on', assumed.length, 'text')}
        </Box>
      )

    const heading = (text: string) => <Text weight="semibold">{text}</Text>

    const main = (
      <Box key="main" flexDirection="column" gap={1}>
        {hero !== undefined && card(hero, true)}
        {blockers.length > 0 && (
          <Box key="blockers" flexDirection="column" paddingTop={sectionGap}>
            {heading(hero !== undefined && isBlocker(hero) ? 'Also blocking work' : 'Blocking work')}
            {laidOut(blockers)}
          </Box>
        )}
        {waiting.length > 0 && (
          <Box key="next" flexDirection="column" paddingTop={sectionGap}>
            {heading('Up next')}
            {HEATS.map(section)}
          </Box>
        )}
      </Box>
    )

    // What Claude went ahead on: one line until it is opened.
    // Closed while questions wait above it; open when it is all there is.
    const isMovedShown = byHand.moved ?? unanswered.length === 0
    const movedOn = assumed.length > 0 && (
      <Box key="moved" flexDirection="column" paddingTop={sectionGap}>
        <Box
          flexDirection="row"
          justifyContent="space-between"
          alignItems="center"
        >
          <Button
            key="moved-toggle"
            plain
            label={`${isMovedShown ? 'Collapse' : 'Expand'} moved on`}
            onPress={() =>
              update($, tiers, map => ({ ...map, moved: !isMovedShown }), {
                lasts: 'transcript',
              })
            }
          >
            <Text weight="semibold">{assumed.length} moved on</Text>{' '}
            <Text dimColor>· still answerable {isMovedShown ? '▾' : '▸'}</Text>
          </Button>
          {isMovedShown && (
            <Button
              key="clear-assumed"
              label={`Clear ${assumed.length}`}
              dimColor
              onPress={clearAssumed}
            />
          )}
        </Box>
        {isMovedShown && mine.map(row)}
        {isMovedShown && agents.map(roll)}
      </Box>
    )

    // What the person set aside: one line until it is opened.
    const isDeferredShown = byHand.deferred ?? false
    const setAside = deferred.length > 0 && (
      <Box key="deferred" flexDirection="column" paddingTop={sectionGap}>
        <Button
          key="deferred-toggle"
          plain
          label={`${isDeferredShown ? 'Collapse' : 'Expand'} deferred`}
          onPress={() =>
            update($, tiers, map => ({ ...map, deferred: !isDeferredShown }), {
              lasts: 'transcript',
            })
          }
        >
          <Text weight="semibold">{deferred.length} deferred</Text>{' '}
          <Text dimColor>· answer when you like {isDeferredShown ? '▾' : '▸'}</Text>
        </Button>
        {isDeferredShown && deferred.map(row)}
      </Box>
    )

    // What was decided, newest first: what the pane holds when the queue is
    // short, so that it is a record and never an empty box.
    const shown = past.slice(0, width === 'narrow' ? 3 : width === 'medium' ? 5 : 8)
    const recent = (
      <Box key="history" flexDirection="column" paddingTop={sectionGap}>
        <Box flexDirection="row" justifyContent="space-between">
          {heading('Recent decisions')}
          <Text dimColor size="caption">
            {count(asked, 'question')} asked
          </Text>
        </Box>
        {shown.length === 0 && (
          <Text dimColor size="footnote">
            None yet. Questions Claude can keep working past collect here, and
            what you decide is listed below them.
          </Text>
        )}
        {shown.map(one => (
          <Text size="footnote">
            <Text color={one.kind === 'answered' ? 'success' : 'inactive'}>
              {one.kind === 'answered' ? '✓' : one.kind === 'assumed' ? '→' : '·'}
            </Text>{' '}
            {one.text} <Text dimColor>{one.outcome}</Text>{' '}
            <Text dimColor>· {ago(clock - one.at)}</Text>
          </Text>
        ))}
      </Box>
    )

    const footer = (
      <Box
        key="footer"
        flexDirection="row"
        flexWrap="wrap"
        justifyContent="space-between"
        alignItems="center"
        gap={1}
      >
        <Text dimColor size="footnote">
          Asks {LEVEL_NAME[now].toLowerCase()}
        </Text>
        {all.length === 0 && (
          <Button key="sweep" label="Check for open questions" onPress={sweep} />
        )}
      </Box>
    )

    // Wide: the questions on the left, the record on the right.
    if (width === 'wide' && all.length > 0) {
      return (
        <Box flexDirection="column" gap={1} paddingX={1}>
          {header}
          {settings}
          <Box flexDirection="row" gap={3}>
            <Box flexDirection="column" gap={1} width="60%">
              {main}
            </Box>
            <Box flexDirection="column" gap={1} flexGrow={1}>
              {counters}
              {movedOn}
              {setAside}
              {recent}
            </Box>
          </Box>
          {footer}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap={1} paddingX={1}>
        {header}
        {settings}
        {counters}
        {all.length > 0 && main}
        {movedOn}
        {setAside}
        {recent}
        {footer}
      </Box>
    )
  })

  // The row above the prompt: what says the queue changed while the pane is
  // closed, scrolled away or simply not looked at. Gone once nothing waits.
  // One dot, one sentence, one button: it is beside the prompt all session.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const waiting = byHeat((await read($, questions)).filter(isWaiting))
    const blockers = waiting.filter(isBlocker)
    // A blocker leads the row whatever its heat.
    const hottest = blockers[0] ?? waiting[0]

    if (e.props.hasSurvey || hottest === undefined) {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)
    const looked = await read($, seen)
    const fresh = waiting.filter(one => !looked.includes(one.id)).length
    const tint: Color = blockers.length > 0 ? 'error' : HEAT_COLOR[hottest.heat]
    const summary = [
      blockers.length > 0 &&
        `${count(blockers.length, 'blocker')}: ${blockers
          .map(one => one.blocks ?? 'everything')
          .join(', ')
          .slice(0, 50)}`,
      `${count(waiting.length, 'question')} waiting`,
      fresh > 0 && `${fresh} new`,
    ]
      .filter(Boolean)
      .join(' · ')

    return (
      <Box flexDirection="row" gap={1} alignItems="center">
        <Text color={tint}>●</Text>
        <Text color={blockers.length > 0 ? 'error' : 'text'} weight="semibold">
          {summary}
        </Text>
        <Text dimColor>{hottest.text.slice(0, 60)}</Text>
        <Button
          key="show-questions"
          label="Show"
          onPress={() => $.ui.open({ id: PANE, title: TITLE, focus: true })}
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
