import { atom, read, update } from 'claude-code'
import type { Color, EngineInterface, Register } from 'claude-code'
import { VERSION } from './version'

import type {
  Catching,
  Elsewhere,
  Sharing,
  Priority,
  Level,
  Mode,
  Notifying,
  Parcel,
  Past,
  Question,
} from '../types'

// A queue of the questions Claude has for the person: tools Claude calls that
// do not pause the session, a pane that lists what they queued, and answers
// that reach Claude as messages. The queue is kept with the conversation.
// Not built: a way for the person to defer a question, and a tool for Claude
// to change a queued question's priority.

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
/**
 * How long the person may have done nothing before they count as away: the
 * blocking dialog is shown to someone who is there, and queued for someone
 * who is not.
 */
const QUIET_MS = 2 * 60 * 1000
const DIALOG = 'AskUserQuestion'
/** Claude Code's own notifier: a desktop notification, and a push to the phone under Remote Control. */
const NOTIFIER = 'PushNotification'
/** No more than one notification in this long, however many questions arrive. */
const NOTIFY_GAP_MS = 60 * 1000
/** How long a test notification waits, so the person can look away first. */
const TEST_DELAY_MS = 20 * 1000
const NOTIFYINGS: readonly Notifying[] = ['blockers', 'never']
const NOTIFYING_NAME: Record<Notifying, string> = {
  blockers: 'When Claude is stopped',
  never: 'Never',
}
const NOTIFYING_HELP: Record<Notifying, string> = {
  blockers:
    'A question that has stopped Claude asks Claude Code\'s own notifier to tell you, once, if you have been quiet for two minutes. Whether it arrives is up to Claude Code: try it with /docket notify test.',
  never: 'No notifications. You see a question when you look.',
}
const SHARINGS: readonly Sharing[] = ['counts', 'text']
const SHARING_NAME: Record<Sharing, string> = {
  counts: 'Counts only',
  text: 'The first question too',
}
const SHARING_HELP: Record<Sharing, string> = {
  counts:
    'Your other sessions are told this folder\'s name and how many questions wait here. No question\'s text leaves this session.',
  text: 'Your other sessions are also shown the first question waiting here, so you can tell whether to come over. Its text is kept in Claude Code\'s plugin store while it waits.',
}
const CATCHINGS: readonly Catching[] = ['quiet', 'always', 'never']
const CATCHING_NAME: Record<Catching, string> = {
  quiet: "When I've been quiet",
  always: 'Always',
  never: 'Never',
}
const CATCHING_HELP: Record<Catching, string> = {
  quiet:
    'If you have typed or pressed something in the last two minutes, Claude\'s blocking dialog is shown as usual. Otherwise its questions are queued here and Claude carries on.',
  always: 'Claude\'s blocking dialog is never shown: its questions are queued here.',
  never: 'Claude\'s blocking dialog is shown as usual.',
}
/** How many unanswered questions one group may hold: past this it is a form. */
const GROUP_CAP = 5
/** How many decisions the record keeps. */
const HISTORY_CAP = 30
/** Pane widths, in character columns, where the layout changes. */
const NARROW = 56
const WIDE = 110
const MODES: readonly Mode[] = ['assume', 'wait', 'blocked']

const PRIORITIES: readonly Priority[] = ['high', 'medium', 'low']
const PRIORITY_NAME: Record<Priority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}
const PRIORITY_COLOR: Record<Priority, Color> = {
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
const cursor = atom({ plugin: 'cc-docket', key: 'cursor' } as const, null)
const outbox = atom({ plugin: 'cc-docket', key: 'outbox' } as const, [])
const lastFailure = atom(
  { plugin: 'cc-docket', key: 'lastFailure' } as const,
  '',
)
const counter = atom({ plugin: 'cc-docket', key: 'counter' } as const, 0)
const picked = atom({ plugin: 'cc-docket', key: 'picked' } as const, {})
const seen = atom({ plugin: 'cc-docket', key: 'seen' } as const, [])
const discussing = atom(
  { plugin: 'cc-docket', key: 'discussing' } as const,
  [],
)
const history = atom({ plugin: 'cc-docket', key: 'history' } as const, [])
const tick = atom({ plugin: 'cc-docket', key: 'tick' } as const, 0)
const elsewhere = atom({ plugin: 'cc-docket', key: 'elsewhere' } as const, [])
const recentLines = atom({ plugin: 'cc-docket', key: 'recentLines' } as const, [])
const repeated = atom({ plugin: 'cc-docket', key: 'repeated' } as const, [])
const sharing = atom({ plugin: 'cc-docket', key: 'sharing' } as const, 'counts')
const drafts = atom({ plugin: 'cc-docket', key: 'drafts' } as const, {})
const level = atom(
  { plugin: 'cc-docket', key: 'level' } as const,
  'moderately',
)
const isOff = atom({ plugin: 'cc-docket', key: 'isOff' } as const, false)
const catching = atom({ plugin: 'cc-docket', key: 'catching' } as const, 'quiet')
const lastActAt = atom({ plugin: 'cc-docket', key: 'lastActAt' } as const, 0)
const notifying = atom(
  { plugin: 'cc-docket', key: 'notifying' } as const,
  'blockers',
)
const lastNotifiedAt = atom(
  { plugin: 'cc-docket', key: 'lastNotifiedAt' } as const,
  0,
)
const lastNotice = atom({ plugin: 'cc-docket', key: 'lastNotice' } as const, '')
const hasAskedThisTurn = atom(
  { plugin: 'cc-docket', key: 'hasAskedThisTurn' } as const,
  false,
)
const turnBeganAt = atom({ plugin: 'cc-docket', key: 'turnBeganAt' } as const, 0)
const hasBeenReminded = atom(
  { plugin: 'cc-docket', key: 'hasBeenReminded' } as const,
  false,
)
const isSettingsOpen = atom(
  { plugin: 'cc-docket', key: 'isSettingsOpen' } as const,
  false,
)
const announced = atom({ plugin: 'cc-docket', key: 'announced' } as const, '')
const tiers = atom({ plugin: 'cc-docket', key: 'tiers' } as const, {})

const asText = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : ''

const asPriority = (value: unknown): Priority =>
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
 * Every read and write of the questions goes through these two, so none sees
 * the earlier form. A write is always kept with the conversation.
 */
const readQuestions = async ($: EngineInterface): Promise<Question[]> =>
  (await read($, questions)).map(current)

const updateQuestions = async (
  $: EngineInterface,
  change: (list: Question[]) => Question[],
): Promise<void> => {
  await update($, questions, list => change(list.map(current)), {
    lasts: 'transcript',
  })
  // Other sessions count what waits here: tell them, without holding this up.
  void publish($)
}

// ---------------------------------------------------------------------------
// The count across sessions. Each session with something waiting keeps one
// entry in the plugin's store, which every session of this person's reads:
// its folder's name and two counts, renewed each minute. No question's text
// goes there unless the person sets this session to share its first one. An
// entry that stops being renewed belongs to a session that has gone, and is
// dropped by whoever reads it next.
// ---------------------------------------------------------------------------

/** What a session's entry in the store is keyed by, before its id. */
const ENTRY = 'session:'
/** How much of a shared question another session is shown. */
const TOP_LENGTH = 80
/** An entry older than this was not renewed: its session has gone. */
const STALE_MS = 3 * 60 * 1000

const folderOf = (cwd: string): string =>
  cwd.split(/[\\/]/).filter(part => part !== '').pop() ?? cwd

/** An entry as read back from the store, or nothing if it is not one. */
const asElsewhere = (value: unknown): Elsewhere | undefined => {
  if (typeof value !== 'object' || value === null) {
    return undefined
  }

  const { folder, blocking, waiting, at, top } = value as Record<string, unknown>

  if (
    typeof folder !== 'string' ||
    typeof blocking !== 'number' ||
    typeof waiting !== 'number' ||
    typeof at !== 'number'
  ) {
    return undefined
  }

  // A model in another session wrote the question: it is cut and cleaned here
  // as a question of this session's is, before anyone is shown it.
  const first = oneLine(top, TOP_LENGTH)

  return {
    folder: oneLine(folder, 60),
    blocking,
    waiting,
    at,
    ...(first === '' ? {} : { top: first }),
  }
}

/**
 * Writes how this session's queue stands, or removes its entry when nothing
 * waits. The store is a file with a lock: a write that cannot get it is left
 * for the next minute.
 */
const publish = async ($: EngineInterface): Promise<void> => {
  try {
    const key = `${ENTRY}${await $.session.id()}`
    const all = await readQuestions($)
    const waiting = all.filter(isWaiting)
    const blocking = waiting.filter(isBlocker).length

    if (waiting.length === 0) {
      await $.store.delete(key)

      return
    }

    const entry: Elsewhere = {
      folder: folderOf(await $.session.cwd()),
      blocking,
      waiting: waiting.length - blocking,
      at: await $.clock.now(),
      ...((await read($, sharing)) === 'text'
        ? { top: oneLine(inQueueOrder(all)[0]?.text, TOP_LENGTH) }
        : {}),
    }
    await $.store.set(key, entry)
  } catch {
    // Renewed again within the minute.
  }
}

/** Reads the other sessions' entries into this session's state, dropping stale ones. */
const survey = async ($: EngineInterface): Promise<Elsewhere[]> => {
  const found: Elsewhere[] = []

  try {
    const mine = `${ENTRY}${await $.session.id()}`
    const here = folderOf(await $.session.cwd())
    const now = await $.clock.now()

    for (const key of await $.store.keys()) {
      if (!key.startsWith(ENTRY) || key === mine) {
        continue
      }

      const entry = asElsewhere(await $.store.get(key))

      if (entry === undefined || now - entry.at > STALE_MS) {
        await $.store.delete(key).catch(() => undefined)
        continue
      }

      // A second session in this folder would read as this one by its name.
      found.push(
        entry.folder === here
          ? { ...entry, folder: `${entry.folder} (another session)` }
          : entry,
      )
    }
  } catch {
    // The store could not be read: say nothing of other sessions this time.
  }

  // Blocked sessions first, then the fullest.
  found.sort((a, b) => b.blocking - a.blocking || b.waiting - a.waiting)
  await update($, elsewhere, () => found)

  return found
}

const standingOf = (one: Elsewhere): string =>
  [one.blocking > 0 && `${one.blocking} blocking`, one.waiting > 0 && `${one.waiting} waiting`]
    .filter(Boolean)
    .join(', ') + (one.top === undefined ? '' : ` (${one.top})`)

/** The other sessions in a line, or nothing when none has anything waiting. */
const elsewhereText = (others: readonly Elsewhere[]): string =>
  others.length === 0
    ? ''
    : `Other sessions: ${others.map(one => `**${one.folder}** ${standingOf(one)}`).join(' · ')}. \`/docket\` in each shows its questions.`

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
- Say what you would pick, with recommend and because, whenever you have a lean. A user who sees your pick can safely leave a question alone.
- priority is how soon you want the answer. ifUnanswered is what you do meanwhile: assume (keep working, and go ahead on a guess if it goes unanswered), wait (keep working on other things, never guess this one), blocked (the work named in blocks has stopped).
- Put questions in one group only when they must be answered together. When you need several answers before you can start, queue them as a group even if the user is in the conversation with you: say in your reply what you need and why, and let the pane collect the answers.
- When you go ahead without an answer, call assume with what you went with. The user may still answer: reconcile your work with it then.
- When a question is settled in conversation, call resolve.
- To change a queued question's priority or what you do without an answer, call adjust.
- If the user defers a question, a note tells you: they will answer it later.
- Not every client shows the pane: one that only relays the conversation shows none of it. So when you queue questions, say so in your reply in a line or two, naming each id and what it is about. The user can then answer with /docket, or in chat.
- If the user answers a queued question in chat instead (naming its id, or plainly meaning it), act on the answer and call resolve with its id.
- If a note says the queue is switched off, ask in your reply instead until it is back on.
- An answer arrives as a message naming the question id. For one a subagent asked, pass it on, or restart that work if the agent has finished.`

/**
 * Whether a key of the `tiers` value is about the priority tiers: a tier's own
 * name, or the mark of which tier was highest when the person set them.
 */
const isTierKey = (key: string): boolean =>
  PRIORITIES.some(priority => priority === key) || key.startsWith('at:')

const slug = (title: string): string =>
  title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** The higher of two priorities. */
const higher = (a: Priority, b: Priority): Priority =>
  PRIORITIES.indexOf(a) <= PRIORITIES.indexOf(b) ? a : b

/** A word beside a question saying what state it is in, in its colour. */
type Mark = { text: string; color: Color }

/** The record with one more decision at its head. */
const noted = (list: readonly Past[], entry: Past): Past[] =>
  [entry, ...list.filter(one => one.id !== entry.id)].slice(0, HISTORY_CAP)

/** A setting's name inside a sentence: only its first letter is lowered. */
const inSentence = (name: string): string => name.charAt(0).toLowerCase() + name.slice(1)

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

/**
 * Where a question stands among those of its priority: one Claude will not
 * guess comes before one it may, since something is being held for it.
 */
const standing = (priority: Priority, isHeld: boolean): number =>
  PRIORITIES.indexOf(priority) * 2 + (isHeld ? 0 : 1)

/** Highest first, a question Claude will not guess ahead of its tier, then oldest first. */
const byPriority = (list: readonly Question[]): Question[] =>
  [...list].sort(
    (a, b) =>
      standing(a.priority, modeOf(a) === 'wait') - standing(b.priority, modeOf(b) === 'wait'),
  )

const count = (n: number, word: string): string =>
  `${n} ${word}${n === 1 ? '' : 's'}`

// ---------------------------------------------------------------------------
// What can be done to a question. The pane's buttons and the `/docket` text
// commands both call these, so an answer is the same answer whichever way it
// was given.
// ---------------------------------------------------------------------------

const without = <T,>(map: Record<string, T>, id: string): Record<string, T> =>
  Object.fromEntries(Object.entries(map).filter(([key]) => key !== id))

const withId = (ids: readonly string[], id: string): string[] =>
  ids.includes(id) ? [...ids] : [...ids, id]

/**
 * Where an action was taken. From a press the prompt is submitted at once.
 * From a slash command it cannot be: the engine refuses a submit while the
 * command's own turn is held, whether it is made in the command's hook or on
 * a timer that fires before that turn ends. So there the message is put in an
 * outbox, and sent once the turn is over.
 */
type Via = 'press' | 'command'

/** Undoes what a message did, when it could not be sent, and says why. */
const putBack = async (
  $: EngineInterface,
  parcel: Parcel,
  reason: string,
): Promise<void> => {
  const names = parcel.back.map(one => one.id).join(', ')

  if (parcel.back.length > 0) {
    await updateQuestions($,
      list => [
        ...list,
        ...parcel.back.filter(one => !list.some(other => other.id === one.id)),
      ])
    await update($, drafts, map => ({ ...map, ...parcel.kept }), {
      lasts: 'transcript',
    })
    await update(
      $,
      history,
      list => list.filter(one => !parcel.back.some(back => back.id === one.id)),
      { lasts: 'transcript' },
    )
    // Kept where it can be read: a toast is gone in seconds, and a question
    // that comes back with no reason looks like an answer that did nothing.
    await update($, lastFailure, () => `${names}: ${reason}`)
    $.ui.toast(`Answer to ${names} was not delivered (${reason}). Back in the queue.`)
  }

  const unmark = parcel.unmark

  if (unmark !== undefined) {
    await update($, discussing, ids => ids.filter(one => one !== unmark), {
      lasts: 'transcript',
    })
    $.ui.toast(`"Let's discuss" for ${unmark} was not delivered (${reason}).`)
  }
}

/**
 * Tells a person who is away that Claude has stopped. Only for what stops
 * Claude, only when they have been quiet, and at most once a minute: a
 * notification they did not need costs more than one they missed.
 *
 * It goes through Claude Code's own notifier, which decides for itself
 * whether the person is at the terminal and where a notification can go. No
 * such tool, or a refusal, does not stop the question being queued; what
 * became of the call is kept, and `/docket notify` shows it.
 */
const pushNotice = async ($: EngineInterface, message: string): Promise<string> => {
  let outcome: string

  try {
    const reply: unknown = await $.tool.call({
      tool: NOTIFIER,
      message: message.slice(0, 190),
      status: 'proactive',
    })
    outcome = `the notifier replied: ${oneLine(typeof reply === 'string' ? reply : JSON.stringify(reply) ?? 'nothing', 300)}`
  } catch (error) {
    outcome = `the call failed: ${oneLine(error instanceof Error ? error.message : String(error), 300)}`
  }

  await update($, lastNotice, () => outcome)

  return outcome
}

const notifyAway = async ($: EngineInterface, message: string): Promise<void> => {
  const now = await $.clock.now()

  if (
    (await read($, isOff)) ||
    (await read($, notifying)) === 'never' ||
    now - (await read($, lastActAt)) < QUIET_MS ||
    now - (await read($, lastNotifiedAt)) < NOTIFY_GAP_MS
  ) {
    return
  }

  await update($, lastNotifiedAt, () => now)
  // Called a moment later and not awaited: this runs inside Claude's own tool
  // call, which should not wait on another.
  $.clock.after(50, () => {
    void pushNotice($, message)
  })
}

// ---------------------------------------------------------------------------
// A point Claude keeps raising. An open point mentioned at the foot of reply
// after reply, never queued, is a question that scrolls past each time: the
// thing this mod is for. It shows as the same list item or question in three
// replies running.
// ---------------------------------------------------------------------------

/** How many replies running a line must appear in before Claude is told. */
const REPEATS = 3
/** At most this many lines are named in one note. */
const REPEATS_NAMED = 3

/**
 * The list items and questions of a reply, each as its words alone, so that
 * the same point reads the same however it was marked up.
 */
const pointsOf = (answer: string): string[] => {
  const points = answer
    .split(/\n/)
    .map(line => line.trim())
    .filter(line => /^([-*]|\d+\.)\s/.test(line) || line.endsWith('?'))
    .map(line =>
      line
        .replace(/^([-*]|\d+\.)\s+/, '')
        .replace(/[*_`]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase(),
    )
    // Short lines repeat by chance; a line naming a queued question is queued.
    .filter(line => line.length >= 25 && line.length <= 240 && !/\bq\d+\b/.test(line))

  return [...new Set(points)].slice(0, 80)
}

/** The engine's words for "not while this command's turn is held". */
const HELD = /command\.run hook|would wait on the turn/

/**
 * Submits one message. Only a refusal the engine states, or a send that
 * throws, undoes it: an answer with no `drop`, or no answer at all, is taken
 * as delivered, since putting back a question Claude has been answered on is
 * the worse mistake. Answers whether to try again later.
 */
const send = async ($: EngineInterface, parcel: Parcel): Promise<'sent' | 'held' | 'failed'> => {
  try {
    const sent = await $.prompt.submit({ text: parcel.text, wait: false })
    const drop = sent?.drop

    if (typeof drop === 'string') {
      await putBack($, parcel, drop)

      return 'failed'
    }

    await update($, lastFailure, () => '')

    return 'sent'
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)

    if (HELD.test(message)) {
      return 'held'
    }

    await putBack($, parcel, `the send failed: ${message.slice(0, 200)}`)

    return 'failed'
  }
}

/**
 * Sends what is in the outbox. It may be called at any time and more than
 * once: each call takes what is there, so nothing is sent twice. What the
 * engine still holds back goes in again for the next call.
 */
const flush = async ($: EngineInterface): Promise<void> => {
  let waiting: Parcel[] = []
  await update(
    $,
    outbox,
    list => {
      waiting = list

      return []
    },
    { lasts: 'transcript' },
  )

  for (const parcel of waiting) {
    if ((await send($, parcel)) === 'held') {
      await update($, outbox, list => [...list, parcel], { lasts: 'transcript' })
    }
  }
}

/** When to try the outbox after a command, in milliseconds: soon, then less soon. */
const RETRIES = [300, 1500, 5000, 15000]

/** Sends a message now, or from a command leaves it to go when the turn is over. */
const post = async (
  $: EngineInterface,
  parcel: Parcel,
  via: Via,
): Promise<void> => {
  if (via === 'press') {
    // Not awaited: while Claude is in a long tool call the send resolves
    // late, past a press's ten seconds.
    void send($, parcel)

    return
  }

  await update($, outbox, list => [...list, parcel], { lasts: 'transcript' })

  for (const ms of RETRIES) {
    $.clock.after(ms, () => {
      void flush($)
    })
  }
}

/** Takes a question off the pane, with everything kept about it. */
const removeQuestion = async ($: EngineInterface, id: string): Promise<void> => {
  await updateQuestions($, list => list.filter(one => one.id !== id))
  await update($, picked, map => without(map, id), { lasts: 'transcript' })
  await update($, seen, ids => ids.filter(one => one !== id), {
    lasts: 'transcript',
  })
  await update($, discussing, ids => ids.filter(one => one !== id), {
    lasts: 'transcript',
  })
  await update($, drafts, map => without(map, id), { lasts: 'transcript' })
  await update($, cursor, at => (at === id ? null : at))
}

const remember = async (
  $: EngineInterface,
  question: Question,
  kind: Past['kind'],
  outcome: string,
): Promise<void> => {
  const at = await $.clock.now()
  await update(
    $,
    history,
    list => noted(list, { id: question.id, text: question.text, kind, outcome, at }),
    { lasts: 'transcript' },
  )
}

/** One question's answer as Claude reads it, with what it needs to act on it. */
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

// The questions go first and the send follows: a card still standing reads as
// a press that did nothing. A send that fails or is dropped puts the questions
// back and says so. `wait: false`: the answer joins a running turn rather than
// waiting for the session to go idle.
const deliverAnswers = async (
  $: EngineInterface,
  answers: readonly { question: Question; reply: string }[],
  text: string,
  via: Via,
): Promise<void> => {
  const held = await read($, drafts)
  const kept = Object.fromEntries(
    answers.flatMap(({ question }) => {
      const draft = held[question.id]

      return draft === undefined ? [] : [[question.id, draft]]
    }),
  )

  for (const { question, reply } of answers) {
    await removeQuestion($, question.id)
    await remember($, question, 'answered', reply)
  }

  await post(
    $,
    { text, back: answers.map(({ question }) => question), kept },
    via,
  )
}

/**
 * Sends a group's held answers as one message: when every question in it has
 * one, or sooner when the person says to send what they have. Answers how many
 * it sent.
 */
const settleGroup = async (
  $: EngineInterface,
  title: string,
  isForced: boolean,
  via: Via,
): Promise<number> => {
  const latest = await read($, drafts)
  const members = (await readQuestions($)).filter(
    one => one.status === 'open' && one.group === title,
  )
  const answered = members.filter(one => latest[one.id] !== undefined)
  const rest = members.filter(one => latest[one.id] === undefined)

  if (answered.length === 0 || (!isForced && rest.length > 0)) {
    return 0
  }

  const answers = answered.map(question => ({
    question,
    reply: latest[question.id] ?? '',
  }))
  const more =
    rest.length === 0
      ? ''
      : ` Still unanswered in this group: ${rest.map(one => one.id).join(', ')}.`

  await deliverAnswers(
    $,
    answers,
    `Answers to the queued group "${title}": ${answers
      .map(({ question, reply }) => answerLine(question, reply))
      .join(' ')}${more}`,
    via,
  )

  return answers.length
}

/**
 * Answers a question. In a group the answer is held, and goes with the others:
 * `held` then says so, and `sent` how many went if this one completed it.
 */
const respondTo = async (
  $: EngineInterface,
  question: Question,
  answer: string,
  via: Via,
): Promise<{ isBlank: boolean; isHeld: boolean; sent: number }> => {
  const reply = answer.trim().slice(0, 4000)

  if (reply === '') {
    return { isBlank: true, isHeld: false, sent: 0 }
  }

  if (question.group !== undefined && question.status === 'open') {
    await update($, drafts, map => ({ ...map, [question.id]: reply }), {
      lasts: 'transcript',
    })
    await update($, expanded, id => (id === question.id ? null : id))
    const sent = await settleGroup($, question.group, false, via)

    return { isBlank: false, isHeld: sent === 0, sent }
  }

  await deliverAnswers(
    $,
    [{ question, reply }],
    `Answer to queued question ${answerLine(question, reply)}`,
    via,
  )

  return { isBlank: false, isHeld: false, sent: 1 }
}

/** Removes a question unanswered. The last unanswered one of a group completes it. */
const dismissQuestion = async (
  $: EngineInterface,
  question: Question,
  via: Via,
): Promise<void> => {
  await removeQuestion($, question.id)
  await remember($, question, 'dismissed', 'Dismissed')

  if (question.group !== undefined && question.status === 'open') {
    await settleGroup($, question.group, false, via)
  }
}

/**
 * Opens the question in chat instead of answering it. It stays queued, marked
 * as under discussion, until it is answered, dismissed, or Claude closes it
 * with `resolve`.
 */
const discussQuestion = async (
  $: EngineInterface,
  question: Question,
  via: Via,
): Promise<void> => {
  const options =
    question.options.length > 0
      ? ` The options you offered: ${question.options.join('; ')}.`
      : ''
  const moved =
    question.status === 'assumed'
      ? ` You had gone ahead assuming: "${question.assumption}".`
      : ''
  // Marked first and sent unawaited, as an answer is: see `deliverAnswers`.
  await update($, discussing, ids => withId(ids, question.id), {
    lasts: 'transcript',
  })
  await update($, seen, ids => withId(ids, question.id), { lasts: 'transcript' })
  await post(
    $,
    {
      text: `Let's discuss queued question ${question.id} ("${question.text}") before I answer it.${options}${moved} Lay out the trade-offs and your recommendation here in chat. The question stays in the queue: once we settle it in conversation, call resolve with its id.`,
      back: [],
      kept: {},
      unmark: question.id,
    },
    via,
  )
}

/**
 * Sets a question aside, or brings it back. Set aside it leaves the list and
 * the counts, and Claude is told not to expect the answer soon.
 */
const deferQuestion = async (
  $: EngineInterface,
  question: Question,
  isDeferred: boolean,
): Promise<void> => {
  await updateQuestions($,
    list =>
      list.map(one => (one.id === question.id ? { ...one, isDeferred } : one)))
  await update($, expanded, id => (id === question.id ? null : id))
  await update($, cursor, at => (at === question.id ? null : at))
  await update($, seen, ids => withId(ids, question.id), { lasts: 'transcript' })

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

/**
 * The waiting questions in the order they are dealt with: what blocks work,
 * then by priority, a group taking the priority of its highest question. Within
 * a priority, what Claude will not guess comes first, and then the order they
 * were asked in.
 */
const inQueueOrder = (all: readonly Question[]): Question[] => {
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
  const rank = (question: Question): number =>
    (isPinned(question) ? 0 : PRIORITIES.length * 2) +
    standing(priorityOf(question), isHeld(question))

  return [...waiting].sort((a, b) => rank(a) - rank(b))
}

// ---------------------------------------------------------------------------
// `/docket` as text. A client that only relays the conversation, as the
// desktop app does when it is attached to a session running in a terminal,
// draws none of a mod's interface: no pane, no row above the prompt. What a
// slash command answers does reach it, so everything the pane does for a
// question can be done by typing.
// ---------------------------------------------------------------------------

const HELP = [
  '**CC-Docket commands**',
  '- `/docket list`: every question waiting, in order',
  '- `/docket next`: show the next question in full',
  '- `/docket show q3`: show that one',
  '- `/docket answer 2`: answer the question on show with its option 2 (`1,3` for several)',
  '- `/docket answer use Postgres`: answer it in your own words',
  '- `/docket answer q3 2`: answer a particular question',
  '- `/docket defer`, `/docket dismiss`, `/docket discuss`: for the question on show, or name one (`/docket defer q3`)',
  '- `/docket back q3`: bring a deferred question back',
  '- `/docket send Data layer`: send a group\'s answers so far',
  '- `/docket on`, `/docket off`: switch the queue',
  '- `/docket dialog quiet`, `always`, `never`: when Claude\'s blocking dialog is queued instead of shown',
  '- `/docket notify blocked`, `never`: whether a question that stops Claude sends a notification',
  '- `/docket share counts`, `text`: whether your other sessions see only how many questions wait here, or the first one too',
  '- `/docket notify test`: send one in 20 seconds; `/docket notify` then says what became of it',
  '- `/docket pane`: open the pane where the session runs',
  '- `/docket version`: the version this session has loaded',
  '',
  `CC-Docket ${VERSION}`,
].join('\n')

/**
 * What this session is running. A session keeps the code it loaded until it
 * is reloaded, so this can be older than what is installed.
 */
const VERSION_TEXT = `**CC-Docket ${VERSION}** is what this session has loaded. If a newer one is installed, \`/reload-plugins\` loads it here.`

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
    `- **${question.id}** · ${stateOf(question)}${question.group === undefined ? '' : ` · group "${question.group}"`}${held[question.id] === undefined ? '' : ' · answered, held'} · ${question.text}`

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
): string => {
  const waiting = inQueueOrder(all)
  const place = waiting.findIndex(one => one.id === question.id)
  const facts = [
    stateOf(question),
    question.status === 'open' &&
      question.blocks !== undefined &&
      `holds up: ${question.blocks}`,
    question.group !== undefined && `group "${question.group}"`,
    question.agentId !== undefined && `asked by ${askerOf(question)}`,
    question.askedAt !== undefined &&
      (ago(now - question.askedAt) === 'now' ? 'just now' : `${ago(now - question.askedAt)} ago`),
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
  question: Question,
  typed: string,
): { reply: string } | { problem: string } => {
  const words = typed.trim()

  if (words === '') {
    return { problem: 'Say what the answer is: `/docket answer 2` or `/docket answer <your words>`.' }
  }

  if (question.options.length === 0 || !/^\d+([\s,]+\d+)*$/.test(words)) {
    return { reply: words }
  }

  const numbers = [...new Set(words.split(/[\s,]+/).map(Number))]
  const beyond = numbers.filter(n => n < 1 || n > question.options.length)

  if (beyond.length > 0) {
    return {
      problem: `${question.id} has options 1 to ${question.options.length}; ${beyond.join(', ')} is not one of them.`,
    }
  }

  if (numbers.length > 1 && !question.isMulti) {
    return { problem: `${question.id} takes one option. Pick one, or answer in your own words.` }
  }

  return {
    reply: numbers
      .sort((a, b) => a - b)
      .map(n => question.options[n - 1] ?? '')
      .join('; '),
  }
}

/** Runs one `/docket` command given as words, and answers with text. */
const runText = async ($: EngineInterface, args: string): Promise<string> => {
  const words = args.trim().split(/\s+/).filter(Boolean)
  const verb = (words[0] ?? '').toLowerCase()
  const all = await readQuestions($)
  const held = await read($, drafts)
  const now = await $.clock.now()
  const find = (id: string) =>
    all.find(one => one.id.toLowerCase() === id.toLowerCase())
  const isId = (word: string | undefined): word is string =>
    word !== undefined && /^q\d+$/i.test(word)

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

    return `${said}\n\nNext:\n\n${questionText(next, left, await read($, drafts), now)}`
  }

  // The question a command is about: the one named, else the one on show,
  // else the next in the queue.
  const target = async (
    named: string | undefined,
  ): Promise<Question | string> => {
    if (isId(named)) {
      return find(named) ?? `No question has the id "${named}". \`/docket list\` shows them.`
    }

    const shown = await read($, cursor)
    const onShow = shown === null ? undefined : find(shown)

    return (
      onShow ??
      inQueueOrder(all)[0] ??
      'Nothing is waiting. `/docket list` shows what there is.'
    )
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

    return questionText(next, all, held, now)
  }

  if (verb === 'show' || verb === 's' || isId(words[0])) {
    const named = isId(words[0]) ? words[0] : words[1]
    const question = await target(named)

    if (typeof question === 'string') {
      return question
    }

    await update($, cursor, () => question.id)
    await update($, seen, ids => withId(ids, question.id), { lasts: 'transcript' })

    return questionText(question, all, held, now)
  }

  if (verb === 'answer' || verb === 'a') {
    const named = isId(words[1]) ? words[1] : undefined
    const question = await target(named)

    if (typeof question === 'string') {
      return question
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

    const done = await respondTo($, question, read1.reply, 'command')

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

  if (verb === 'defer' || verb === 'dismiss' || verb === 'discuss' || verb === 'back') {
    const question = await target(words[1])

    if (typeof question === 'string') {
      return question
    }

    if (verb === 'discuss') {
      await discussQuestion($, question, 'command')

      return `Asked Claude to talk **${question.id}** through here. It stays in the queue.`
    }

    if (verb === 'dismiss') {
      await dismissQuestion($, question, 'command')

      return andNext(`Dismissed **${question.id}**.`)
    }

    if (question.status !== 'open') {
      return `**${question.id}** is one Claude moved on from. Answer it or dismiss it.`
    }

    if (verb === 'back') {
      await deferQuestion($, question, false)

      return `**${question.id}** is back in the queue.`
    }

    await deferQuestion($, question, true)

    return andNext(`Deferred **${question.id}**. \`/docket back ${question.id}\` brings it back.`)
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

    return sent === 0
      ? `Nothing in "${group}" has an answer yet.`
      : andNext(`Sent the group "${group}" to Claude: ${count(sent, 'answer')}.`)
  }

  return `\`/docket ${verb}\` is not a command.\n\n${HELP}`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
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
    void $.ui.open({ id: PANE, title: TITLE })
    // The pane shows how long ago each thing was asked or decided, and nothing
    // else redraws it as time passes: once a minute, this does.
    $.clock.every(60000, () => {
      void update($, tick, n => n + 1)
      // The same minute renews this session's entry and reads the others'.
      void publish($).then(() => survey($))
    })
    void publish($).then(() => survey($))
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
    // The queue is kept with the conversation, so a resume brings back
    // questions whose subagent did not come back with it. Each is left for
    // Claude to settle, as one a finished agent leaves is.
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

  on('command.run', { command: 'docket' }, async ($, e) => {
    const word = e.args.trim().toLowerCase()
    const typedAt = await $.clock.now()
    await update($, lastActAt, () => typedAt)

    const [verb = '', value = ''] = word.split(/\s+/)

    if (verb === 'share') {
      const shared = SHARINGS.find(one => one === value)

      if (shared === undefined) {
        return {
          text: `Other sessions are told: **${inSentence(SHARING_NAME[await read($, sharing)])}**. Change it with \`/docket share counts\` or \`/docket share text\`.`,
        }
      }

      await update($, sharing, () => shared, { lasts: 'transcript' })
      void publish($)

      return { text: `Other sessions are now told: **${inSentence(SHARING_NAME[shared])}**. ${SHARING_HELP[shared]}` }
    }

    if (verb === 'notify') {
      const wanted =
        value === 'blocked' || value === 'blockers' || value === 'on'
          ? 'blockers'
          : value === 'never' || value === 'off'
            ? 'never'
            : undefined

      if (value === 'test') {
        // Claude Code withholds a notification from someone at the terminal, so
        // the test leaves time to look away.
        $.clock.after(TEST_DELAY_MS, () => {
          void pushNotice($, 'CC-Docket test: this is what a question that stops Claude looks like.')
        })

        return {
          text: `A test notification goes out in ${TEST_DELAY_MS / 1000} seconds. Claude Code holds one back while you are at this terminal, so switch to another window or lock your phone now. Afterwards \`/docket notify\` says what became of it.`,
        }
      }

      if (wanted === undefined) {
        const last = await read($, lastNotice)

        return {
          text: `Notifications: **${inSentence(NOTIFYING_NAME[await read($, notifying)])}**. Change it with \`/docket notify blocked\` or \`/docket notify never\`; try one with \`/docket notify test\`.${last === '' ? '' : ` Last time, ${last}.`}`,
        }
      }

      await update($, notifying, () => wanted, { lasts: 'transcript' })

      return { text: `Notifications: **${inSentence(NOTIFYING_NAME[wanted])}**. ${NOTIFYING_HELP[wanted]}` }
    }

    if (verb === 'dialog') {
      const wanted = CATCHINGS.find(one => one === value)

      if (wanted === undefined) {
        return {
          text: `Claude's blocking dialog is caught: **${inSentence(CATCHING_NAME[await read($, catching)])}**. Change it with \`/docket dialog quiet\`, \`always\` or \`never\`.`,
        }
      }

      await update($, catching, () => wanted, { lasts: 'transcript' })

      return { text: `Claude's blocking dialog is now caught: **${inSentence(CATCHING_NAME[wanted])}**. ${CATCHING_HELP[wanted]}` }
    }

    if (word === 'off' || word === 'on') {
      await setOff($, word === 'off')

      return {
        text:
          word === 'off'
            ? 'CC-Docket switched off: Claude will ask in chat. `/docket on` switches it back.'
            : 'CC-Docket switched on.',
      }
    }

    if (word === 'pane') {
      const opened = await $.ui.open({ id: PANE, title: TITLE })

      return {
        text: opened.isPlaced
          ? 'CC-Docket pane opened where the session runs. A client that only relays the conversation does not show it: `/docket list` works there.'
          : 'No surface is drawing the CC-Docket pane. `/docket list` shows the questions as text.',
      }
    }

    // Bare, it opens the pane where one can be drawn and lists the questions
    // as text besides, since whoever typed it may be somewhere a pane is not.
    if (word === '') {
      void $.ui.open({ id: PANE, title: TITLE })
    }

    const text = await runText($, e.args)

    if (word !== '' && word !== 'list') {
      return { text }
    }

    // Whoever asks what is waiting is told of the other sessions too.
    const others = elsewhereText(await survey($))

    return { text: others === '' ? text : `${text}\n\n${others}` }
  })

  // The session is going: its entry goes with it, so nobody waits on it.
  on('session.end', async ($, e, next) => {
    await $.store.delete(`${ENTRY}${e.sessionId}`).catch(() => undefined)

    return next(e)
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
    const priority = asPriority(e.priority)
    const mode = asMode(e.ifUnanswered)
    const blocks = oneLine(e.blocks, 120)
    const agentId = e.agentId
    const before = await readQuestions($)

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
    const pick = oneLine(e.recommend, 80)
    const because = oneLine(e.because, 200)
    const askedAt = await $.clock.now()
    let id = ''
    await update($, counter, n => {
      id = `q${n + 1}`

      return n + 1
    }, { lasts: 'transcript' })
    await updateQuestions($, list => [
      ...list,
      {
        id,
        text,
        context: [prose(e.context, 1500), why === '' ? '' : `Why it needs you: ${why}`]
          .filter(Boolean)
          .join('\n'),
        options,
        isMulti: e.multiSelect === true && options.length > 1,
        priority,
        status: 'open' as const,
        assumption: '',
        mode,
        ...(mode === 'assume' ? {} : { blocks: blocks === '' ? 'everything' : blocks }),
        ...(agentId === undefined ? {} : { agentId }),
        ...(group === '' ? {} : { group }),
        askedAt,
        ...(pick === '' ? {} : { pick }),
        ...(pick === '' || because === '' ? {} : { why: because }),
      },
    ])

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
    $.ui.toast(`Question queued: ${text.slice(0, 80)}`)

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
      ],
    }
  })

  on('tool.run', { tool: ASSUME }, async ($, e) => {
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

      return {
        result: made,
        content: [{ type: 'text', text: `Recorded as ${made}.` }],
      }
    }

    const id = asText(e.id)
    const found = (await readQuestions($)).find(one => one.id === id)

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

    await updateQuestions($, list =>
      list.map(one =>
        one.id === id
          ? { ...one, status: 'assumed' as const, assumption, orphan: undefined }
          : one,
      ))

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
    const found = (await readQuestions($)).find(one => one.id === id)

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
    await updateQuestions($, list => list.filter(one => one.id !== id))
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
    const found = (await readQuestions($)).find(one => one.id === id)

    if (found === undefined || found.status !== 'open') {
      return { deny: `No question waiting on the user has the id "${id}".` }
    }

    // Ranking one question against the rest is for whoever sees them all.
    if (e.agentId !== undefined) {
      return { deny: 'Only the main conversation re-ranks queued questions.' }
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
  })

  on('tool.run', { tool: HOLD }, async ($, e) => {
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
  })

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
    const at = await $.clock.now()
    const kind = e.origin?.kind

    // Typed by the person, here or from a client attached to the session.
    if (kind === undefined || kind === 'composer' || kind === 'bridge') {
      await update($, lastActAt, () => at)
    }

    await update($, turnBeganAt, () => at)
    await update($, hasAskedThisTurn, () => false)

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
    const notes = [
      unsettled.length > 0 &&
        `[cc-docket] Still to settle with resolve, assume or hold: ${unsettled.map(one => `${one.id} ("${one.text}")`).join(', ')}. Each was queued by a subagent that has since finished.`,
      isLevelNews && levelNote(now, off),
      ...unsent.map(parcel => `[cc-docket] ${parcel.text}`),
    ].filter((note): note is string => typeof note === 'string')

    if (notes.length === 0) {
      return next(e)
    }

    if (isLevelNews) {
      await update($, announced, () => stamp(now, off))
    }

    return next({ ...e, context: [...(e.context ?? []), ...notes] })
  })

  // Claude's own question dialog stops the session until it is answered. When
  // the person is not there to answer, its questions are queued here instead
  // and Claude is told to carry on. Whether they are there is a guess, made
  // from how long ago they last did anything: see QUIET_MS.
  on('tool.call', { tool: DIALOG }, async ($, e, next) => {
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

    if (made.length === 0) {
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
      `${count(made.length, 'question')} from Claude's dialog queued: ${made[0]?.text.slice(0, 60) ?? ''}`,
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

  // A long turn that ends on a question in Claude's reply, with nothing
  // queued, is the stall this mod exists to prevent. Claude is told so, once.
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    // The turn a command held is over: what it left in the outbox can go.
    void flush($)
    const last = e.answer.trim().split(/\n/).pop()?.trim() ?? ''

    if (
      e.agentId === undefined &&
      !e.isAborted &&
      last.endsWith('?') &&
      !(await read($, hasAskedThisTurn)) &&
      !(await read($, hasBeenReminded)) &&
      !(await read($, isOff)) &&
      (await read($, level)) !== 'sparingly' &&
      (await $.clock.now()) - (await read($, turnBeganAt)) > QUIET_MS
    ) {
      await update($, hasBeenReminded, () => true)
      await $.session
        .append({
          message: {
            type: 'user',
            content: [
              {
                type: 'text',
                text: '[cc-docket] That turn ran for some minutes and ended on a question in your reply. A user who had stepped away would come back to a session that had been waiting. Next time, queue what you can work past with ask and keep going, and end on a question only for what truly stops everything. This is said once.',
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

    if (e.agentId !== undefined || open.length === 0) {
      return next(e)
    }

    const lines = open.map(
      one =>
        `${one.id} ("${one.text}"): ${modeOf(one) === 'assume' ? 'you may go ahead on a guess, and record it with assume' : 'do not guess this one'}${one.blocks === undefined ? '' : `; it holds up ${one.blocks}`}`,
    )
    const done = await next({
      ...e,
      instructions: [
        e.instructions ?? '',
        `Keep the ids of the questions queued for the user in CC-Docket and still unanswered: ${open.map(one => one.id).join(', ')}.`,
      ]
        .filter(Boolean)
        .join('\n'),
    })

    if (done.skip !== undefined) {
      return done
    }

    await $.session
      .append({
        message: {
          type: 'user',
          content: [
            {
              type: 'text',
              text: `[cc-docket] The conversation was compacted. These questions are still queued for the user and unanswered:\n${lines.join('\n')}\nAn answer will arrive as a message naming the id.`,
            },
          ],
        },
      })
      .catch(() => undefined)

    return done
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Input, Text } = $.ui.resolve(e)
    const all = await readQuestions($)
    const open = await read($, expanded)
    const ticks = await read($, picked)
    const looked = await read($, seen)
    const byHand = await read($, tiers)
    const talking = await read($, discussing)
    const held = await read($, drafts)
    const past = await read($, history)
    const now = await read($, level)
    const isOpenSettings = await read($, isSettingsOpen)
    const caught = await read($, catching)
    const alerting = await read($, notifying)
    const told = await read($, sharing)
    const failure = await read($, lastFailure)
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
    const pinned = inOrder(unanswered.filter(isPinned))
    const queued = inOrder(unanswered.filter(one => !isPinned(one)))
    // The one question drawn large and already open: the first blocker, or
    // with none the highest waiting. A group is never the hero; it leads its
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
    // Only the highest tier with questions in its list is open. What the
    // person opens or closes by hand holds while that tier stays the highest,
    // and until a new question arrives: after either, the default again.
    const lead = waiting[0]
    const highest = lead === undefined ? undefined : priorityOf(lead)
    const isByHand = byHand[`at:${highest}`] === true
    const isTierOpen = (priority: Priority): boolean =>
      (isByHand ? byHand[priority] : undefined) ?? priority === highest

    const remove = (id: string) => removeQuestion($, id)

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
      await updateQuestions($,
        list => list.filter(one => !gone.has(one.id)))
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

    const settle = (title: string, isForced: boolean) =>
      settleGroup($, title, isForced, 'press')
    const respond = (question: Question, answer: string) =>
      respondTo($, question, answer, 'press')
    const dismiss = (question: Question) => dismissQuestion($, question, 'press')
    const discuss = (question: Question) => discussQuestion($, question, 'press')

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

    const defer = (question: Question, isDeferred: boolean) =>
      deferQuestion($, question, isDeferred)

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
          : PRIORITY_COLOR[priorityOf(question)]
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
          {!isAssumed && question.pick !== undefined && (
            <Text>
              <Text weight="semibold">Claude would pick:</Text> {question.pick}
              {question.why !== undefined && (
                <Text dimColor> · {question.why}</Text>
              )}
            </Text>
          )}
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
                    label={option === question.pick ? `${option} · Claude's pick` : option}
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

    const section = (priority: Priority) => {
      const inTier = waiting.filter(one => priorityOf(one) === priority)

      if (inTier.length === 0) {
        return null
      }

      const isShown = isTierOpen(priority)
      const fresh = inTier.filter(one => !looked.includes(one.id)).length

      return (
        <Box key={`tier-${priority}`} flexDirection="column">
          <Button
            key={`tier-toggle-${priority}`}
            plain
            label={`${isShown ? 'Collapse' : 'Expand'} ${PRIORITY_NAME[priority]} tier`}
            onPress={() =>
              update(
                $,
                tiers,
                map => ({
                  // What was set under another highest tier is dropped here.
                  ...Object.fromEntries(
                    Object.entries(map).filter(
                      ([key]) => !isTierKey(key) || isByHand,
                    ),
                  ),
                  [priority]: !isShown,
                  [`at:${highest}`]: true,
                }),
                { lasts: 'transcript' },
              )
            }
          >
            <Text dimColor>{isShown ? '▾' : '▸'}</Text>{' '}
            <Text color={PRIORITY_COLOR[priority]} weight="semibold">
              {PRIORITY_NAME[priority]}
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
          {others.length > 0 && (
            <Text
              key="elsewhere"
              size="footnote"
              color={others.some(one => one.blocking > 0) ? 'error' : 'inactive'}
            >
              Other sessions:{' '}
              {others.map(one => `${one.folder} ${standingOf(one)}`).join(' · ')}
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
        <Text weight="semibold">Notify me</Text>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {NOTIFYINGS.map(one => (
            <Button
              key={`notifying-${one}`}
              label={NOTIFYING_NAME[one]}
              variant={one === alerting ? 'primary' : 'secondary'}
              onPress={() =>
                update($, notifying, () => one, { lasts: 'transcript' })
              }
            />
          ))}
        </Box>
        <Text dimColor size="footnote">
          {NOTIFYING_HELP[alerting]}
        </Text>
        <Text weight="semibold">Tell my other sessions</Text>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {SHARINGS.map(one => (
            <Button
              key={`sharing-${one}`}
              label={SHARING_NAME[one]}
              variant={one === told ? 'primary' : 'secondary'}
              onPress={async () => {
                await update($, sharing, () => one, { lasts: 'transcript' })
                void publish($)
              }}
            />
          ))}
        </Box>
        <Text dimColor size="footnote">
          {SHARING_HELP[told]}
        </Text>
        <Text weight="semibold">Catch Claude's blocking dialog</Text>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {CATCHINGS.map(one => (
            <Button
              key={`catching-${one}`}
              label={CATCHING_NAME[one]}
              variant={one === caught ? 'primary' : 'secondary'}
              onPress={() =>
                update($, catching, () => one, { lasts: 'transcript' })
              }
            />
          ))}
        </Box>
        <Text dimColor size="footnote">
          {CATCHING_HELP[caught]}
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
          CC-Docket {VERSION} · Pane width: {columns} columns ({width} layout)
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
            {PRIORITIES.map(section)}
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
        {failure !== '' && (
          <Text color="error" size="footnote">
            Not delivered, and put back: {failure}
          </Text>
        )}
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
    const waiting = byPriority((await readQuestions($)).filter(isWaiting))
    const blockers = waiting.filter(isBlocker)
    // A blocker leads the row whatever its priority.
    const highest = blockers[0] ?? waiting[0]

    const stopped = (await read($, elsewhere)).filter(one => one.blocking > 0)

    if (e.props.hasSurvey || (highest === undefined && stopped.length === 0)) {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)
    const elsewhereNote =
      stopped.length > 0 &&
      `Blocked in ${stopped.length === 1 ? 'another session' : `${stopped.length} other sessions`}: ${stopped.map(one => one.folder).join(', ').slice(0, 50)}`

    // Nothing waits here, but Claude has stopped on a question somewhere else.
    if (highest === undefined) {
      return (
        <Box flexDirection="row" gap={1} alignItems="center">
          <Text color="error">●</Text>
          <Text key="elsewhere-row" color="error" weight="semibold">
            {elsewhereNote}
          </Text>
        </Box>
      )
    }

    const looked = await read($, seen)
    const fresh = waiting.filter(one => !looked.includes(one.id)).length
    const tint: Color = blockers.length > 0 ? 'error' : PRIORITY_COLOR[highest.priority]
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
        <Text dimColor>{highest.text.slice(0, 60)}</Text>
        {elsewhereNote !== false && (
          <Text key="elsewhere-row" color="error">
            {elsewhereNote}
          </Text>
        )}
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
