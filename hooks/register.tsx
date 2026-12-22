import { atom, read, update } from 'claude-code'
import type { Color, EngineInterface, Register } from 'claude-code'
import { VERSION } from './version'
import { sha256, verifyP256 } from './vendor/p256'
// The server's messages, generated from its own models: what is built for
// the server is checked against them, so the two can't drift apart unseen.
import type {
  ConnectIn,
  DeviceStartIn,
  DeviceTokenIn,
  FORMATS,
  ItemIn,
  OutcomeIn,
  Response as ServerMessage,
} from '../types/docket-server'

import type {
  Catching,
  PendingDevice,
  Elsewhere,
  Sharing,
  PaneWidth,
  TextSize,
  Walking,
  Priority,
  Level,
  Mode,
  Notifying,
  Parcel,
  Past,
  Question,
  Docket,
  DocketItem,
  DocketQueue,
  DocketResult,
  DocketSession,
  ServerStatus,
  SignIn,
} from '../types'

// A queue of the questions Claude has for the person: tools Claude calls that
// do not pause the session, a pane that lists what they queued, and answers
// that reach Claude as messages. The queue is kept with the conversation.


const PANE = 'cc-docket'
const TITLE = 'CC-Docket'
/** What the pane is, said at its top in the largest text it has. */
const HEADING = 'CC-Docket'
const ASK = 'mcp__cc-docket__ask'
const ASSUME = 'mcp__cc-docket__assume'
const RESOLVE = 'mcp__cc-docket__resolve'
const HOLD = 'mcp__cc-docket__hold'
const ADJUST = 'mcp__cc-docket__adjust'
const TASK = 'mcp__cc-docket__task'
/** How long a step may be: room for a command to paste. */
const STEP_LENGTH = 500
/** How many steps a task may list. */
const STEP_CAP = 12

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
const WALKINGS: readonly Walking[] = ['all', 'steps', 'summary']
const WALKING_NAME: Record<Walking, string> = {
  all: 'All at once',
  steps: 'Step by step',
  summary: 'Summary',
}
const WALKING_HELP: Record<Walking, string> = {
  all: 'A task shows all its steps as a list you can tick, with one Done button.',
  steps: 'A task shows one step at a time. "Done, next step" moves on, and "I\'m stuck on this step" asks Claude about that one.',
  summary: 'A task shows what is needed and why. Its steps stay folded away until you ask for them.',
}
const TEXT_SIZES: readonly TextSize[] = ['normal', 'large', 'largest']
const TEXT_SIZE_NAME: Record<TextSize, string> = {
  normal: 'Normal',
  large: 'Large',
  largest: 'Largest',
}
const TEXT_SIZE_HELP =
  'For every session on this computer. Buttons and the box you type in keep the size the app gives them, and a terminal has one size of its own.'
const TEXT_SIZE_KEY = 'setting:textSize'
const KEYS_KEY = 'setting:keys'
const MODS_KEY = 'setting:mods'
const SERVER_KEY = 'setting:server'
const PANE_WIDTH_KEY = 'setting:paneWidth'
const SHRINKS_KEY = 'setting:shrinksIdle'
const PANE_WIDTHS: readonly PaneWidth[] = ['auto', 'min', 'narrow', 'medium', 'wide']
const PANE_WIDTH_NAME: Record<PaneWidth, string> = {
  auto: 'Automatic',
  min: 'Minimum',
  narrow: 'Narrow',
  medium: 'Medium',
  wide: 'Wide',
}
// Columns of text asked of the terminal. It gives a pane at least 24 and at
// most 45% of the window, whatever is asked.
const PANE_COLUMNS: Record<Exclude<PaneWidth, 'auto'>, number> = {
  min: 24,
  narrow: 36,
  medium: 48,
  wide: 64,
}
const PANE_WIDTH_HELP =
  'How wide the pane is beside the chat in a terminal, for every session on this computer. The terminal gives it at least 24 columns and at most 45% of the window, and a width you set by dragging wins. The desktop app is not affected: size the pane there as you do any other.'
const SHRINKS_HELP_ON =
  'Shrinks to the minimum while nothing is waiting, and returns to its width when something is.'
const SHRINKS_HELP_OFF = 'Keeps its width whether or not anything is waiting.'
const KEYS_HELP_ON =
  'On: while the pane has the keyboard, 1 to 6 press the options of the question at the top. The pane has the keyboard after you click in it, or after /docket pane, until you click back in the prompt or press Esc. A number typed then answers the question, so look where you are typing.'
const KEYS_HELP_OFF =
  'Off: no key answers a question. Turn it on to press the options of the question at the top with 1 to 6 while the pane has the keyboard.'
const MODS_HELP_ON =
  'On: other mods you have installed, such as a bridge to another app, can read every question and task here, in full, and answer them. Each answer says where it was given. Nothing else changes, and CC-Docket itself still sends nothing anywhere.'
const MODS_HELP_OFF =
  'Off: CC-Docket offers the queue to no other mod, and none can answer it. A mod you install can still read what CC-Docket keeps while it runs, as mods can read each other\'s, so install only mods you trust. Turn this on only for a mod you trust with your questions, such as a bridge to another app you use.'
const SCALE = ['caption', 'footnote', 'body', 'heading', 'title'] as const
type Step = (typeof SCALE)[number]

/** A step on the text scale, moved up for a larger setting and held at the top. */
export const enlarged = (step: Step, by: TextSize): Step =>
  SCALE[Math.min(SCALE.indexOf(step) + TEXT_SIZES.indexOf(by), SCALE.length - 1)] ?? step

/**
 * Text cut into words and web addresses, so that the addresses can be drawn as
 * links. An address is always shown as it is: words Claude wrote can't hide
 * where a link goes. Not made a link: one that carries a name before an `@`,
 * which can pass for another site, and one that was cut short.
 */
export const partsOf = (text: string): (string | { href: string })[] => {
  const parts: (string | { href: string })[] = []
  let from = 0

  for (const found of text.matchAll(/https?:\/\/[\x21-\x7e]+/gi)) {
    // What closes the sentence around an address isn't part of it, nor is a
    // bracket that was opened before it.
    let href = found[0].replace(/["'<>`\\^{|}].*$/, '')

    for (;;) {
      const end = href.at(-1) ?? ''
      const isOpenedInside = end === ')' && href.split('(').length >= href.split(')').length

      if (!/[.,;:!?*_)\]]/.test(end) || isOpenedInside) {
        break
      }

      href = href.slice(0, -1)
    }

    const host = /^https?:\/\/([^/?#]+)/i.exec(href)?.[1] ?? ''
    const end = found.index + href.length

    if (host === '' || host.includes('@') || text[end] === '…' || href.length > 2048) {
      continue
    }

    if (found.index > from) {
      parts.push(text.slice(from, found.index))
    }

    parts.push({ href })
    from = end
  }

  if (from < text.length) {
    parts.push(text.slice(from))
  }

  return parts
}

/** The addresses in some texts, each once. */
const linksIn = (texts: readonly string[]): string[] => [
  ...new Set(texts.flatMap(text => partsOf(text).flatMap(part => (typeof part === 'string' ? [] : [part.href])))),
]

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
const QUESTIONS_SHAPE = 'questions-2'
const questions = atom({ plugin: 'cc-docket', key: 'questions' } as const, [], {
  shape: QUESTIONS_SHAPE,
})
const expanded = atom({ plugin: 'cc-docket', key: 'expanded' } as const, null)
const cursor = atom({ plugin: 'cc-docket', key: 'cursor' } as const, null)
const outbox = atom({ plugin: 'cc-docket', key: 'outbox' } as const, [])
// Handed to the engine, and not yet known to have reached Claude.
const onItsWay = atom({ plugin: 'cc-docket', key: 'onItsWay' } as const, [])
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
const walking = atom({ plugin: 'cc-docket', key: 'walking' } as const, 'all')
const textSize = atom({ plugin: 'cc-docket', key: 'textSize' } as const, 'normal')
const hidesOthers = atom({ plugin: 'cc-docket', key: 'hidesOthers' } as const, false)
const paneWidth = atom({ plugin: 'cc-docket', key: 'paneWidth' } as const, 'auto')
const shrinksIdle = atom({ plugin: 'cc-docket', key: 'shrinksIdle' } as const, false)
const hasKeys = atom({ plugin: 'cc-docket', key: 'hasKeys' } as const, false)
const opensToMods = atom({ plugin: 'cc-docket', key: 'opensToMods' } as const, false)
const usesServer = atom({ plugin: 'cc-docket', key: 'usesServer' } as const, false)
const serverStatus = atom({ plugin: 'cc-docket', key: 'serverStatus' } as const, { state: 'off', detail: '' })
const serverSeen = atom({ plugin: 'cc-docket', key: 'serverSeen' } as const, [])
const serverOutcomes = atom({ plugin: 'cc-docket', key: 'serverOutcomes' } as const, [])
const serverNonces = atom({ plugin: 'cc-docket', key: 'serverNonces' } as const, [])
const pendingDevices = atom({ plugin: 'cc-docket', key: 'pendingDevices' } as const, [])
const unlistedDevices = atom({ plugin: 'cc-docket', key: 'unlistedDevices' } as const, [])
// Signing this machine in to a server by device code. Neither is kept with the
// conversation: a code is good for ten minutes, and a key shown for pasting
// must never reach the transcript.
const signIn = atom({ plugin: 'cc-docket', key: 'signIn' } as const, {
  state: 'idle',
  userCode: '',
  verificationUri: '',
  url: '',
  detail: '',
})
const taskCounter = atom({ plugin: 'cc-docket', key: 'taskCounter' } as const, 0)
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
const notes = atom({ plugin: 'cc-docket', key: 'notes' } as const, {})
const confirming = atom({ plugin: 'cc-docket', key: 'confirming' } as const, {})
const openStep = atom({ plugin: 'cc-docket', key: 'openStep' } as const, '')
const isSettingsOpen = atom(
  { plugin: 'cc-docket', key: 'isSettingsOpen' } as const,
  false,
)
const announced = atom({ plugin: 'cc-docket', key: 'announced' } as const, '')
const instructed = atom({ plugin: 'cc-docket', key: 'instructed' } as const, '')
const footNotedAt = atom({ plugin: 'cc-docket', key: 'footNotedAt' } as const, 0)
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
 * The most the stored queue may come to, in characters. The engine refuses a
 * value over 100,000, and with it every later write. What waits on the person
 * is held to less when more is queued, so that a whole group whose send fails
 * can still be put back.
 */
const QUEUE_LIMIT = 95000
const OPEN_LIMIT = 75000

const sizeOf = (list: readonly Question[]): number => JSON.stringify(list).length

/**
 * The queue cut to what can be stored. Only what Claude moved on from gives
 * way, oldest first: its context, then the question itself. What waits on the
 * person is never dropped: `ask` and `task` refuse before it comes to that.
 */
const fitted = (list: Question[]): Question[] => {
  const moved = list.filter(one => one.status === 'assumed').sort((a, b) => (a.askedAt ?? 0) - (b.askedAt ?? 0))
  let kept = list

  for (const old of moved) {
    if (sizeOf(kept) <= QUEUE_LIMIT) {
      return kept
    }

    kept = kept.map(one => (one.id === old.id ? { ...one, context: '' } : one))
  }

  for (const old of moved) {
    if (sizeOf(kept) <= QUEUE_LIMIT) {
      return kept
    }

    kept = kept.filter(one => one.id !== old.id)
  }

  return kept
}

/** Whether these can be queued beside everything that waits on the person. */
const hasRoomFor = (list: readonly Question[], more: readonly Question[]): boolean =>
  sizeOf([...list.filter(one => one.status === 'open'), ...more]) <= OPEN_LIMIT

/**
 * Every read and write of the questions goes through these two, so none sees
 * the earlier form. A write is always kept with the conversation.
 */
const readQuestions = async ($: EngineInterface): Promise<Question[]> =>
  (await read($, questions)).map(current)

/** The questions as they stand at this moment: an update is the one read that is never out of date. */
const questionsNow = async ($: EngineInterface): Promise<Question[]> =>
  (await update($, questions, list => list, { lasts: 'transcript' })).map(current)

/** The answers held for their groups, as they stand at this moment. */
const draftsNow = ($: EngineInterface): Promise<Record<string, string>> =>
  update($, drafts, map => map, { lasts: 'transcript' })

const updateQuestions = async (
  $: EngineInterface,
  change: (list: Question[]) => Question[],
): Promise<void> => {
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

/** Adds a question if there is room as the queue stands now: several may be queued at once. Answers whether it was added. */
const addQuestion = async ($: EngineInterface, asked: Question): Promise<boolean> => {
  let isAdded = false
  await updateQuestions($, list => {
    isAdded = hasRoomFor(list, [asked])

    return isAdded ? [...list, asked] : list
  })

  return isAdded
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

const ROW_LENGTH = 90
const ROW_TOOLS = [ASK, TASK, ASSUME, RESOLVE, ADJUST, HOLD] as const

/**
 * What a call of one of the mod's tools did, as one line for its row in the
 * chat, or nothing where the engine's own row should stand: a call that was
 * refused has no id in its answer, and says why in the engine's row.
 */
/**
 * The id a queueing call answered with, or nothing for one that was refused.
 * The desktop app hands a row the words the tool answered with ("Queued as
 * q5. Keep working…"); a terminal hands it the tool's short result, the id
 * alone. A refusal is neither.
 */
const queuedIdOf = (output: unknown): string | undefined => {
  const answer = typeof output === 'string' ? output : JSON.stringify(output ?? '')

  return (/Queued as ([qt]\d+)/.exec(answer) ?? /^"?([qt]\d+)"?$/.exec(answer.trim()))?.[1]
}

export const rowOf = (tool: string, input: unknown, output: unknown, isRunning: boolean): string | undefined => {
  const given = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  const text = (key: string) => (typeof given[key] === 'string' ? oneLine(given[key], ROW_LENGTH) : '')
  const queuedAs = queuedIdOf(output)

  if (tool === ASK || tool === TASK) {
    const what = text(tool === ASK ? 'question' : 'task')

    if (isRunning) {
      return `queueing: ${what}`
    }

    if (queuedAs === undefined) {
      return undefined
    }

    return tool === ASK ? `queued ${queuedAs}: ${what}` : `${queuedAs} for you to do: ${what}`
  }

  const id = text('id')

  if (tool === ASSUME) {
    const went = text('assumption')

    if (id === '') {
      return `decided without asking: ${text('question')}${went === '' ? '' : ` → ${went}`}`
    }

    return `went ahead on ${id}${went === '' ? '' : `: ${went}`}`
  }

  if (id === '') {
    return undefined
  }

  if (tool === RESOLVE) {
    return `settled ${id}`
  }

  if (tool === HOLD) {
    return `took over ${id} from a subagent`
  }

  if (tool === ADJUST) {
    const changes = [
      text('priority') === '' ? '' : `${text('priority')} priority`,
      { assume: 'may guess', wait: 'will not guess', blocked: 'has stopped Claude' }[text('ifUnanswered')] ?? '',
    ].filter(one => one !== '')

    return `changed ${id}${changes.length === 0 ? '' : `: ${changes.join(', ')}`}`
  }

  return undefined
}

/**
 * The line for a tool row as the engine hands it over, or nothing where the
 * engine's own row should stand: one shown in full, or one that failed.
 */
const rowLine = (
  tool: string,
  props: {
    input: unknown
    output?: unknown
    isRunning: boolean
    isErrored: boolean
    isInterrupted: boolean
    isExpanded?: boolean
  },
): string | undefined =>
  props.isExpanded === true || props.isErrored || props.isInterrupted
    ? undefined
    : rowOf(tool, props.input, props.output, props.isRunning)


// True once the person has closed the pane: a change of width must not open
// it again. Any open the person asks for clears it.
let isPaneShut = false
// The columns last asked for, to ask again only when they change. `null`
// until the pane has been opened from here.
let askedColumns: number | undefined | null = null

/**
 * The width to ask of a terminal, or nothing where the surface decides: the
 * desktop app, a terminal left on automatic, a client that draws no pane.
 */
const columnsWanted = async ($: EngineInterface): Promise<number | undefined> => {
  try {
    if ((await $.session.surface()) !== 'terminal') {
      return undefined
    }

    const isIdle = !(await readQuestions($)).some(isWaiting)

    if (isIdle && (await read($, shrinksIdle))) {
      return PANE_COLUMNS.min
    }

    const width = await read($, paneWidth)

    return width === 'auto' ? undefined : PANE_COLUMNS[width]
  } catch {
    return undefined
  }
}

/** Opens the pane, or retitles an open one, at the width the settings ask for. */
const openPane = async ($: EngineInterface, extra: { focus?: true } = {}) => {
  const columns = await columnsWanted($)
  askedColumns = columns
  isPaneShut = false

  // With no surface attached, as for a moment during a reload or while only a
  // phone that draws no panes is connected, there is nowhere to place it: that
  // is the pane not placed, not a failure, and `/docket pane` says so. Any
  // other refusal is a real one and is passed on.
  try {
    return await $.ui.open({ id: PANE, title: TITLE, ...(columns === undefined ? {} : { columns }), ...extra })
  } catch (error) {
    if (/no-surface/.test(error instanceof Error ? error.message : String(error))) {
      return { isPlaced: false }
    }

    throw error
  }
}

/** Asks for a new width when the settings or the queue have changed what it should be. */
const fit = async ($: EngineInterface): Promise<void> => {
  if (isPaneShut || askedColumns === null) {
    return
  }

  if ((await columnsWanted($)) !== askedColumns) {
    await openPane($).catch(() => undefined)
  }
}

/** Settings the person changed here that the store would not take yet, by key. */
const unsaved = new Map<string, string | boolean>()

/** Keeps a setting for every session; one the store won't take now is tried again each minute. */
const saveSetting = async ($: EngineInterface, key: string, value: string | boolean): Promise<void> => {
  try {
    await $.store.set(key, value)
    unsaved.delete(key)
  } catch {
    unsaved.set(key, value)
  }
}

/**
 * The text size is the person's, not a conversation's: it is kept in the
 * store, and each session copies it into its own state to draw from.
 */
const loadTextSize = async ($: EngineInterface): Promise<void> => {
  try {
    // What could not be saved is tried again first: read back over, the
    // person's change would be undone by the value it replaced.
    for (const [key, value] of [...unsaved]) {
      await saveSetting($, key, value)
    }

    // One still not saved is left as the person set it here.
    const storedSetting = async (key: string): Promise<unknown> =>
      unsaved.has(key) ? undefined : $.store.get(key)
    const kept = await storedSetting(TEXT_SIZE_KEY)
    const size = TEXT_SIZES.find(one => one === kept)

    if (size !== undefined && size !== (await read($, textSize))) {
      await update($, textSize, () => size, { lasts: 'transcript' })
    }

    const keys = await storedSetting(KEYS_KEY)

    if (typeof keys === 'boolean' && keys !== (await read($, hasKeys))) {
      await update($, hasKeys, () => keys, { lasts: 'transcript' })
    }

    const server = await storedSetting(SERVER_KEY)

    if (typeof server === 'boolean' && server !== (await read($, usesServer))) {
      await update($, usesServer, () => server, { lasts: 'transcript' })
      // Turned on or off in another session: this one follows.
      void (server ? startServer($) : stopServer($, true)).catch(() => undefined)
    }

    // Its project left out, or brought back, in another session: this one follows.
    if (serverConfig !== undefined) {
      // If it can't be told whether this project is left out, nothing is sent.
      await followLeftOut($).catch(async () => {
        const state = (await read($, serverStatus)).state

        if (serverTarget !== '' || state === 'on' || state === 'connecting') {
          await stopServer($, true)
          await setServerStatus($, 'error', "CC-Docket couldn't tell whether this project is left out, so it sends nothing.")
          serverLeftOut = undefined
        }
      })
    }

    await pruneDevices($)

    const mods = await storedSetting(MODS_KEY)

    if (typeof mods === 'boolean' && mods !== (await read($, opensToMods))) {
      await update($, opensToMods, () => mods, { lasts: 'transcript' })
      wakeDocket()
    }

    const keptWide = keptWidth(await storedSetting(PANE_WIDTH_KEY))
    const wide = PANE_WIDTHS.find(one => one === keptWide)

    if (wide !== undefined && wide !== (await read($, paneWidth))) {
      await update($, paneWidth, () => wide, { lasts: 'transcript' })
    }

    const shrinks = await storedSetting(SHRINKS_KEY)

    if (typeof shrinks === 'boolean' && shrinks !== (await read($, shrinksIdle))) {
      await update($, shrinksIdle, () => shrinks, { lasts: 'transcript' })
    }

    await fit($)
  } catch {
    // Without the store the session keeps what it has.
  }
}

const keptWidth = (value: unknown): string => (typeof value === 'string' ? value : '')

const savePaneWidth = async ($: EngineInterface, width: PaneWidth): Promise<void> => {
  await update($, paneWidth, () => width, { lasts: 'transcript' })
  await saveSetting($, PANE_WIDTH_KEY, width)
  await fit($)
}

const saveShrinks = async ($: EngineInterface, isOn: boolean): Promise<void> => {
  await update($, shrinksIdle, () => isOn, { lasts: 'transcript' })
  await saveSetting($, SHRINKS_KEY, isOn)
  await fit($)
}

const saveMods = async ($: EngineInterface, isOn: boolean): Promise<void> => {
  await update($, opensToMods, () => isOn, { lasts: 'transcript' })
  await saveSetting($, MODS_KEY, isOn)
  wakeDocket()
}

const saveKeys = async ($: EngineInterface, isOn: boolean): Promise<void> => {
  await update($, hasKeys, () => isOn, { lasts: 'transcript' })
  await saveSetting($, KEYS_KEY, isOn)
}

const saveTextSize = async ($: EngineInterface, size: TextSize): Promise<void> => {
  await update($, textSize, () => size, { lasts: 'transcript' })
  await saveSetting($, TEXT_SIZE_KEY, size)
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

  // Hidden for this conversation, as when its screen is shared or recorded:
  // nothing of the other sessions is read, so nothing of them can be drawn.
  if (await read($, hidesOthers)) {
    await update($, elsewhere, () => found)

    return found
  }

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

/** Something only the person can do, and not a question to answer. */
const isTask = (question: Question): boolean => question.kind === 'task'

const stepsOf = (question: Question): string[] => question.steps ?? []

/** The step of a task the person is on, kept inside its steps. */
const stepAtOf = (task: Question): number =>
  Math.max(0, Math.min(task.stepAt ?? 0, stepsOf(task).length - 1))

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

/**
 * Tells Claude of the settings at once: the note joins its next request, in
 * the middle of a turn too. Answers false when it could not be left; the
 * settings then stay unannounced, and the next prompt carries them.
 */
const tellSettings = async ($: EngineInterface, now: Level, off: boolean): Promise<boolean> => {
  const before = await read($, announced)
  await update($, announced, () => stamp(now, off))

  // Another mod's refusal is an answer with `deny`; a failure is thrown.
  const isTold = await $.session
    .append({
      message: {
        type: 'user',
        content: [{ type: 'text', text: levelNote(now, off) }],
      },
    })
    .then(said => !('deny' in said), () => false)

  if (!isTold) {
    await update($, announced, () => before)
  }

  return isTold
}

/** Sets how readily Claude asks, and answers whether it has been told already. */
const setLevel = async ($: EngineInterface, next: Level): Promise<boolean> => {
  await update($, level, () => next, { lasts: 'transcript' })

  return tellSettings($, next, await read($, isOff))
}

/** What Claude is asked when the person wants its guesses looked over; `how` says where they asked. */
const checkText = (how: string): string =>
  `I ${how}. Look over what you are working on and queue, with the ask tool, any decision you have been guessing at or are about to guess at, at my queueing level. If there is none, say so in a line.`

/** Switches the queue off or on, and tells Claude at once. */
const setOff = async ($: EngineInterface, off: boolean): Promise<void> => {
  const now = await read($, level)
  await update($, isOff, () => off, { lasts: 'transcript' })
  await tellSettings($, now, off)
}

// The standing instruction. It reads the same whatever the level, which
// arrives as a note: a system prompt that changed would not be sent again in
// a conversation already under way.
const USAGE = `# CC-Docket: queueing questions for the user

The user has a pane called CC-Docket. Anything that waits on the user goes there when it first comes up: a question with the ask tool (mcp__cc-docket__ask), something only they can do with the task tool (mcp__cc-docket__task). Not into your reply as prose, where it scrolls away, and not into a blocking dialog, which stops the session.

That holds whether or not it blocks what you are doing now. A decision you will want later, a go-ahead, a thing for them to do next week: queue it when you first see it. Do not keep a list of open points for the user at the foot of your replies ("still yours", "waiting on you"). The docket is that list. Say each thing once in chat, with its id.

Ask in your reply only a single thing the user must answer before you can do anything at all, and what they are discussing with you right now.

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
- Something only the user can do (merge a pull request, put a credential where it belongs, approve something in a console) is not a question: queue it with task, with the steps written out, each one thing they can finish. Never ask for the value of a password, key or token, in a task or a question: what the user types here is kept in the transcript. Ask them to put it where it belongs and say when it is done.
- An answer arrives as a message naming the question id. For one a subagent asked, pass it on, or restart that work if the agent has finished.
- An id like q3 or t6 is this session's alone: every other session has its own q3. When you name an item to or about another session, or where someone outside this one will read it, say whose it is by its session's folder: "Bosun's t3", not "t3".`

/** A short mark of a text: the same for the same words, and different for others. Not for secrets. */
const markOfText = (text: string): string => {
  let mark = 5381

  for (const letter of text) {
    mark = (Math.imul(mark, 33) ^ (letter.codePointAt(0) ?? 0)) >>> 0
  }

  return mark.toString(36)
}

/**
 * A mark of the instructions as they stand. A conversation given other ones,
 * or begun before the mod was there, is given these at its next prompt. It is
 * of their words alone: a release that leaves them as they were tells no
 * conversation twice.
 */
const USAGE_STAMP = `${USAGE.length}:${markOfText(USAGE)}`

/**
 * Whether a key of the `tiers` value is about the priority tiers: a tier's own
 * name, or the mark of which tier was highest when the person set them.
 */
const isTierKey = (key: string): boolean =>
  PRIORITIES.some(priority => priority === key) || key.startsWith('at:')

const slug = (title: string): string =>
  title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/**
 * What a group's box and buttons are keyed by. Two groups must never share
 * one: the pane could not be drawn. A title the slug says in full keeps it;
 * any other (in other letters, or differing only in capitals or dashes) has a
 * mark of its own added.
 */
const groupKey = (title: string): string => {
  const plain = slug(title)
  const said = plain.replace(/-/g, ' ')

  return title === `${said.slice(0, 1).toUpperCase()}${said.slice(1)}` ? plain : `${plain}-${markOfText(title)}`
}

/** The higher of two priorities. */
const higher = (a: Priority, b: Priority): Priority =>
  PRIORITIES.indexOf(a) <= PRIORITIES.indexOf(b) ? a : b

/** A word beside a question saying what state it is in, in its colour. */
type Mark = { text: string; color: Color }

/** The record with one more decision at its head. */
const noted = (list: readonly Past[], entry: Past): Past[] =>
  // The outcome is cut: thirty answers of full length would be more than the
  // engine stores in one value.
  [{ ...entry, outcome: capped(entry.outcome, 1000) }, ...list.filter(one => one.id !== entry.id)].slice(0, HISTORY_CAP)

/** A setting's name inside a sentence: only its first letter is lowered. */
const inSentence = (name: string): string => name.charAt(0).toLowerCase() + name.slice(1)

/** How long ago, in the fewest characters: `now`, `4m`, `2h`, `3d`. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * When something happened, by the clock: "14:02" today, "Dec 17" before.
 * In the computer's own time zone. The age says how long ago; this is what
 * matches the time in the chat.
 */
export const clockOf = (at: number, now: number): string => {
  const then = new Date(at)
  const today = new Date(now)
  const isToday =
    then.getFullYear() === today.getFullYear() &&
    then.getMonth() === today.getMonth() &&
    then.getDate() === today.getDate()

  return isToday
    ? `${String(then.getHours()).padStart(2, '0')}:${String(then.getMinutes()).padStart(2, '0')}`
    : `${MONTHS[then.getMonth()] ?? ''} ${then.getDate()}`
}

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

/** Said when the queue has no room left for the words of another question: see `QUEUE_LIMIT`. */
const FULL = 'What already waits on the user is as much text as the queue can hold.'

/**
 * Whether a subagent is reaching for a question that isn't its own. One left
 * behind by an agent that finished is open to whichever agent it reported to,
 * which is asked to settle it.
 */
const isOthers = (agentId: string | undefined, question: Question): boolean =>
  agentId !== undefined && question.agentId !== agentId && question.orphan === undefined

const notYours = (id: string): string =>
  `${id} is not yours to close: only the main conversation, or the agent that queued it, does that. Say in your report what you found.`

/** Told to Claude in place of closing a question the person has answered. */
const heldAnswerNote = (question: Question, reply: string): string =>
  `The user has already answered ${question.id}: "${reply}". Use that answer. It is held${question.group === undefined ? '' : ` with its group "${question.group}"`} and arrives as a message once the rest of the group is answered or closed, so ${question.id} stays queued until then.`

/** One line of a model's text: no control characters, no double quotes, cut at `max`. */
const oneLine = (value: unknown, max: number): string =>
  asText(value)
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/["\u201c\u201d\u201e\u00ab\u00bb]/g, "'")
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, max)
    // Cut at a whole character: half an emoji is text no server will take.
    .replace(/[\ud800-\udbff]$/, '')

/** Words cut to a length, saying so where they were cut. */
const capped = (words: string, max: number): string =>
  words.length <= max
    ? words
    : `${words.slice(0, max).replace(/[\ud800-\udbff]$/, '')} [cut here: ${words.length - max} more characters did not fit]`

/** Characters that don't show, or that reorder what does: never in text the person copies. */
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g

/**
 * One line of a model's text, as `oneLine`, but what stands in backticks is
 * kept as written, double quotes and spaces included: it is there to be copied
 * exactly. Only ever shown; quoted to Claude, it goes through `oneLine`.
 */
const codeLine = (value: unknown, max: number): string => {
  // Lines of code can't be put on one line and still be what was written: they
  // stay as words, with nothing to copy. A block of one line is a command.
  const words = asText(value)
    .replace(/(`+)([^`]*)\1/g, (whole, marks: string, code: string) => {
      if (!/[\r\n]/.test(code)) {
        return whole
      }
      const inner = (marks.length > 2 ? code.replace(/^[^\r\n]*/, '') : code).trim()

      return inner === '' || /[\r\n]/.test(inner) ? code : `\`${inner}\``
    })
    .replace(/[\r\n]+/g, ' ')
    .split(/(`[^`]+`)/)
    // The marks around each piece keep the space beside it, which `oneLine` trims.
    .map((piece, at) => (at % 2 === 1 ? piece.replace(UNSEEN, '') : oneLine(`|${piece}|`, piece.length + 2).slice(1, -1)))
    .join('')
    .trim()

  return words.slice(0, max).replace(/[\ud800-\udbff]$/, '')
}

const FENCE = /^\s*```/

/** Several lines of a model's text, only ever shown: line breaks and code kept, the rest as `oneLine`. */
const prose = (value: unknown, max: number): string => {
  const lines: string[] = []
  let isCode = false

  for (const line of asText(value).split(/\r?\n/)) {
    if (FENCE.test(line)) {
      isCode = !isCode
      lines.push('```')
    } else if (isCode) {
      lines.push(line.replace(/\t/g, '    ').replace(UNSEEN, '').trimEnd())
    } else {
      const words = codeLine(line, max)

      // No more than one blank line together.
      if (words !== '' || lines.at(-1) !== '') {
        lines.push(words)
      }
    }
  }

  return lines.join('\n').trim().slice(0, max)
}

/**
 * Text cut into what is read and what is there to be copied whole: a block
 * between lines of three backticks. One that is never closed is only text.
 */
export const blocksOf = (text: string): (string | { code: string })[] => {
  const parts: (string | { code: string })[] = []
  const add = (lines: string[]) => {
    const words = lines.join('\n').trim()

    if (words !== '') {
      parts.push(words)
    }
  }
  let lines: string[] = []
  let code: string[] | undefined

  for (const line of text.split('\n')) {
    if (!FENCE.test(line)) {
      ;(code ?? lines).push(line)
    } else if (code === undefined) {
      code = []
    } else {
      add(lines)
      lines = []

      if (code.join('').trim() !== '') {
        // No line break at the end: pasted in a terminal, that would run it.
        parts.push({ code: code.join('\n').replace(/^\n+|\s+$/g, '') })
      }

      code = undefined
    }
  }

  add(code === undefined ? lines : [...lines, '```', ...code])

  return parts
}

/** The most pieces one text offers to copy. */
const COPY_CAP = 6

/**
 * What stands in backticks and is worth a Copy button, each once: a command, a
 * path, a name with a mark in it. Not a plain word such as `main` or a
 * button's label, nor an address, which is a link.
 */
export const copiesIn = (text: string): string[] => [
  ...new Set(
    [...text.matchAll(/`([^`\n]+)`/g)]
      .map(found => (found[1] ?? '').trim())
      .filter(piece => /[^\p{L}\p{N}]/u.test(piece) && !/^https?:\/\/\S+$/i.test(piece)),
  ),
].slice(0, COPY_CAP)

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
const byPriority = (list: readonly Question[]): Question[] => {
  // Questions ahead of things to do, as everywhere.
  const place = (one: Question): number =>
    (one.kind === 'task' ? PRIORITIES.length * 2 : 0) +
    standing(one.priority, modeOf(one) === 'wait')

  return [...list].sort((a, b) => place(a) - place(b))
}

/** "2 questions, 1 task waiting": how many of each kind a list holds. */
const waitingWords = (list: readonly Question[]): string => {
  const tasks = list.filter(isTask).length
  const asked = list.length - tasks

  return `${[asked > 0 && count(asked, 'question'), tasks > 0 && count(tasks, 'task')]
    .filter(Boolean)
    .join(', ')} waiting`
}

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
 * outbox, and sent once the turn is over. From another mod (`outside`) it is
 * tried at once, and put in the outbox only if the engine holds it back.
 */
type Via = 'press' | 'command' | 'outside'

/** The longest answer, and the longest note with a task, in characters. */
const ANSWER_LENGTH = 4000
const NOTE_LENGTH = 2000

/**
 * Where an answer was given, when not in this session's own pane: the place's
 * name, and what Claude must be told of it ("unsigned", "by shady").
 */
type Origin = { name: string; marks: readonly string[] }

/** The marks as they stand before anything the answer says, or nothing. */
const markOf = (origin: Origin | undefined): string =>
  origin === undefined || origin.marks.length === 0 ? '' : `[${origin.marks.join(', ')}] `

/**
 * The person's words with where they were given. The words are cut first and
 * the marks go in front, so no length of text can push a mark off the end.
 * What carries a mark is put on one line, so that it can't be laid out to
 * read as a second answer without one.
 */
const withOrigin = (words: string, max: number, given: string, origin: Origin | undefined): string => {
  if (origin === undefined) {
    return capped(words.trim(), max)
  }

  const said = capped(origin.marks.length === 0 ? words.trim() : oneLine(words, Infinity), max)

  return `${markOf(origin)}${[said, `(${given} ${origin.name})`].filter(Boolean).join(' ')}`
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
const inTurn = <T,>(work: () => Promise<T>): Promise<T> => {
  const mine = queueTurn.then(work, work)
  queueTurn = mine.catch(() => undefined)

  return mine
}

/** Undoes what a message did, when it could not be sent, and says why. */
const putBack = async (
  $: EngineInterface,
  parcel: Parcel,
  reason: string,
): Promise<void> => {
  try {
    await inTurn(() => putBackNow($, parcel, reason))
  } catch {
    // Nowhere to put it: the message is kept instead, and goes with the
    // person's next prompt.
    await update($, outbox, list => [...list, parcel], { lasts: 'transcript' })
    $.ui.toast(`Not delivered yet (${reason}). It goes with your next prompt.`)
  }
}

const putBackNow = async (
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
    // The person's own words go back in the box they came from, unless they
    // have begun on others there.
    await update($, notes, map => ({
      ...parcel.typed,
      ...Object.fromEntries(Object.entries(map).filter(([, words]) => words !== '')),
    }))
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

/** Words that name something queued: q3, t6. */
const NAMES_ITEM = /\b[qt]\d+\b/i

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
    // Short lines repeat by chance; a line naming a queued item is queued.
    .filter(line => line.length >= 25 && line.length <= 240 && !NAMES_ITEM.test(line))

  return [...new Set(points)].slice(0, 80)
}

/**
 * A reply that ends on a list addressed to the person ("Still yours:",
 * "Waiting on you") with nothing queued is the docket kept by hand in chat.
 * Answers the heading of such a list, or nothing.
 */
const ADDRESSED =
  /\b(still yours|yours to (do|decide|answer)|wait(s|ing) on you|need(s|ed)? from you|needs you\b|needs your|for you to (do|decide|answer|confirm)|your (call|decisions?|turn|move|input))\b/i

const footListOf = (answer: string): string | undefined => {
  const lines = answer.split(/\n/).map(line => line.trim())
  const isItem = (line: string): boolean => /^([-*]|\d+\.)\s/.test(line)

  for (let at = lines.length - 1; at >= 0; at -= 1) {
    const line = lines[at] ?? ''
    const heading = line.replace(/^#+\s*/, '').replace(/[*_`]/g, '').replace(/:$/, '').trim()
    const under = lines.slice(at + 1).filter(later => later !== '')

    if (
      !isItem(line) &&
      heading.length <= 60 &&
      ADDRESSED.test(heading) &&
      under.slice(0, 2).some(isItem) &&
      // A list of what is already queued, each by its id, is no such list.
      under.filter(isItem).some(item => !NAMES_ITEM.test(item))
    ) {
      return heading
    }
  }

  return undefined
}

/** Said no more often than this, however many replies end that way. */
const FOOT_GAP_MS = 10 * 60 * 1000

/** The engine's words for "not while this command's turn is held". */
const HELD = /command\.run hook|would wait on the turn/

/**
 * Submits one message. Only a refusal the engine states, or a send that
 * throws, undoes it: an answer with no `drop`, or no answer at all, is taken
 * as delivered, since putting back a question Claude has been answered on is
 * the worse mistake. Answers whether to try again later.
 */
const send = async ($: EngineInterface, parcel: Parcel): Promise<'sent' | 'held' | 'failed'> => {
  // While Claude is busy the engine holds the message in memory alone. It is
  // kept with the conversation until it is settled, so that closing Claude
  // Code at that moment doesn't lose it: see `recoverLost`. Failing to keep
  // it must not stop it being sent.
  await update($, onItsWay, list => [...list, parcel], { lasts: 'transcript' }).catch(() => undefined)

  try {
    return await submit($, parcel)
  } finally {
    await update($, onItsWay, list => list.filter(one => one.text !== parcel.text), { lasts: 'transcript' }).catch(() => undefined)
  }
}

/**
 * Puts back what was on its way when Claude Code closed and never reached
 * Claude. The conversation says which: a message that arrived is in it. If it
 * can't be read, they are left as they are for the next start.
 */
const recoverLost = async ($: EngineInterface): Promise<void> => {
  if ((await read($, onItsWay)).length === 0) {
    return
  }

  const said = JSON.stringify(await $.session.messages())
  let left: Parcel[] = []
  await update($, onItsWay, list => {
    left = list

    return []
  }, { lasts: 'transcript' })

  for (const parcel of left) {
    if (!said.includes(JSON.stringify(parcel.text).slice(1, -1))) {
      await putBack($, parcel, 'Claude Code closed before Claude had it')
    }
  }
}

const submit = async ($: EngineInterface, parcel: Parcel): Promise<'sent' | 'held' | 'failed'> => {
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

const tryOutboxSoon = ($: EngineInterface): void => {
  for (const ms of RETRIES) {
    $.clock.after(ms, () => {
      void flush($)
    })
  }
}

const putInOutbox = async ($: EngineInterface, parcel: Parcel): Promise<void> => {
  await update($, outbox, list => [...list, parcel], { lasts: 'transcript' })
  tryOutboxSoon($)
}

/** Sends a message now, or from a command leaves it to go when the turn is over. */
const post = async (
  $: EngineInterface,
  parcel: Parcel,
  via: Via,
): Promise<void> => {
  if (via === 'press') {
    // Not awaited: while Claude is in a long tool call the send resolves
    // late, past a press's ten seconds.
    void send($, parcel).then(outcome => (outcome === 'held' ? putInOutbox($, parcel) : undefined))

    return
  }

  // From another mod: at once when the session can take it, else by the
  // outbox below. Another mod may call from inside any hook, a command's own
  // included, where a prompt is held back; that is when the outbox is needed.
  if (via === 'outside' && (await send($, parcel)) !== 'held') {
    return
  }

  await putInOutbox($, parcel)
}

/**
 * Takes questions off the queue, with everything kept about them, and answers
 * the ones that were still there, as they stood. It is the only way a question
 * leaves, and is called inside a turn (`inTurn`): of two presses, or a press
 * and an answer from a phone, one gets the question and the other nothing.
 *
 * `cursor` is left alone. It says which question a typed command last showed,
 * and a command must be able to tell that that one has gone.
 */
const takeQuestions = async (
  $: EngineInterface,
  ids: readonly string[],
  isFit: (question: Question) => boolean = () => true,
): Promise<Question[]> => {
  let taken: Question[] = []
  await updateQuestions($, list => {
    taken = list.filter(one => ids.includes(one.id) && isFit(one))

    return list.filter(one => !taken.includes(one))
  })

  const gone = new Set(taken.map(one => one.id))

  if (gone.size === 0) {
    return []
  }

  const kept = <T,>(map: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(map).filter(([key]) => !gone.has(key)))
  await update($, picked, kept, { lasts: 'transcript' })
  await update($, tiers, map => Object.fromEntries(Object.entries(map).filter(([key]) => !(key.startsWith('closed:') && gone.has(key.slice(7))))), { lasts: 'transcript' })
  await update($, seen, ids => ids.filter(one => !gone.has(one)), { lasts: 'transcript' })
  await update($, discussing, ids => ids.filter(one => !gone.has(one)), { lasts: 'transcript' })
  await update($, drafts, kept, { lasts: 'transcript' })
  await update($, expanded, open => (open !== null && gone.has(open) ? null : open))

  return taken
}

/** Tells the person that what they pressed had already gone. A command says so in its own reply. */
const sayGone = ($: EngineInterface, id: string, via: Via): void => {
  if (via === 'press') {
    $.ui.toast(`${id} was already answered or closed, so nothing was sent.`)
  }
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
const packAnswers = async (
  $: EngineInterface,
  answers: readonly { id: string; reply: string; typed?: string }[],
  textOf: (answers: readonly { question: Question; reply: string }[]) => string,
): Promise<Parcel | undefined> => {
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
    await remember($, question, 'answered', reply)
  }

  const typed = Object.fromEntries(
    answers.flatMap(one => (one.typed === undefined || one.typed === '' ? [] : [[one.id, one.typed]])),
  )

  return { text: textOf(going), back: going.map(({ question }) => question), kept, typed }
}

/** The person's own words in an answer, without the options at its head: those are pressed again. */
const ownWordsOf = (question: Question, answer: string): string => {
  let words = answer.trim()

  for (;;) {
    const option = question.options.find(one => words === one || words.startsWith(`${one}; `))

    if (option === undefined) {
      return words
    }

    words = words.slice(option.length).replace(/^; /, '')
  }
}

/** Sends one answer or outcome, if its question is still queued. Answers whether it was. */
const deliverAnswer = async (
  $: EngineInterface,
  answer: { id: string; reply: string; typed?: string },
  textOf: (question: Question) => string,
  via: Via,
): Promise<boolean> => {
  const parcel = await inTurn(() =>
    packAnswers($, [answer], taken => taken.map(one => textOf(one.question)).join(' ')))

  if (parcel === undefined) {
    sayGone($, answer.id, via)

    return false
  }

  await post($, parcel, via)

  return true
}

/**
 * Sends a group's held answers as one message: when every question in it has
 * one, or sooner when the person says to send what they have. Answers how many
 * it sent.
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
const settleGroup = async (
  $: EngineInterface,
  title: string,
  isForced: boolean,
  via: Via,
): Promise<number> => {
  const parcel = await inTurn(() => packGroup($, title, isForced))

  if (parcel !== undefined) {
    await post($, parcel, via)
  }

  return parcel?.back.length ?? 0
}

/** The group's part inside a turn: its answers taken and made into a parcel, or nothing if it isn't to go yet. */
const packGroup = async (
  $: EngineInterface,
  title: string,
  isForced: boolean,
): Promise<Parcel | undefined> => {
  const latest = await draftsNow($)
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
    answered.map(({ id }) => ({ id, reply: latest[id] ?? '' })),
    answers =>
      `Answers to the queued group "${title}": ${answers
        .map(({ question, reply }) => answerLine(question, reply))
        .join(' ')}${more}`,
  )
}

/** Settles the group a question has just left, if it waited in one. */
const settleGroupOf = async ($: EngineInterface, left: Question, via: Via): Promise<void> => {
  if (left.group !== undefined && left.status === 'open') {
    await settleGroup($, left.group, false, via)
  }
}

/**
 * Answers a question. In a group the answer is held, and goes with the others:
 * `isHeld` then says so, and `sent` how many went if this one completed it.
 * One set aside has left its group's wait, so its answer goes on its own.
 * `isGone` says the question had already left the queue, and nothing was sent.
 */
const respondTo = async (
  $: EngineInterface,
  { id, status }: Question,
  answer: string,
  via: Via,
  origin?: Origin,
): Promise<{ isBlank: boolean; isHeld: boolean; isGone: boolean; sent: number }> => {
  if (answer.trim() === '') {
    return { isBlank: true, isHeld: false, isGone: false, sent: 0 }
  }

  const reply = withOrigin(answer, ANSWER_LENGTH, 'answered in', origin)
  const { isHeld, parcel } = await inTurn(async () => {
    // As it stands now, not as it was drawn: Claude may have moved on from it.
    const question = (await questionsNow($)).find(one => one.id === id)

    if (question?.group !== undefined && question.status === 'open' && question.isDeferred !== true) {
      await update($, drafts, map => ({ ...map, [id]: reply }), {
        lasts: 'transcript',
      })
      wakeDocket()
      await update($, expanded, open => (open === id ? null : open))
      const group = await packGroup($, question.group, false)

      return { isHeld: group === undefined, parcel: group }
    }

    return {
      isHeld: false,
      parcel: await packAnswers($, [{ id, reply, ...(question === undefined || origin !== undefined ? {} : { typed: ownWordsOf(question, answer) }) }], answers =>
        `Answer to queued question ${answers.map(one => answerLine(one.question, one.reply, status === 'assumed')).join(' ')}`),
    }
  })

  if (parcel !== undefined) {
    await post($, parcel, via)
  } else if (!isHeld) {
    sayGone($, id, via)
  }

  return { isBlank: false, isHeld, isGone: !isHeld && parcel === undefined, sent: parcel?.back.length ?? 0 }
}

// ---------------------------------------------------------------------------
// Tasks: what only the person can do. Nothing is answered: they do it and say
// so, or say they cannot, and either goes to Claude as an answer does.
// ---------------------------------------------------------------------------

/** What Claude needs beside a task's outcome: the work it held up, and who asked. */
const taskNotes = (task: Question): string => {
  const stops = task.blocks === undefined ? '' : ` It held up: ${task.blocks}.`
  const asker =
    task.agentId === undefined
      ? ''
      : task.orphan === undefined
        ? ` A subagent (${task.agentId}) asked for it: tell that agent.`
        : ` The subagent that asked (${task.agentId}) has finished: restart or redo that work now.`

  return `${stops}${asker}`
}

/**
 * The steps the person left unticked, for Claude: what may be outstanding or
 * in doubt. Each goes with its words, since the call that listed them may be
 * long gone from the conversation, and with what to make of it. Nothing when
 * none is ticked, since a person who does not use the boxes has said nothing
 * by leaving them empty, and nothing when all are.
 */
const tickNotes = (task: Question, outcome: 'done' | 'cant'): string => {
  const steps = stepsOf(task)
  const ticked = (task.ticked ?? []).filter(at => at < steps.length)
  const left = steps.map((_, at) => at).filter(at => !ticked.includes(at))

  if (ticked.length === 0 || left.length === 0) {
    return ''
  }

  const named = left.map(at => `step ${at + 1} ("${oneLine(steps[at] ?? '', 100)}")`).join(', ')
  const then =
    outcome === 'done'
      ? 'Treat those as possibly not done: check them if you can, and ask if you cannot.'
      : 'Those are likely where it stopped.'

  return ` Of its ${steps.length} steps they ticked the others and left unticked: ${named}. ${then}`
}

/**
 * The person has done it. Claude is told, and told to check where it said it
 * could. False when the task had already left the queue, and nothing was sent.
 */
const finishTask = async (
  $: EngineInterface,
  task: Question,
  note: string,
  via: Via,
  origin?: Origin,
): Promise<boolean> => {
  const said = withOrigin(oneLine(note, Infinity), NOTE_LENGTH, 'in', origin)
  const check =
    task.check === undefined
      ? ''
      : ` You said you would check it: ${task.check.replace(/[.\s]+$/, '')}. Check now, and if it is not done say so and queue the task again.`

  return deliverAnswer(
    $,
    { id: task.id, reply: said === '' ? 'Done' : `Done: ${said}`, ...(origin === undefined ? { typed: note } : {}) },
    now => `The user says task ${now.id} is done${said === '' ? '' : `, with this note: ${said}`}. (The task was: "${now.text}")${tickNotes(now, 'done')}${taskNotes(now)}${check}`,
    via,
  )
}

/**
 * The person cannot do it. Claude is told to find another way, or to say the
 * work is not done. False when the task had already left the queue.
 */
const refuseTask = async (
  $: EngineInterface,
  task: Question,
  reason: string,
  via: Via,
  origin?: Origin,
): Promise<boolean> => {
  const said = withOrigin(oneLine(reason, Infinity), NOTE_LENGTH, 'in', origin)
  const steps = stepsOf(task)
  // Shown a step at a time there are no boxes to tick: where the person had
  // got to is what says how much of it is done.
  const reached =
    (await read($, walking)) === 'steps' && steps.length > 0
      ? ` They were on step ${stepAtOf(task) + 1} of ${steps.length} ("${oneLine(steps[stepAtOf(task)] ?? '', 100)}"): that one is likely where it stopped.`
      : ''

  return deliverAnswer(
    $,
    { id: task.id, reply: said === '' ? "Can't do this" : `Can't do this: ${said}`, ...(origin === undefined ? { typed: reason } : {}) },
    now => `The user cannot do task ${now.id}${said === '' ? '' : `: ${said}`}. (The task was: "${now.text}")${reached}${tickNotes(now, 'cant')}${taskNotes(now)} Find a way that does not need it, or leave that work and say plainly that it is not done. Do not queue the same task again unless something has changed.`,
    via,
  )
}

/** Asks Claude about the one step the person is on. The task stays queued. */
const stuckOn = async (
  $: EngineInterface,
  task: Question,
  via: Via,
): Promise<void> => {
  const steps = stepsOf(task)
  const at = stepAtOf(task)
  const where =
    steps.length === 0
      ? `task ${task.id} ("${task.text}")`
      : `step ${at + 1} of ${steps.length} of task ${task.id} ("${task.text}"): "${oneLine(steps[at] ?? '', STEP_LENGTH)}"`

  await update($, discussing, ids => withId(ids, task.id), { lasts: 'transcript' })
  await update($, seen, ids => withId(ids, task.id), { lasts: 'transcript' })
  await post(
    $,
    {
      text: `I'm stuck on ${where}. Help me through it here in chat: what exactly to open, press or type, and what I should see. The task stays in the queue, and I will say there when it is done.`,
      back: [],
      kept: {},
      unmark: task.id,
    },
    via,
  )
}

/** Moves the person to a step of a task, kept inside its steps. */
const stepTo = ($: EngineInterface, task: Question, at: number): Promise<void> =>
  updateQuestions($, list =>
    list.map(one =>
      one.id === task.id
        ? { ...one, stepAt: Math.max(0, Math.min(at, stepsOf(one).length - 1)) }
        : one,
    ),
  )

/** Ticks a step of a task, or unticks it. */
const tickStep = ($: EngineInterface, task: Question, index: number): Promise<void> =>
  updateQuestions($, list =>
    list.map(one => {
      if (one.id !== task.id) {
        return one
      }

      const ticked = one.ticked ?? []

      return {
        ...one,
        ticked: ticked.includes(index)
          ? ticked.filter(at => at !== index)
          : [...ticked, index].sort((a, b) => a - b),
      }
    }),
  )

/** Ticks steps of a task, or unticks them; ones already so stay as they are. */
const markSteps = ($: EngineInterface, task: Question, indexes: readonly number[], isTicked: boolean): Promise<void> =>
  updateQuestions($, list =>
    list.map(one => {
      if (one.id !== task.id) {
        return one
      }

      const others = (one.ticked ?? []).filter(at => !indexes.includes(at))

      return { ...one, ticked: isTicked ? [...others, ...indexes].sort((a, b) => a - b) : others }
    }),
  )

/**
 * Drops every question Claude moved on from, and nothing still waiting, and
 * answers the ones dropped. Claude is not told: it already went ahead on each.
 */
const clearMovedOn = ($: EngineInterface): Promise<Question[]> =>
  inTurn(async () => {
    const assumed = (await questionsNow($)).filter(one => one.status === 'assumed')

    return assumed.length === 0 ? [] : takeQuestions($, assumed.map(one => one.id), one => one.status === 'assumed')
  })

/** Removes a question unanswered. The last unanswered one of a group completes it. */
const dismissQuestion = async (
  $: EngineInterface,
  question: Question,
  via: Via,
): Promise<void> => {
  for (const taken of await inTurn(() => takeQuestions($, [question.id]))) {
    await remember($, taken, 'dismissed', 'Dismissed')
    await settleGroupOf($, taken, via)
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
  origin?: Origin,
): Promise<void> => {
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
const deferQuestion = async (
  $: EngineInterface,
  question: Question,
  isDeferred: boolean,
  via: Via,
  origin?: Origin,
): Promise<boolean> => {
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

/**
 * What waits, in the order it is dealt with. Questions first: what blocks
 * work, then by priority, a group taking the priority of its highest question.
 * Within a priority, what Claude will not guess comes first, and then the order
 * they were asked in. Things to do follow the questions, in the same order
 * among themselves.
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
  // Every question comes before any task: see the pane's own order.
  const rank = (question: Question): number =>
    (isTask(question) ? PRIORITIES.length * 4 : 0) +
    (isPinned(question) ? 0 : PRIORITIES.length * 2) +
    standing(priorityOf(question), isHeld(question))

  return [...waiting].sort((a, b) => rank(a) - rank(b))
}

// ---------------------------------------------------------------------------
// Which project a session belongs to, by a rule shared with Eponine and
// the other tools that group work by project: the git
// repository's main working tree (a linked worktree counts as its main
// repository), else the nearest folder above that holds a beads tracker, else
// none. The path is written one way everywhere, so the tools can match it.
// ---------------------------------------------------------------------------

/**
 * A folder's path written the shared way: absolute, `.` and `..` resolved, no
 * trailing separator but a drive's own, and on Windows an upper-case drive
 * letter and backslashes, a network path kept as one. Symlinks are left as
 * they are. Paths are compared without case on Windows and macOS; that is the
 * comparer's business, not this.
 */
export const normalizeRoot = (given: string): string => {
  // Windows' long-path forms name the same folders: `\\?\C:\x` is `C:\x`,
  // `\\?\UNC\server\share` is `\\server\share`.
  const path = given.replace(/^[\\/]{2}[?.][\\/]UNC[\\/]/i, '\\\\').replace(/^[\\/]{2}[?.][\\/](?=[A-Za-z]:)/, '')
  const isNetwork = /^[\\/]{2}[^\\/]/.test(path)
  const isWindows = /^[A-Za-z]:/.test(path) || isNetwork
  // What `..` can't climb above: a drive, or a network path's server and share.
  const floor = isNetwork ? 2 : isWindows ? 1 : 0
  const parts: string[] = []
  // A drive-relative `C:x` is read as `C:\x`: the drive's own current folder isn't known here.
  const split = isWindows ? path.replace(/^([A-Za-z]:)(?![\\/])/, '$1\\').split(/[\\/]+/) : path.split(/\/+/)

  for (const part of split) {
    if (part === '' || part === '.') {
      continue
    }

    if (part === '..') {
      if (parts.length > floor) {
        parts.pop()
      }
      continue
    }

    parts.push(part)
  }

  if (!isWindows) {
    return `/${parts.join('/')}`
  }

  if (isNetwork) {
    return `\\\\${parts.join('\\')}`
  }

  const [drive = '', ...rest] = parts

  return `${drive.toUpperCase()}\\${rest.join('\\')}`
}

/** The folder above, or the same folder at the top. */
const parentOf = (folder: string): string => {
  const cut = folder.replace(/[\\/][^\\/]*$/, '')

  if (cut === '' && /^\/[^/]/.test(folder)) {
    // On Unix the walk goes on to `/` itself.
    return '/'
  }

  return cut === folder || cut === '' || /^[A-Za-z]:$/.test(cut) || /^[\\/]{2}[^\\/]+$/.test(cut)
    ? (/^[A-Za-z]:/.test(cut) ? `${cut.slice(0, 2)}\\` : folder)
    : cut
}

/**
 * The literal git top level the session works in: for a linked worktree, the
 * worktree's own folder, where the project is the main repository. Asked of
 * the engine's version control; where that can't say, the repository's root
 * it gave instead.
 */
const topLevelFrom = async (
  detect: () => Promise<{ root: string } | null>,
  fallback: string | null,
): Promise<string | null> => {
  try {
    return (await detect())?.root ?? null
  } catch {
    return fallback
  }
}

/**
 * The session's project root by the shared rule, from what the engine says:
 * its repository's main root, or the folder it works in, walked up to the
 * first that holds `.beads`. Null when neither applies.
 */
const projectRootFrom = async (
  repoRoot: string | null,
  cwd: string,
  hasBeads: (folder: string) => Promise<boolean>,
): Promise<string | null> => {
  if (repoRoot !== null) {
    return normalizeRoot(repoRoot)
  }

  let folder = normalizeRoot(cwd)

  for (let depth = 0; depth < 64; depth += 1) {
    if (await hasBeads(folder).catch(() => false)) {
      return folder
    }

    const above = parentOf(folder)

    if (above === folder) {
      return null
    }

    folder = above
  }

  return null
}

/**
 * A `.beads` folder counts only when it holds a tracker: one of these files.
 * The per-user `~/.beads` would otherwise make a whole home folder a project.
 */
const BEADS_MARKS = ['metadata.json', 'config.yaml', 'issues.jsonl', 'beads.db']

/** The paths whose existence says a folder holds a beads tracker. */
const beadsMarksIn = (folder: string): string[] => {
  const sep = folder.includes('\\') ? '\\' : '/'
  const base = `${folder.replace(/[\\/]$/, '')}${sep}.beads${sep}`

  return BEADS_MARKS.map(mark => `${base}${mark}`)
}

/** Whether any of a folder's tracker files exists, by the check given. */
const holdsBeads = async (folder: string, exists: (path: string) => Promise<boolean>): Promise<boolean> => {
  for (const path of beadsMarksIn(folder)) {
    if (await exists(path).catch(() => false)) {
      return true
    }
  }

  return false
}

// ---------------------------------------------------------------------------
// `$.docket`: the queue for other mods, its contract in types/index.d.ts.
// Shut until the person opens it. What reads the queue is built from the
// engine's own calls at `engine.create`; what answers goes through the pane's
// own code, in hooks on the interface's events, so an answer from another mod
// is the same as a press here, marked with where it was given.
// ---------------------------------------------------------------------------

const DOCKET_API = 1
const SHUT = 'CC-Docket is not open to other mods. The person opens it with /docket mods on.'

let docketRevision = 0
let docketWaiters: (() => void)[] = []

/** Something another mod can see has changed: wakes whoever streams the queue. */
function wakeDocket(): void {
  docketRevision += 1
  const woken = docketWaiters
  docketWaiters = []
  woken.forEach(wake => wake())
}

/** Resolves at the next change, or when the reader stops. */
const nextChange = (signal: AbortSignal | undefined): Promise<void> =>
  new Promise(resolve => {
    // Whichever comes first, a change or the reader's stop, undoes the other,
    // so a long-lived reader leaves no listener or waiter behind.
    const woken = () => {
      signal?.removeEventListener('abort', stopped)
      resolve()
    }
    const stopped = () => {
      docketWaiters = docketWaiters.filter(one => one !== woken)
      resolve()
    }
    docketWaiters.push(woken)
    signal?.addEventListener('abort', stopped, { once: true })
  })

/** Drops the keys left undefined, so an item carries only what it has. */
const definedOf = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, one]) => one !== undefined)) as T

const docketItemOf = (question: Question, held: { [id: string]: string }): DocketItem =>
  definedOf({
    id: question.id,
    kind: isTask(question) ? 'task' : 'question',
    title: question.text,
    context: question.context,
    options: isTask(question) ? [] : question.options,
    isMulti: question.isMulti,
    recommend: question.pick,
    because: question.why,
    priority: question.priority,
    ifUnanswered: modeOf(question),
    blocks: question.blocks,
    group: question.group,
    heldAnswer: held[question.id],
    askedAt: question.askedAt,
    status: question.status,
    assumption: question.status === 'assumed' ? question.assumption : undefined,
    isDeferred: question.isDeferred === true,
    steps: question.steps,
    check: question.check,
    askedBy: askerOf(question) === '' ? undefined : askerOf(question),
  } satisfies DocketItem)

/** The queue in the pane's order: what waits, then what was set aside, then what Claude moved on from. */
const docketQueueOf = (
  all: readonly Question[],
  held: { [id: string]: string },
  session: DocketSession,
): DocketQueue => ({
  api: DOCKET_API,
  revision: docketRevision,
  session,
  items: docketItemsOf(all, held),
})

/** The queue in the pane's order: what waits, then what was set aside, then what Claude moved on from. */
const docketItemsOf = (all: readonly Question[], held: { [id: string]: string }): DocketItem[] =>
  [
    ...inQueueOrder(all),
    ...all.filter(one => one.status === 'open' && one.isDeferred === true),
    ...all.filter(one => one.status === 'assumed'),
  ].map(question => docketItemOf(question, held))

type Readers = {
  isOpen: () => Promise<boolean>
  session: () => Promise<DocketSession>
  queue: () => Promise<DocketQueue>
}

/**
 * The interface as `engine.create` hands it out. The reads are answered here;
 * the writes by this mod's hooks on their events, which have the whole engine.
 * Should something above skip those hooks, a write is refused, not lost.
 */
const docketOf = (readers: Readers): Docket => {
  const unhandled = async (): Promise<DocketResult> => ({
    isAccepted: false,
    reason: 'CC-Docket could not take this call here.',
  })

  return {
    about: async () => ({
      api: DOCKET_API,
      version: VERSION,
      isOpen: await readers.isOpen(),
      session: await readers.session(),
    }),
    items: async () => {
      if (!(await readers.isOpen())) {
        throw new Error(SHUT)
      }

      return readers.queue()
    },
    async *changes(_e: Record<string, never>, options?: { signal: AbortSignal }): AsyncGenerator<DocketQueue> {
      if (!(await readers.isOpen())) {
        throw new Error(SHUT)
      }

      const signal = options?.signal

      while (signal?.aborted !== true) {
        const seen = docketRevision

        // Shut while streaming: the stream ends.
        if (!(await readers.isOpen())) {
          return
        }

        yield await readers.queue()

        if (docketRevision === seen) {
          await nextChange(signal)
        }
      }
    },
    answer: unhandled,
    discuss: unhandled,
    finish: unhandled,
    defer: unhandled,
    send: unhandled,
  }
}

const refusal = (reason: string): DocketResult => ({ isAccepted: false, reason })

/** Where an answer was given, as Claude and the pane are told it: a short name, cleaned. */
const fromOf = (from: unknown): string => oneLine(from, 40) || 'another mod'

/** The item another mod names, if it may act on it, or why not. */
/** Which way a request came in: another mod, or the person's server. Each has its own setting. */
type Door = 'mods' | 'server'

const itemFor = async ($: EngineInterface, id: unknown, door: Door = 'mods'): Promise<Question | string> => {
  if (door === 'mods' && !(await read($, opensToMods))) {
    return SHUT
  }

  const name = typeof id === 'string' ? id : ''
  const found = (await readQuestions($)).find(one => one.id === name)

  if (found !== undefined) {
    return found
  }

  return goneText($, name)
}

/** Why an item can't be acted on: it left the queue, and how, or it never was in it. */
const goneText = async ($: EngineInterface, name: string): Promise<string> => {
  const past = (await read($, history)).find(one => one.id === name)

  return past === undefined
    ? `There is no item ${name === '' ? '(no id given)' : name}.`
    : `${name} is no longer queued: it was ${past.kind}.`
}

/**
 * How what another mod sends travels: at once when the session can take a
 * prompt, and through the outbox, as a typed command's answer does, when it
 * can't (another mod may call from inside any hook, a command's own included).
 */
const EXTERNAL: Via = 'outside'

const docketAnswer = async (
  $: EngineInterface,
  e: { id: string; choices?: string[]; text?: string; from: string; asCorrection?: boolean },
  door: Door = 'mods',
  marks: readonly string[] = [],
): Promise<DocketResult> => {
  const found = await itemFor($, e.id, door)

  if (typeof found === 'string') {
    return refusal(found)
  }

  if (isTask(found)) {
    return refusal(`${found.id} is a task: say it is done, or cannot be, with finish.`)
  }

  // As in the pane: Claude may have built on its guess, so the person sees
  // what it went with before an answer goes as a correction.
  if (found.status === 'assumed' && e.asCorrection !== true) {
    return refusal(
      `${found.id} is one Claude moved on from: it went ahead with "${oneLine(found.assumption, 200)}" and may have built on it. Show the person, and send it again with asCorrection: true if they mean it as a correction.`,
    )
  }

  const choices = Array.isArray(e.choices) ? e.choices.filter(one => typeof one === 'string') : []
  const unknown = choices.find(one => !found.options.includes(one))

  if (unknown !== undefined) {
    return refusal(`${found.id} has no option "${oneLine(unknown, 80)}".`)
  }

  if (new Set(choices).size > 1 && !found.isMulti) {
    return refusal(`${found.id} takes one option.`)
  }

  const text = typeof e.text === 'string' ? e.text.trim() : ''

  if (text.length > ANSWER_LENGTH) {
    return refusal(`An answer is at most ${ANSWER_LENGTH} characters.`)
  }

  // As the pane sends it: the options in the order Claude listed them, then the words.
  const reply = [...found.options.filter(one => choices.includes(one)), text].filter(Boolean).join('; ')

  if (reply === '') {
    return refusal('An answer needs an option or some words.')
  }

  const done = await respondTo($, found, reply, EXTERNAL, { name: fromOf(e.from), marks })

  return done.isBlank
    ? refusal('An answer needs an option or some words.')
    : done.isGone
      ? refusal(await goneText($, found.id))
      : { isAccepted: true, outcome: done.isHeld ? 'held' : 'sent' }
}

const docketDiscuss = async (
  $: EngineInterface,
  e: { id: string; from: string },
  door: Door = 'mods',
  marks: readonly string[] = [],
): Promise<DocketResult> => {
  const found = await itemFor($, e.id, door)

  if (typeof found === 'string') {
    return refusal(found)
  }

  await discussQuestion($, found, EXTERNAL, { name: fromOf(e.from), marks })

  return { isAccepted: true, outcome: 'discussing' }
}

const docketFinish = async (
  $: EngineInterface,
  e: { id: string; isDone: boolean; note?: string; from: string },
  door: Door = 'mods',
  marks: readonly string[] = [],
): Promise<DocketResult> => {
  const found = await itemFor($, e.id, door)

  if (typeof found === 'string') {
    return refusal(found)
  }

  if (!isTask(found)) {
    return refusal(`${found.id} is a question: answer it with answer.`)
  }

  const note = typeof e.note === 'string' ? e.note : ''
  const origin: Origin = { name: fromOf(e.from), marks }
  const isSent = e.isDone === true
    ? await finishTask($, found, note, EXTERNAL, origin)
    : await refuseTask($, found, note, EXTERNAL, origin)

  return isSent ? { isAccepted: true, outcome: 'sent' } : refusal(await goneText($, found.id))
}

const docketDefer = async (
  $: EngineInterface,
  e: { id: string; isDeferred: boolean; from: string },
  door: Door = 'mods',
  marks: readonly string[] = [],
): Promise<DocketResult> => {
  const found = await itemFor($, e.id, door)

  if (typeof found === 'string') {
    return refusal(found)
  }

  if (found.status !== 'open') {
    return refusal(`${found.id} is one Claude moved on from: answer it, or leave it.`)
  }

  const isDeferred = e.isDeferred === true
  const isSet = await deferQuestion($, found, isDeferred, EXTERNAL, { name: fromOf(e.from), marks })

  return isSet
    ? { isAccepted: true, outcome: isDeferred ? 'deferred' : 'returned' }
    : refusal(`${found.id} no longer waits for an answer.`)
}

/**
 * Keeps what Claude went with on a question it moved on from: the person
 * accepts the guess. The question leaves the queue everywhere, and Claude is
 * told in a line that its guess stands. Only for a moved-on question.
 */
const docketKeep = async (
  $: EngineInterface,
  e: { id: string; from: string },
  door: Door = 'mods',
  marks: readonly string[] = [],
): Promise<DocketResult> => {
  const found = await itemFor($, e.id, door)

  if (typeof found === 'string') {
    return refusal(found)
  }

  if (isTask(found) || found.status !== 'assumed') {
    return refusal(`${found.id} isn't one Claude moved on from, so there is no guess to keep.`)
  }

  const [taken] = await inTurn(() => takeQuestions($, [found.id], one => one.status === 'assumed'))

  if (taken === undefined) {
    return refusal(await goneText($, found.id))
  }

  const origin: Origin = { name: fromOf(e.from), marks }
  await remember($, taken, 'settled', `${markOf(origin)}Kept what Claude went with (in ${origin.name})`)
  await post($, {
    text: `[CC-Docket] ${markOf(origin)}${taken.id} ("${oneLine(taken.text, 120)}"): the person keeps what you went with, "${oneLine(taken.assumption, 200)}" (in ${origin.name}). Nothing to change.`,
    back: [],
    kept: {},
  }, EXTERNAL)

  return { isAccepted: true, outcome: 'cleared' }
}

const docketSend = async (
  $: EngineInterface,
  e: { group: string; from: string },
  door: Door = 'mods',
): Promise<DocketResult> => {
  if (door === 'mods' && !(await read($, opensToMods))) {
    return refusal(SHUT)
  }

  const title = typeof e.group === 'string' ? e.group : ''
  const isThere = (await readQuestions($)).some(one => one.status === 'open' && one.group === title)

  if (!isThere) {
    return refusal(`There is no group "${oneLine(title, 80)}" waiting.`)
  }

  const sent = await settleGroup($, title, true, EXTERNAL)

  return sent === 0
    ? refusal(`Nothing in the group "${oneLine(title, 80)}" is answered yet.`)
    : { isAccepted: true, outcome: 'sent' }
}

// ---------------------------------------------------------------------------
// The person's CC-Docket server: where the queue can be seen and answered from
// elsewhere, a phone or another app. Off until the person sets an address and a key
// in the plugin's settings and turns it on. Then the session connects, sends
// its queue at each change, and holds one request open for answers, each of
// which goes through the same code as a press, marked with where it came
// from. The session stays the source of truth: the server holds a copy.
// ---------------------------------------------------------------------------

type ServerConfig = { url: string; key: string }

/** Read from the plugin's settings at each load; a change there reloads the mod. */
let serverConfig: ServerConfig | undefined
/** Counts each start: a loop from an earlier one sees it moved on, and stops. */
let serverRun = 0
/** The start that is connecting or connected now, or 0 when no link is up. */
let liveRun = 0
/** Whether the link stopped on something trying again can't help, as a refused key. */
let isServerHalted = false
/** Whether a session ended in this process: a resume or a clear then goes on without a fresh start. */
let hasSessionEnded = false
let serverTarget = ''
/** The session owner's name, as the server gave it on connecting; empty when it gives none. */
let serverOwner = ''
/** Responses being applied now, so that a second read of the server can't apply one twice. */
const serverApplying = new Set<string>()

const SERVER_API = 1
/**
 * The fingerprint of the message formats this code was written against: the
 * server's own, from the copy of its types. Typed as that copy's, so copying
 * the types again without updating this fails the type check.
 */
const SERVER_FORMATS: typeof FORMATS = '46e2f51781efa3c3'
/** What the server's formats were found to be against this code's, said by `/docket server`; empty when they match. */
let formatsNote = ''
/** How long the server is asked to hold the request; its own limit is 90 s. */
const SERVER_WAIT = 60
const SERVER_BACKOFF = [2000, 5000, 15000, 30000, 60000]
const SERVER_TITLE = 500
const SERVER_TEXT = 20000

/**
 * Why a server address can't be used, or nothing when it can. The key and
 * every question travel to it, so it is https, or plain http only to this
 * computer, where nothing crosses a network.
 */
export const addressProblemOf = (url: string): string | undefined => {
  const parts = /^(https?):\/\/(\[[^\]\s]+\]|[^\s/:?#\[\]]+)(:\d{1,5})?(\/\S*)?$/i.exec(url)

  if (parts === null) {
    return 'Give the server\'s address: `/docket server connect https://docket.example.com`.'
  }

  const scheme = (parts[1] ?? '').toLowerCase()
  const host = (parts[2] ?? '').toLowerCase()
  const isThisComputer = host === 'localhost' || host === '[::1]' || /^127(\.\d{1,3}){3}$/.test(host)

  return scheme === 'https' || isThisComputer
    ? undefined
    : `${oneLine(url, 200)} is plain http: the key and your questions would cross the network unencrypted. Use an https address, or http only to this computer (localhost).`
}

const configOf = (options: Record<string, unknown>): ServerConfig | undefined => {
  const url = typeof options.serverUrl === 'string' ? options.serverUrl.trim().replace(/\/+$/, '') : ''
  const key = typeof options.serverKey === 'string' ? options.serverKey.trim() : ''

  return /^https?:\/\/\S+$/.test(url) && key !== '' ? { url, key } : undefined
}

/** The server takes no control characters, nor characters that reorder text: they are dropped, and lengths capped. */
const forServer = <T,>(value: T, max = SERVER_TEXT): T => cleanForServer(value, max) as T

const cleanForServer = (value: unknown, max: number): unknown => {
  if (typeof value === 'string') {
    return value
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
      .slice(0, max)
  }

  if (Array.isArray(value)) {
    return value.map(one => cleanForServer(one, max))
  }

  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).filter(([, one]) => one !== undefined).map(([key, one]) => [key, cleanForServer(one, max)]),
    )
  }

  return value
}

/**
 * One item as the server keeps it. `content` is what an answer depends on: a
 * change there counts the item's revision up, so an answer made against the
 * old text is held for the person. `meta` is everything else.
 */
export const serverItemOf = (item: DocketItem): ItemIn => ({
  id: item.id,
  kind: item.kind,
  title: forServer(oneLine(item.title, SERVER_TITLE), SERVER_TITLE) || item.id,
  status: item.status,
  // Fields left undefined are dropped on the way: what goes is plain JSON.
  content: forServer({ context: item.context, options: item.options, isMulti: item.isMulti, steps: item.steps, check: item.check }) as ItemIn['content'],
  meta: forServer({
    priority: item.priority,
    ifUnanswered: item.ifUnanswered,
    blocks: item.blocks,
    group: item.group,
    heldAnswer: item.heldAnswer,
    askedAt: item.askedAt,
    assumption: item.assumption,
    isDeferred: item.isDeferred,
    recommend: item.recommend,
    because: item.because,
    askedBy: item.askedBy,
  }) as ItemIn['meta'],
})

const setServerStatus = async ($: EngineInterface, state: ServerStatus['state'], detail = ''): Promise<void> => {
  await update($, serverStatus, () => ({ state, detail }))
}

/** This computer's name once found: it doesn't change within a session. */
let knownMachine: string | undefined

/** One program's first line of output, or nothing if it can't be run or says nothing. */
const firstLineOf = async ($: EngineInterface, argv: string[]): Promise<string | undefined> => {
  try {
    const ran = await $.process.run(argv, { timeoutMs: 5000 })
    const line = ran.exitCode === 0 ? oneLine(ran.stdout.split(/\r?\n/)[0] ?? '', 200) : ''

    return line === '' ? undefined : line
  } catch {
    return undefined
  }
}

/**
 * This computer's name, for the server to tell machines apart and for the
 * label of a sign-in. Windows sets COMPUTERNAME, and some shells HOSTNAME;
 * macOS sets neither, so there it is asked of the system (`scutil`, the name
 * in System Settings), then of `hostname`. The system's own name (`Darwin`,
 * `Linux`) is the last resort: two computers would share it. Asked only for
 * the server link and signing in, both off unless turned on.
 */
const machineName = async ($: EngineInterface): Promise<string> => {
  if (knownMachine !== undefined) {
    return knownMachine
  }

  const fromEnvironment = oneLine((await $.env.get('COMPUTERNAME')) ?? (await $.env.get('HOSTNAME')) ?? '', 200)

  if (fromEnvironment !== '') {
    knownMachine = fromEnvironment

    return knownMachine
  }

  const sysname = await $.session.machine().then(one => one.sysname, () => '')
  knownMachine =
    (sysname === 'Darwin' ? await firstLineOf($, ['scutil', '--get', 'ComputerName']) : undefined) ??
    (sysname === 'Windows_NT' ? undefined : await firstLineOf($, ['hostname'])) ??
    (sysname || 'this computer')

  return knownMachine
}

/** One call to the server. A refusal by the network or a policy rejects; any HTTP answer resolves. */
const askServer = async (
  $: EngineInterface,
  config: ServerConfig,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown,
  timeoutMs = 20000,
): Promise<{ status: number; json: Record<string, unknown> }> => {
  const answer = await $.http.fetch(`${config.url}${path}`, {
    method,
    headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    timeoutMs,
    // The key goes to the address set, and nowhere a redirect would send it.
    redirect: 'manual',
  })
  let json: Record<string, unknown> = {}

  try {
    const parsed: unknown = JSON.parse(answer.text)
    json = typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {}
  } catch {
    // Not JSON: the status says enough.
  }

  return { status: answer.status, json }
}

/** Why a call failed, in words for the status line. */
const failureOf = (status: number, json: Record<string, unknown>): string => {
  const detail = typeof json.detail === 'string' ? json.detail : ''

  return status === 401
    ? 'The server refused the key. Check the key in the plugin settings.'
    : status >= 300 && status < 400
      ? `The server answered ${status}, sending CC-Docket elsewhere, which it doesn't follow. Set the address it moved to.`
      : `The server answered ${status}${detail === '' ? '' : `: ${oneLine(detail, 200)}`}.`
}

class ServerStop extends Error {}

/** The most items one send may carry (`QueueIn.items`, `maxItems`). */
const SERVER_ITEMS = 500

/** The fields a 422 says the server doesn't know (`extra_forbidden`), by name. */
const unknownFieldsOf = (json: Record<string, unknown>): string[] =>
  (Array.isArray(json.detail) ? json.detail : [])
    .filter((one): one is { type: string; loc: unknown[] } =>
      typeof one === 'object' && one !== null && (one as { type?: unknown }).type === 'extra_forbidden' && Array.isArray((one as { loc?: unknown }).loc))
    .map(one => String(one.loc[one.loc.length - 1]))

/**
 * The name Eponine titles notifications about CC-Docket's items with. A server
 * keeps it per person and tool; one older than the field refuses it, and is
 * asked again without it (see connectToServer).
 */
const SERVICE_NAME = 'Docket'

/**
 * Why the server refused a session's details, as words. A server older than
 * this CC-Docket refuses a field it doesn't know (`extra_forbidden`), and no
 * retry changes that, so the link stops and says so.
 */
export const refusalOf = (json: Record<string, unknown>): string => {
  const unknown = unknownFieldsOf(json)

  return unknown.length > 0
    ? `The server doesn't know ${unknown.map(name => `\`${oneLine(name, 40)}\``).join(', ')}: it is older than this CC-Docket. Update Eponine, then /docket server on.`
    : 'The server refused this session\'s details (422). Update Eponine, then /docket server on.'
}

/** Introduces the session, and answers the id the server gives it; empty when the link was turned off first and nothing was sent. */
const connectToServer = async ($: EngineInterface, config: ServerConfig, isCurrent: () => boolean): Promise<string> => {
  const cwd = await $.session.cwd()
  const machine = await machineName($)
  // Two roots: `repoRoot` the literal git top level (a linked worktree's own
  // folder), `project` the project by the shared rule (that worktree's main
  // repository, else a beads folder). The server keys projects by `project`.
  const mainRoot = (await $.session.repo())?.root ?? null
  const topLevel = await topLevelFrom(() => $.vcs.detect({ path: cwd }), mainRoot)
  const project = await projectRootFrom(mainRoot, cwd, folder => holdsBeads(folder, path => $.fs.exists(path)))
  const connect: ConnectIn = {
    api: SERVER_API,
    tool: 'cc-docket',
    session: await $.session.id(),
    name: forServer(oneLine(folderOf(cwd), 200)),
    cwd: forServer(oneLine(cwd, 1024)),
    root: forServer(oneLine(await $.session.root(), 1024)),
    repoRoot: topLevel === null ? null : forServer(oneLine(topLevel, 1024)),
    project: project === null ? null : forServer(oneLine(project, 1024)),
    machine: forServer(oneLine(machine, 200)),
    service: { name: SERVICE_NAME },
  }

  if (!isCurrent()) {
    return ''
  }

  let { status, json } = await askServer($, config, 'POST', '/v1/targets', connect)

  // A server older than the service name refuses it, and only it: ask again
  // without it, since the name is a courtesy and the link works without it.
  // Any other unknown field still stops the link below.
  if (status === 422 && isCurrent() && unknownFieldsOf(json).join() === 'service') {
    const { service: _unused, ...withoutService } = connect
    ;({ status, json } = await askServer($, config, 'POST', '/v1/targets', withoutService))
  }

  if (status === 401) {
    throw new ServerStop(failureOf(status, json))
  }

  if (status === 422) {
    throw new ServerStop(refusalOf(json))
  }

  if (status !== 200 || typeof json.target !== 'string') {
    throw new Error(failureOf(status, json))
  }

  // Who the session acts for, when the server says: an answer from anyone
  // else is named as theirs.
  serverOwner = typeof json.person === 'string' ? oneLine(json.person, 40) : ''
  lastDevicesAt = undefined
  await followDevicesAt($, config, json.devicesAt)

  if (!SERVER_ID.test(json.target)) {
    throw new ServerStop('The server gave this session an id CC-Docket cannot use. Check the server address.')
  }

  await claimTarget($, json.target, connect.session)

  return json.target
}

/** Which session each id a server gave belongs to, for every session on this computer. */
const SERVER_TARGETS_KEY = 'server:targets'
const SERVER_TARGETS = 1000

/**
 * Holds the server to one id per session. A signed answer names the session it
 * is for by this id alone, so a server that gave two sessions the same one
 * could pass an answer meant for the first off on the second, where `q1` is
 * another question. A session that resumes has the id it had, and may.
 */
const claimTarget = async ($: EngineInterface, target: string, session: string): Promise<void> => {
  const ownerIn = (value: unknown): unknown => {
    const record = asDeviceRecord(value)

    return Object.hasOwn(record, target) ? record[target] : undefined
  }
  let owner = ownerIn(await $.store.get(SERVER_TARGETS_KEY))

  if (owner === undefined) {
    await changeStored($, SERVER_TARGETS_KEY, value => {
      owner = ownerIn(value) ?? session

      return Object.fromEntries([...Object.entries(asDeviceRecord(value)).filter(([one]) => one !== target), [target, owner]].slice(-SERVER_TARGETS))
    })
  }

  if (owner !== session) {
    throw new ServerStop("The server gave this session an id that belongs to another session on this computer. An answer signed for that session could then be taken for this one, so the link is off. A server that works as it should doesn't do this.")
  }
}

/** One run of the link to the server: what belongs to it alone, so an earlier run can't touch a later one's. */
type Link = {
  config: ServerConfig
  /** The id the server gave this session; empty until connected, and again when the server forgets it. */
  target: string
  /** The queue's revision as last sent, or -1: while it isn't the present one, there is something to send. */
  sent: number
  /** The send under way: the next waits for it, so an older queue can't land after a newer one. */
  sending: Promise<unknown>
  isCurrent: () => boolean
}

/** Sends the queue as it stands. Answers the server's status, or 0 when the link was turned off and nothing was sent. */
const sendQueueToServer = ($: EngineInterface, link: Link): Promise<number> => {
  const send = async (): Promise<number> => {
    // Noted before the queue is read: a change during the send is then seen
    // as one not sent yet.
    const revision = docketRevision
    // The server takes at most 500 at once; a queue longer than that sends its first 500.
    const items = docketItemsOf(await readQuestions($), await read($, drafts)).map(serverItemOf).slice(0, SERVER_ITEMS)

    // Turned off meanwhile: nothing more is sent, from the moment it is.
    if (!link.isCurrent() || link.target === '') {
      return 0
    }

    const { status, json } = await askServer($, link.config, 'PUT', `/v1/targets/${link.target}/items`, { items })

    if (status !== 200 && status !== 404) {
      throw new Error(failureOf(status, json))
    }

    if (status === 200) {
      link.sent = revision
    }

    return status
  }
  const sending = link.sending.then(send, send)
  link.sending = sending.catch(() => undefined)

  return sending
}

/**
 * What a response said, in a line, for Claude when it can't be applied. A
 * task's outcome or a deferral carries no words of its own, only what was
 * pressed, so that is said instead.
 */
const saidIn = (response: ServerResponse): string => {
  const { choices, text, isDone, isDeferred } = response.body
  const pressed =
    isDone === true ? 'Done'
    : isDone === false ? "Can't do this"
    : isDeferred === true ? 'Answer later'
    : isDeferred === false ? 'Bring it back'
    : ''

  return capped(oneLine([pressed, ...(choices ?? []), text ?? ''].filter(Boolean).join('; '), Infinity), ANSWER_LENGTH)
}

type ServerResponse = {
  id: string
  item: string
  action: string
  client: string
  asCorrection: boolean
  /** `isDone` and `isDeferred` are absent unless the person pressed one of them. */
  body: { choices?: string[]; text?: string; isDone?: boolean; isDeferred?: boolean; group?: string }
  /**
   * A signed answer's parts, each present when the server sent one, whatever
   * its shape: a part that is there but malformed must refuse the answer, not
   * pass it as unsigned.
   */
  signed?: string
  signature?: { key: string; value: string }
  signerKey?: string
  /** Who answered, as the server names them, on a shared project; absent when it names no one. */
  person?: string
  /** For a signed answer: whether its device is the person's own, as settled when they trusted it. */
  isOwnDevice?: boolean
}

/** An id the server gave, fit to put in a path or a prompt: letters, digits, `-` and `_`. */
const SERVER_ID = /^[A-Za-z0-9_-]{1,100}$/

export const asServerResponse = (value: unknown): ServerResponse | undefined => {
  if (typeof value !== 'object' || value === null) {
    return undefined
  }

  // Read field by field, as the server describes them, but trusting none.
  const { id, item, action, client, asCorrection, body, signed, signature, signerKey, person } = value as Partial<Record<keyof ServerMessage, unknown>>

  if (typeof id !== 'string' || !SERVER_ID.test(id) || typeof item !== 'string' || typeof action !== 'string') {
    return undefined
  }

  const given = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}

  return {
    id,
    // Shown to Claude: one line, and no longer than any id CC-Docket gives.
    item: oneLine(item, 40),
    action,
    client: typeof client === 'string' ? client : 'the server',
    asCorrection: asCorrection === true,
    body: {
      choices: Array.isArray(given.choices) ? given.choices.filter((one): one is string => typeof one === 'string') : [],
      text: typeof given.text === 'string' ? given.text : '',
      ...(typeof given.isDone === 'boolean' ? { isDone: given.isDone } : {}),
      ...(typeof given.isDeferred === 'boolean' ? { isDeferred: given.isDeferred } : {}),
      group: typeof given.group === 'string' ? given.group : '',
    },
    ...(signed === undefined || signed === null ? {} : { signed: typeof signed === 'string' ? signed : '' }),
    ...(signature === undefined || signature === null ? {} : { signature: signatureOf(signature) }),
    ...(signerKey === undefined || signerKey === null ? {} : { signerKey: typeof signerKey === 'string' ? signerKey : '' }),
    ...(typeof person === 'string' && oneLine(person, 40) !== '' ? { person: oneLine(person, 40) } : {}),
  }
}

const signatureOf = (value: unknown): { key: string; value: string } => {
  const given = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}

  return {
    key: typeof given.key === 'string' ? given.key : '',
    value: typeof given.value === 'string' ? given.value : '',
  }
}

// ---------------------------------------------------------------------------
// Signed answers. A device the person answers on (the docket page, a phone
// app) holds a P-256 key of its own and signs each answer; the server relays
// the signed text untouched. The session trusts a device's key on first use,
// once the person approves its fingerprint here, and then acts only on what
// that key signed, for this session and this item, once. So a server, or
// anyone holding a client key, can't put words in the person's mouth. An
// answer with no signature at all is taken, marked "unsigned", as the person
// chose: a server can always strip a signature, and the mark says so.
// ---------------------------------------------------------------------------

/** The devices this computer trusts, by fingerprint, in the store every session reads and only CC-Docket writes. */
const DEVICES_KEY = 'devices'

/** Devices the person turned away ("Not mine"), by fingerprint: not offered again, their answers refused. */
const DEVICES_REFUSED_KEY = 'devices:refused'

const readRefused = async ($: EngineInterface): Promise<string[]> => {
  try {
    const kept = await $.store.get(DEVICES_REFUSED_KEY)

    return Array.isArray(kept) ? kept.filter((one): one is string => typeof one === 'string' && FINGERPRINT.test(one)).slice(-200) : []
  } catch {
    return []
  }
}

/**
 * Trusted devices the person chose to keep though the server stopped listing
 * them, by fingerprint: not asked about again.
 */
const DEVICES_KEPT_KEY = 'devices:kept'

const readKept = async ($: EngineInterface): Promise<string[]> => {
  try {
    const kept = await $.store.get(DEVICES_KEPT_KEY)

    return Array.isArray(kept) ? kept.filter((one): one is string => typeof one === 'string' && FINGERPRINT.test(one)).slice(-200) : []
  } catch {
    return []
  }
}

/** Keeps trusting a device the server no longer lists, and stops asking about it. */
const keepDevice = async ($: EngineInterface, fingerprint: string): Promise<string> => {
  if ((await readDevices($))[fingerprint] === undefined) {
    return `No trusted device has the fingerprint ${oneLine(fingerprint, 30)}.`
  }

  await changeStored($, DEVICES_KEPT_KEY, value => [...asFingerprints(value).filter(one => one !== fingerprint), fingerprint])
  await update($, unlistedDevices, list => list.filter(one => one !== fingerprint))

  return `${fingerprint} stays trusted. You won't be asked about it again.`
}

/** The server's devicesAt last seen on this link: the device list is read again when it rises. */
let lastDevicesAt: number | undefined

/**
 * Offers to trust the devices the server lists for this person (theirs, and
 * those of people their projects are shared with), as they register, before
 * any answers. Trust is still the person's: a listed device is only offered,
 * its key checked against its fingerprint first. A device that leaves the
 * list, revoked, stops being offered unless an answer of its waits.
 */
const readServerDevices = async ($: EngineInterface, config: ServerConfig): Promise<boolean> => {
  const { status, json } = await askServer($, config, 'GET', '/v1/devices')

  if (status !== 200 || !Array.isArray(json.devices)) {
    return false
  }

  const trusted = await readDevices($)
  const refused = await readRefused($)
  const listed: string[] = []
  // Each listed device's name, as the server now gives it.
  const labels = new Map<string, string>()

  for (const raw of json.devices.slice(0, 200)) {
    const one = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
    const fingerprint = typeof one.fingerprint === 'string' ? one.fingerprint : ''
    const signerKey = typeof one.signerKey === 'string' ? one.signerKey : ''
    const key = fromBase64Url(signerKey)

    if (!FINGERPRINT.test(fingerprint) || key?.length !== 65 || key[0] !== 4 || fingerprintOf(key) !== fingerprint) {
      continue
    }

    listed.push(fingerprint)
    const label = oneLine(typeof one.label === 'string' ? one.label : '', 40)

    if (label !== '') {
      labels.set(fingerprint, label)
    }

    if (trusted[fingerprint] === undefined && !refused.includes(fingerprint)) {
      await notePendingDevice($, fingerprint, signerKey, label, typeof one.person === 'string' ? one.person : '')
    }
  }

  await update($, pendingDevices, list =>
    list
      .filter(one => one.waiting > 0 || listed.includes(one.fingerprint))
      .map(one => ({ ...one, client: labels.get(one.fingerprint) ?? one.client })),
  )

  // A device's name is only shown, never trusted: the server's current one is
  // taken for trusted devices too. Their key and person stay as trusted.
  const renamed = [...labels].filter(([fingerprint, label]) => trusted[fingerprint] !== undefined && trusted[fingerprint].client !== label)

  if (renamed.length > 0) {
    await changeStored($, DEVICES_KEY, value => {
      const record = asDeviceRecord(value)

      for (const [fingerprint, label] of renamed) {
        const device = record[fingerprint]

        if (typeof device === 'object' && device !== null) {
          record[fingerprint] = { ...(device as Record<string, unknown>), client: label }
        }
      }

      return record
    }).catch(() => undefined)
  }

  // A trusted device the server stopped listing: revoked, or no longer shared.
  // Untrusting is the person's choice, never the server's: it is only asked.
  const kept = await readKept($)
  const unlisted = Object.keys(trusted).filter(fingerprint => !listed.includes(fingerprint) && !kept.includes(fingerprint))
  await update($, unlistedDevices, () => unlisted)

  return true
}

/** Reads the device list again when the server says it changed since this link last read it. */
const followDevicesAt = async ($: EngineInterface, config: ServerConfig, devicesAt: unknown): Promise<void> => {
  if (typeof devicesAt !== 'number' || (lastDevicesAt !== undefined && devicesAt <= lastDevicesAt)) {
    return
  }

  // Remembered only once the list was read: a failed read is tried again at the next answer.
  if (await readServerDevices($, config).catch(() => false)) {
    lastDevicesAt = devicesAt
  }
}

/** A trusted device. `isOwn`: the person's own, settled when they trusted it; absent on ones trusted before that was kept. */
type TrustedDevice = { key: string; client: string; person: string; isOwn?: boolean; trustedAt: number }

const FINGERPRINT = /^[0-9A-F]{4}(-[0-9A-F]{4}){4}$/

const fromBase64Url = (text: string): Uint8Array | undefined => {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) {
    return undefined
  }

  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4))

    return Uint8Array.from(binary, char => char.charCodeAt(0))
  } catch {
    return undefined
  }
}

/** A key's fingerprint as the server and the device show it: the first 80 bits of its SHA-256, in five groups of four. */
export const fingerprintOf = (key: Uint8Array): string => {
  const hex = [...sha256(key).slice(0, 10)].map(byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase()

  return (hex.match(/.{4}/g) ?? []).join('-')
}

/** The trusted devices, from the store; throws when it can't be read, so a write never follows a failed read. */
const readDevicesStrict = async ($: EngineInterface): Promise<Record<string, TrustedDevice>> => {
  const kept = await $.store.get(DEVICES_KEY)

  if (typeof kept !== 'object' || kept === null) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(kept as Record<string, unknown>).flatMap(([fingerprint, value]) => {
      const one = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}

      return FINGERPRINT.test(fingerprint) && typeof one.key === 'string'
        ? [[fingerprint, {
            key: one.key,
            client: typeof one.client === 'string' ? one.client : '',
            person: typeof one.person === 'string' ? one.person : '',
            ...(typeof one.isOwn === 'boolean' ? { isOwn: one.isOwn } : {}),
            trustedAt: Number(one.trustedAt) || 0,
          }]]
        : []
    }),
  )
}

/** The trusted devices, for reading only: none when the store can't be read, which trusts nothing. */
const readDevices = async ($: EngineInterface): Promise<Record<string, TrustedDevice>> => {
  try {
    return await readDevicesStrict($)
  } catch {
    return {}
  }
}

/** Shows a device that signed an answer here, for the person to trust or not. */
const notePendingDevice = async ($: EngineInterface, fingerprint: string, key: string, client: string, person: string): Promise<void> => {
  const now = await $.clock.now()
  await update($, pendingDevices, list => {
    if (list.some(one => one.fingerprint === fingerprint)) {
      return list
    }

    const next = [...list, { fingerprint, key, client: oneLine(client, 40), person: oneLine(person, 40), waiting: 0, seenAt: now }]
    // A long list keeps its newest, but never drops one whose answer waits.
    const spare = next.filter(one => one.waiting === 0)
    const dropped = new Set(spare.slice(0, Math.max(0, spare.length - PENDING_DEVICES)).map(one => one.fingerprint))

    return next.filter(one => !dropped.has(one.fingerprint))
  })
}

/** How many devices waiting to be trusted are kept, beyond those with an answer waiting. */
const PENDING_DEVICES = 50

/**
 * Changes a value in the store every session shares, by a versioned read and
 * write, tried again if another session wrote in between. A read that fails
 * throws, so nothing is written over what couldn't be read.
 */
const changeStored = async ($: EngineInterface, key: string, change: (value: unknown) => unknown): Promise<void> => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const held = (await $.store.get(key, { isVersioned: true })) as { value: unknown; version: number }
    const { isSet } = await $.store.set(key, change(held.value), { ifVersion: held.version })

    if (isSet) {
      return
    }
  }

  throw new Error(`Another session kept changing ${key}; nothing was written.`)
}

const asDeviceRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? { ...(value as Record<string, unknown>) } : {}

const asFingerprints = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string' && FINGERPRINT.test(one)) : []

/**
 * Answers waiting here for their device to be trusted, by response id. Not
 * applied and not reported but as waiting: the server offers them again when
 * this session connects anew, and they wait again.
 */
const heldForTrust = new Map<string, { response: ServerResponse; fingerprint: string }>()
/** At most this many wait here. The oldest makes way: the server still has it, and offers it again. */
const HELD_FOR_TRUST = 200

const holdForTrust = (id: string, held: { response: ServerResponse; fingerprint: string }): void => {
  heldForTrust.set(id, held)

  for (const oldest of [...heldForTrust.keys()].slice(0, Math.max(0, heldForTrust.size - HELD_FOR_TRUST))) {
    heldForTrust.delete(oldest)
  }
}

const countHeld = async ($: EngineInterface): Promise<void> => {
  const counts = new Map<string, number>()
  heldForTrust.forEach(one => counts.set(one.fingerprint, (counts.get(one.fingerprint) ?? 0) + 1))
  await update($, pendingDevices, list => list.map(one => ({ ...one, waiting: counts.get(one.fingerprint) ?? 0 })))
}

/**
 * Settles the answers a device's trust decided: applied, now the device is
 * trusted, or refused, when the person turned it away. Says how many went
 * each way. One that can't be settled now (the link down, the server not
 * answering, a failure here) goes back to waiting, and is settled on a later
 * look.
 */
const releaseHeld = async ($: EngineInterface, fingerprint: string, isTrusted: boolean): Promise<{ applied: number; refused: number }> => {
  const config = serverConfig
  const target = serverTarget
  const mine = [...heldForTrust.entries()].filter(([, one]) => one.fingerprint === fingerprint)

  const settled = { applied: 0, refused: 0 }

  // With the link down, they stay waiting, and are settled on a later look.
  if (config === undefined || target === '' || mine.length === 0) {
    return settled
  }

  for (const [id, held] of mine) {
    // Another read of the server is handling it: left to that one.
    if (serverApplying.has(id)) {
      continue
    }

    heldForTrust.delete(id)
    serverApplying.add(id)

    try {
      if ((await read($, serverSeen)).includes(id)) {
        continue
      }

      if (isTrusted) {
        // Withdrawn on the page meanwhile? Saying it still waits answers how it
        // stands. Applied only on a plain "still open": anything else, or no
        // answer at all, and it isn't applied now.
        const asked = await askServer($, config, 'POST', `/v1/targets/${target}/responses/${id}/outcome`, {
          accepted: false,
          waiting: 'trust',
        } satisfies OutcomeIn).catch(() => undefined)

        // The server no longer has it, or not this session: nothing to settle.
        // Known again after a new connection, it is offered again.
        if (asked?.status === 404) {
          continue
        }

        if (asked === undefined || asked.status !== 200) {
          heldForTrust.set(id, held)
          continue
        }

        if (asked.json.state !== 'pending' && asked.json.state !== 'delivered') {
          await keepOutcome($, id, { accepted: false, reason: 'It was withdrawn before it was applied.' })
          continue
        }
      }

      const became = await applyOnce($, config, target, held.response, isTrusted ? undefined : `The person didn't trust the device that signed it, ${fingerprint}, so it was not applied.`)

      if (became !== 'held') {
        settled[became] += 1
      }
    } catch {
      // Not settled: it waits again, for a later look.
      if (!(await read($, serverSeen).catch(() => [] as string[])).includes(id)) {
        heldForTrust.set(id, held)
      }
    } finally {
      serverApplying.delete(id)
    }
  }

  await countHeld($).catch(() => undefined)

  return settled
}

/**
 * Settles held answers whose device was trusted or turned away since, here
 * or in another session: run at each read of the server and each minute.
 */
const recheckHeld = async ($: EngineInterface): Promise<void> => {
  if (heldForTrust.size === 0) {
    return
  }

  const trusted = await readDevices($)
  const refused = await readRefused($)
  const prints = new Set([...heldForTrust.values()].map(one => one.fingerprint))

  for (const fingerprint of prints) {
    if (trusted[fingerprint] !== undefined) {
      await releaseHeld($, fingerprint, true)
    } else if (refused.includes(fingerprint)) {
      await releaseHeld($, fingerprint, false)
    }
  }
}

/** A device, for a person to recognise: whose it is, where it answered from. */
const deviceName = (device: { client: string; person: string }): string =>
  [device.person, device.client || 'a device'].filter(Boolean).join(' · ')

/** Trusts a waiting device on this computer, for every session. Answers what became of it, in words. */
const trustDevice = async ($: EngineInterface, fingerprint: string): Promise<string> => {
  const waiting = (await read($, pendingDevices)).find(one => one.fingerprint === fingerprint)

  if (waiting === undefined) {
    return `No device is waiting with the fingerprint ${oneLine(fingerprint, 30)}. \`/docket devices\` lists them.`
  }

  // Whether it is the person's own device is settled now, as they trust it,
  // by the name shown to them, never later by a name the server gives.
  const isOwn = waiting.person === '' || waiting.person === serverOwner
  const trustedAt = await $.clock.now()
  await changeStored($, DEVICES_KEY, value => ({
    ...asDeviceRecord(value),
    [fingerprint]: { key: waiting.key, client: waiting.client, person: waiting.person, isOwn, trustedAt },
  }))
  await changeStored($, DEVICES_REFUSED_KEY, value => asFingerprints(value).filter(one => one !== fingerprint))
  await update($, pendingDevices, list => list.filter(one => one.fingerprint !== fingerprint))
  const { applied, refused } = await releaseHeld($, fingerprint, true)

  return `Trusted ${fingerprint} (${deviceName(waiting)}) on this computer.${
    applied === 0 ? '' : ` ${applied === 1 ? 'Its answer that was waiting has' : `Its ${applied} answers that were waiting have`} gone to Claude.`
  }${
    refused === 0 ? '' : ` ${refused === 1 ? 'An answer that was waiting was' : `${refused} answers that were waiting were`} not applied; the server has the reason.`
  }`
}

/** Lets a device go: no longer trusted, and no longer waiting. */
const forgetDevice = async ($: EngineInterface, fingerprint: string): Promise<string> => {
  const wasTrusted = (await readDevicesStrict($))[fingerprint] !== undefined
  const wasWaiting = (await read($, pendingDevices)).some(one => one.fingerprint === fingerprint)
  const refused = asFingerprints(await $.store.get(DEVICES_REFUSED_KEY))

  // Already turned away: forgotten, so it may ask again.
  if (!wasWaiting && !wasTrusted && refused.includes(fingerprint)) {
    await changeStored($, DEVICES_REFUSED_KEY, value => asFingerprints(value).filter(one => one !== fingerprint))

    return `${fingerprint} is no longer turned away. It may ask to be trusted again.`
  }

  // Turned away while it waited: remembered, so it isn't offered again.
  if (wasWaiting && !wasTrusted) {
    await changeStored($, DEVICES_REFUSED_KEY, value => [...asFingerprints(value).filter(one => one !== fingerprint), fingerprint])
  }

  if (wasTrusted) {
    await changeStored($, DEVICES_KEY, value => {
      const record = asDeviceRecord(value)
      delete record[fingerprint]

      return record
    })
    await update($, unlistedDevices, list => list.filter(one => one !== fingerprint))
  }

  await update($, pendingDevices, list => list.filter(one => one.fingerprint !== fingerprint))
  const { refused: turnedAway } = await releaseHeld($, fingerprint, false)

  return wasTrusted || wasWaiting
    ? `${fingerprint} is ${wasTrusted ? 'no longer trusted. Its next answer waits for you to trust it again.' : 'turned away: its answers are refused, and it isn\'t offered again.'}${turnedAway === 0 ? '' : ` ${turnedAway === 1 ? 'Its waiting answer was' : `Its ${turnedAway} waiting answers were`} refused.`}`
    : `No device has the fingerprint ${oneLine(fingerprint, 30)}.`
}

/** " · 2 answers wait", for a device not yet trusted; nothing when none do. */
const waitingNote = (waiting: number): string =>
  waiting === 0 ? '' : ` · ${waiting === 1 ? '1 answer waits' : `${waiting} answers wait`}`

/** The trusted and waiting devices, as text for `/docket devices`. */
const devicesSummary = async ($: EngineInterface): Promise<string> => {
  const trusted = Object.entries(await readDevices($))
  const waiting = await read($, pendingDevices)
  const unlisted = await read($, unlistedDevices)
  const lines = [
    `**Devices that sign answers.** Trusted on this computer: ${trusted.length === 0 ? 'none' : ''}`,
    ...trusted.map(([fingerprint, one]) => `- ${fingerprint} · ${deviceName(one)}`),
    `Waiting for you: ${waiting.length === 0 ? 'none' : ''}`,
    ...waiting.map(one => `- ${one.fingerprint} · ${deviceName(one)}${waitingNote(one.waiting)}`),
    ...(unlisted.length === 0
      ? []
      : [
          'Trusted, but your server no longer lists them (revoked, or no longer shared): `/docket device forget <fingerprint>` untrusts one, `/docket device keep <fingerprint>` keeps it.',
          ...unlisted.map(fingerprint => {
            const device = trusted.find(([one]) => one === fingerprint)?.[1]

            return `- ${fingerprint} · ${device === undefined ? 'a device' : deviceName(device)}`
          }),
        ]),
    '',
    'Compare a fingerprint with the one the device shows (on the Eponine page, under Keys) before you trust it: `/docket device trust XXXX-XXXX-XXXX-XXXX-XXXX`. `/docket device forget <fingerprint>` lets one go.',
  ]

  return lines.join('\n')
}

/**
 * Drops waiting devices another session has since trusted or turned away,
 * and settles any answers of theirs held here.
 */
const pruneDevices = async ($: EngineInterface): Promise<void> => {
  const waiting = await read($, pendingDevices)

  if (waiting.length > 0) {
    const devices = await readDevices($)
    const refused = await readRefused($)
    const isSettled = (fingerprint: string) => devices[fingerprint] !== undefined || refused.includes(fingerprint)

    if (waiting.some(one => isSettled(one.fingerprint))) {
      await update($, pendingDevices, list => list.filter(one => !isSettled(one.fingerprint)))
    }
  }

  await recheckHeld($)
}

/** Nonces of signed answers being applied now, so two reads can't both take one. */
const noncesInFlight = new Set<string>()

/** Records a signed answer's nonce as taken, once it has been applied or refused. */
const keepNonce = async ($: EngineInterface, nonce: string | undefined): Promise<void> => {
  if (nonce === undefined) {
    return
  }

  await update($, serverNonces, kept => [...kept.filter(one => one !== nonce), nonce].slice(-SERVER_NONCES), { lasts: 'transcript' })
  // And for the other sessions, so none of them takes it either. The answer
  // is already applied: a store that can't be written must not undo that.
  await changeStored($, SERVER_NONCES_KEY, value => [...asStrings(value).filter(one => one !== nonce), nonce].slice(-SERVER_NONCES)).catch(() => undefined)
  noncesInFlight.delete(nonce)
}

/** The nonces of signed answers taken by any session on this computer. */
const SERVER_NONCES_KEY = 'server:nonces'

const asStrings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string') : []

/** How many signed answers' nonces a session remembers. */
const SERVER_NONCES = 2000

type Checked = { response: ServerResponse; isSigned: boolean; nonce?: string } | { refuse: string } | { hold: string }

/**
 * Whether a response from the server may be acted on, and what it says: for a
 * signed one, the fields its signature covers, never the outer ones. Checks,
 * in order: the parts are all there and well formed; the key is the one the
 * signature names; that key is trusted here; the signature holds over the
 * text; it was signed for this session and this item; and its nonce is new.
 */
const checkSigned = async ($: EngineInterface, response: ServerResponse, target: string): Promise<Checked> => {
  const { signed, signature, signerKey } = response

  if (signature === undefined) {
    return signed === undefined && signerKey === undefined
      ? { response, isSigned: false }
      : { refuse: 'It carries part of a signature but no signature, so it was not applied.' }
  }

  const key = fromBase64Url(signerKey ?? '')
  const value = fromBase64Url(signature.value)

  if (signed === undefined || key?.length !== 65 || key[0] !== 4 || value?.length !== 64 || !FINGERPRINT.test(signature.key)) {
    return { refuse: 'Its signature is incomplete or malformed, so it was not applied.' }
  }

  const fingerprint = fingerprintOf(key)

  if (fingerprint !== signature.key) {
    return { refuse: `Its signature names the device ${signature.key}, but the key it carries is ${fingerprint}, so it was not applied.` }
  }

  if ((await readRefused($)).includes(fingerprint)) {
    return { refuse: `It was signed by a device the person turned away, ${fingerprint}, so it was not applied.` }
  }

  const trusted = (await readDevices($))[fingerprint]

  // A device not trusted yet: its answer waits here, unapplied, until the
  // person trusts the device or turns it away. Nothing is spent.
  if (trusted === undefined) {
    await notePendingDevice($, fingerprint, signerKey ?? '', response.client, response.person ?? '')

    return { hold: fingerprint }
  }

  if (trusted.key !== signerKey) {
    return { refuse: `Its key isn't the one trusted for ${fingerprint}, so it was not applied.` }
  }

  if (!verifyP256(value, new TextEncoder().encode(signed), key)) {
    return { refuse: 'Its signature does not hold over what it says, so it was not applied.' }
  }

  let fields: Record<string, unknown>

  try {
    const parsed: unknown = JSON.parse(signed)
    fields = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch {
    return { refuse: 'Its signed text is not readable, so it was not applied.' }
  }

  if (fields.target !== target) {
    return { refuse: 'It was signed for another session, so it was not applied.' }
  }

  if (typeof fields.item !== 'string' || oneLine(fields.item, 40) !== response.item) {
    return { refuse: 'It was signed for another item, so it was not applied.' }
  }

  const nonce = fields.nonce

  if (typeof nonce !== 'string' || nonce === '' || nonce.length > 200) {
    return { refuse: 'Its signed text has no nonce, so it was not applied.' }
  }

  if (
    noncesInFlight.has(nonce) ||
    (await read($, serverNonces)).includes(nonce) ||
    asStrings(await $.store.get(SERVER_NONCES_KEY)).includes(nonce)
  ) {
    return { refuse: 'It was signed and taken before: the same signed answer is not applied twice.' }
  }

  if (typeof fields.action !== 'string') {
    return { refuse: 'Its signed text says no action, so it was not applied.' }
  }

  // Taken while it is applied; recorded for good once it has been, so a
  // failure here lets the same answer be tried again rather than refused.
  noncesInFlight.add(nonce)

  return {
    isSigned: true,
    nonce,
    response: {
      id: response.id,
      item: response.item,
      action: fields.action,
      // What it answered from, as signed; never the server's label.
      client: typeof fields.client === 'string' ? fields.client : 'a device',
      // Who answered isn't signed: it is the person the device was trusted
      // as, never the label the server puts beside the answer; and whether
      // it is the person's own was settled when they trusted it.
      ...(trusted.person === '' ? {} : { person: trusted.person }),
      isOwnDevice: trusted.isOwn ?? (trusted.person === '' || trusted.person === serverOwner),
      asCorrection: fields.asCorrection === true,
      body: {
        choices: Array.isArray(fields.choices) ? fields.choices.filter((one): one is string => typeof one === 'string') : [],
        text: typeof fields.text === 'string' ? fields.text : '',
        ...(typeof fields.isDone === 'boolean' ? { isDone: fields.isDone } : {}),
        ...(typeof fields.isDeferred === 'boolean' ? { isDeferred: fields.isDeferred } : {}),
        group: typeof fields.group === 'string' ? fields.group : '',
      },
    },
  }
}

/**
 * Applies one response from the server as a press in the pane would, and says
 * what became of it. One that came too late, its item already answered or
 * closed, is told to Claude with what it said, as well as to the person:
 * nothing is dropped silently. Any other refusal, as an answer to a question
 * Claude moved on from, goes back to the server alone, which holds it for the
 * person to review: the person, not this link, decides whether Claude hears it.
 */
const applyFromServer = async ($: EngineInterface, response: ServerResponse, isSigned: boolean): Promise<DocketResult> => {
  // An answer from someone other than the session's owner says who; one
  // without a signature is taken, as the person chose, and says so.
  // The marks travel apart from the names and the words, each held to its own
  // length, so none of those can crowd a mark out: see `withOrigin`.
  const from = fromOf(response.client)
  const isOwn = response.isOwnDevice ?? (response.person === undefined || response.person === serverOwner)
  const by = response.person !== undefined && !isOwn ? `by ${response.person}` : ''
  const marks = [isSigned ? '' : 'unsigned', by].filter(Boolean)
  const mark = markOf({ name: from, marks })
  const body = response.body

  if (response.action === 'followup') {
    await post($, {
      text: `[CC-Docket] ${mark}A follow-up from ${from} about ${response.item}, which is no longer queued. The person reviewed it and sends it anyway: "${saidIn(response)}". Weigh it against what you have done.`,
      back: [],
      kept: {},
    }, EXTERNAL)

    return { isAccepted: true, outcome: 'sent' }
  }

  const result =
    response.action === 'answer'
      ? await docketAnswer($, { id: response.item, choices: body.choices, text: body.text, from, asCorrection: response.asCorrection }, 'server', marks)
      : response.action === 'finish'
        ? await docketFinish($, { id: response.item, isDone: body.isDone === true, note: body.text, from }, 'server', marks)
        : response.action === 'defer'
          ? await docketDefer($, { id: response.item, isDeferred: body.isDeferred === true, from }, 'server', marks)
          : response.action === 'discuss'
            ? await docketDiscuss($, { id: response.item, from }, 'server', marks)
            : response.action === 'send'
              ? await docketSend($, { group: body.group ?? '', from }, 'server')
              : response.action === 'keep'
                ? await docketKeep($, { id: response.item, from }, 'server', marks)
                : refusal(`This version of CC-Docket doesn't know "${oneLine(response.action, 40)}".`)
  // Looked at once it has been refused: it may have gone while this was applied.
  const wasGone =
    !result.isAccepted &&
    !(await readQuestions($)).some(one => one.id === response.item) &&
    (await read($, history)).some(one => one.id === response.item)

  if (!result.isAccepted && wasGone && saidIn(response) !== '') {
    await post($, {
      text: `[CC-Docket] ${mark}An answer to ${response.item} from ${from} came too late and was not applied: ${result.reason} It said: "${saidIn(response)}". The person is told too. Check whether it changes anything.`,
      back: [],
      kept: {},
    }, EXTERNAL)
  }

  return result
}

/** Lets a refusal go once the server has it: the person may send that response on, under the same id. */
const forgetOutcome = async ($: EngineInterface, id: string): Promise<void> => {
  await update($, serverOutcomes, list => list.filter(one => one.id !== id), { lasts: 'transcript' })
  await update($, serverSeen, ids => ids.filter(one => one !== id), { lasts: 'transcript' })
}

/** Keeps what became of a response, so that one offered again is answered as it was the first time. */
const keepOutcome = async ($: EngineInterface, id: string, outcome: OutcomeIn): Promise<void> => {
  const detail = oneLine(outcome.accepted ? outcome.outcome : outcome.reason, 300)
  await update($, serverOutcomes, list => [...list.filter(one => one.id !== id), { id, isAccepted: outcome.accepted, detail }].slice(-200), { lasts: 'transcript' })
  await update($, serverSeen, ids => [...ids.filter(one => one !== id), id].slice(-200), { lasts: 'transcript' })
}

/** What became of a response already handled here, or nothing for a new one. */
const keptOutcome = async ($: EngineInterface, id: string): Promise<OutcomeIn | undefined> => {
  const kept = (await read($, serverOutcomes)).find(one => one.id === id)

  if (kept !== undefined) {
    return kept.isAccepted ? { accepted: true, outcome: kept.detail } : { accepted: false, reason: kept.detail }
  }

  // Handled before outcomes were kept (0.7.5 and earlier): only that it was is known.
  return (await read($, serverSeen)).includes(id) ? { accepted: true, outcome: 'sent' } : undefined
}

/**
 * Applies one response, unless it was before, and reports what became of it.
 * The one way an answer from the server is settled, whether it came just now
 * or waited for its device to be trusted. `refusing` refuses it unread, for
 * that reason. The caller marks it as being applied.
 *
 * A report that doesn't arrive is not made up for here: the server offers the
 * response again, and is then told the same thing.
 */
const applyOnce = async (
  $: EngineInterface,
  config: ServerConfig,
  target: string,
  response: ServerResponse,
  refusing?: string,
): Promise<'applied' | 'refused' | 'held'> => {
  let outcome = await keptOutcome($, response.id)

  // Refused before, and sent on by the person all the same: a new decision of
  // theirs, though it comes under the id it had.
  if (outcome?.accepted === false && response.action === 'followup') {
    outcome = undefined
  }

  if (outcome === undefined) {
    let nonce: string | undefined

    try {
      const checked: Checked = refusing === undefined ? await checkSigned($, response, target) : { refuse: refusing }

      if ('hold' in checked) {
        holdForTrust(response.id, { response, fingerprint: checked.hold })

        return 'held'
      }

      nonce = 'nonce' in checked ? checked.nonce : undefined
      const result = 'refuse' in checked ? refusal(checked.refuse) : await applyFromServer($, checked.response, checked.isSigned)
      outcome = result.isAccepted
        ? { accepted: true, outcome: result.outcome }
        : { accepted: false, reason: forServer(oneLine(result.reason, 2000)) }
      await keepNonce($, nonce)
      nonce = undefined
      await keepOutcome($, response.id, outcome)
    } finally {
      // Not applied after all: its nonce is free, so it can be tried again.
      if (nonce !== undefined) {
        noncesInFlight.delete(nonce)
      }
    }
  }

  const told = await askServer($, config, 'POST', `/v1/targets/${target}/responses/${response.id}/outcome`, outcome).catch(() => undefined)

  // Withdrawn on the page just before this report: Claude already has it, so
  // Claude is told, and the two agree again.
  if (outcome.accepted && told?.status === 200 && told.json.state === 'dismissed') {
    await post($, {
      text: `[CC-Docket] The person withdrew their answer to ${response.item} on the page just as it reached you. Set it aside unless they give it again.`,
      back: [],
      kept: {},
    }, EXTERNAL)
  }

  // It has the refusal, and won't offer this again unless the person does.
  if (!outcome.accepted && told?.status === 200) {
    await forgetOutcome($, response.id)
  }

  return outcome.accepted ? 'applied' : 'refused'
}

/** Takes what the server holds for this session, applies each once, and reports each outcome. */
const takeFromServer = async ($: EngineInterface, link: Link): Promise<number> => {
  const { config, target, isCurrent } = link
  const { status, json } = await askServer($, config, 'GET', `/v1/targets/${target}/responses?wait=${SERVER_WAIT}`, undefined, (SERVER_WAIT + 15) * 1000)

  // Turned off, or started again, while the request was open: what it brought
  // is left on the server, which offers it again to the run that is current.
  if (!isCurrent()) {
    return status
  }

  if (status === 404) {
    return status
  }

  if (status !== 200) {
    throw status === 401 ? new ServerStop(failureOf(status, json)) : new Error(failureOf(status, json))
  }

  await followDevicesAt($, config, json.devicesAt)
  await pruneDevices($).catch(() => undefined)
  const given = Array.isArray(json.responses) ? json.responses : []

  for (const raw of given) {
    const response = asServerResponse(raw)

    if (response === undefined || !isCurrent()) {
      continue
    }

    // Offered again after a lost report: applied once, reported again. Taken
    // as seen before it is applied, so no other read can apply it as well.
    if (serverApplying.has(response.id)) {
      continue
    }

    // Waiting here for its device to be trusted: offered again, still waiting.
    if (heldForTrust.has(response.id)) {
      continue
    }

    serverApplying.add(response.id)

    try {
      if ((await applyOnce($, config, target, response)) === 'held') {
        await countHeld($)
        // The server keeps it open, shows the person why, and offers it
        // again only when this session connects anew.
        const waiting: OutcomeIn = {
          accepted: false,
          waiting: 'trust',
          reason: forServer(`Waiting for you to trust the device that signed it, ${heldForTrust.get(response.id)?.fingerprint ?? ''}, in Claude Code.`),
        }
        await askServer($, config, 'POST', `/v1/targets/${target}/responses/${response.id}/outcome`, waiting).catch(() => undefined)
      }
    } finally {
      serverApplying.delete(response.id)
    }
  }

  return status
}

/**
 * The session's link to the server for as long as it stays on: connect, send
 * the queue, then take answers as they come, sending the queue again at each
 * change. A failure waits a little longer each time and tries again; a refused
 * key stops it, since trying again can't help.
 */
const runServer = async ($: EngineInterface, run: number): Promise<void> => {
  const config = serverConfig
  let failures = 0
  // How many times running the server has said it doesn't know this session.
  let forgotten = 0
  const isCurrent = () => run === serverRun

  if (config === undefined) {
    return
  }

  const link: Link = { config, target: '', sent: -1, sending: Promise.resolve(), isCurrent }
  // Set in both places, and only by the run that is current: what acts
  // outside this loop (trusting a device, turning the link off) reads the one
  // above.
  const setTarget = (target: string): void => {
    link.target = target
    serverTarget = target
  }
  // Forgotten once, as after the server restarts, the session connects anew at
  // once. Again and again, it waits longer each time.
  const connectAnew = async (): Promise<void> => {
    setTarget('')

    if (forgotten > 0) {
      await $.clock.sleep(SERVER_BACKOFF[Math.min(forgotten, SERVER_BACKOFF.length) - 1] ?? 60000)
    }

    forgotten += 1
  }

  // The queue goes out at each change, a moment after it settles, until what
  // the server has is what there is: a change during a send is another send,
  // and one that fails is tried again, a little later each time.
  const pushing = (async () => {
    let misses = 0

    while (isCurrent()) {
      if (link.target === '' || link.sent === docketRevision) {
        await nextChange(undefined)
      }

      await $.clock.sleep(misses === 0 ? 200 : SERVER_BACKOFF[Math.min(misses, SERVER_BACKOFF.length) - 1] ?? 60000)

      if (!isCurrent() || link.target === '' || link.sent === docketRevision) {
        misses = 0
        continue
      }

      const status = await sendQueueToServer($, link).catch(() => undefined)
      misses = status === 200 ? 0 : misses + 1
    }
  })()

  while (isCurrent()) {
    try {
      if (link.target === '') {
        await setServerStatus($, 'connecting', config.url)
        const target = await connectToServer($, config, isCurrent)

        if (!isCurrent()) {
          // Turned off while it connected, and not on again since: the server
          // is told this session is not there after all.
          if (liveRun === 0 && target !== '') {
            await askServer($, config, 'POST', `/v1/targets/${target}/end`).catch(() => undefined)
          }

          break
        }

        setTarget(target)
        const note = await formatsNoteOf($, config)

        if (!isCurrent()) {
          break
        }

        formatsNote = note
        const status = await sendQueueToServer($, link)

        if (!isCurrent()) {
          break
        }

        if (status === 404) {
          await connectAnew()
          continue
        }

        await setServerStatus($, 'on', config.url)
      }

      const status = await takeFromServer($, link)

      if (!isCurrent()) {
        break
      }

      if (status === 404) {
        await connectAnew()
        continue
      }

      failures = 0
      forgotten = 0
    } catch (error) {
      if (!isCurrent()) {
        break
      }

      const message = error instanceof Error ? error.message : String(error)

      if (error instanceof ServerStop) {
        isServerHalted = true
        serverRun += 1
        serverTarget = ''
        await setServerStatus($, 'error', message).catch(() => undefined)
        break
      }

      setTarget('')
      try {
        await setServerStatus($, 'error', `${oneLine(message, 200)} Trying again.`)
        await $.clock.sleep(SERVER_BACKOFF[Math.min(failures, SERVER_BACKOFF.length - 1)] ?? 60000)
      } catch {
        // The engine is gone (a reload or the session's end): so is this run.
        break
      }
      failures += 1
    }
  }

  if (liveRun === run) {
    liveRun = 0
  }

  wakeDocket()
  await pushing.catch(() => undefined)
}

/** Starts the link if it is set up and on; stops any earlier one. */
// ---------------------------------------------------------------------------
// Leaving a project out. The link is on or off for every session on the
// computer; a project can be left out of it, by its root under the shared
// rule (else the session's folder). Its sessions then never connect or send
// their queue. The list is kept in the store, so every session of that
// project follows, including ones already running, within a minute.
// ---------------------------------------------------------------------------

const SERVER_LEFT_OUT_KEY = 'server:leftOut'

/** Whether this session's project was left out when last looked at; undefined before the first look. */
let serverLeftOut: boolean | undefined

/** This session's project for leaving it out: its root by the shared rule, else its folder. */
const projectHere = async ($: EngineInterface): Promise<{ root: string; isProject: boolean }> => {
  const cwd = await $.session.cwd()
  const mainRoot = (await $.session.repo())?.root ?? null
  const project = await projectRootFrom(mainRoot, cwd, folder => holdsBeads(folder, path => $.fs.exists(path)))

  return project === null ? { root: normalizeRoot(cwd), isProject: false } : { root: project, isProject: true }
}

/** Roots are compared without case on Windows and macOS, as the shared rule says. */
const isSameRoot = (one: string, other: string, isCaseless: boolean): boolean =>
  isCaseless ? one.toLowerCase() === other.toLowerCase() : one === other

const isCaselessHere = async ($: EngineInterface, root: string): Promise<boolean> =>
  /^([A-Za-z]:|\\\\)/.test(root) || (await $.session.machine()).sysname === 'Darwin'

/** The left-out roots. Throws when the store can't be read: an unread list must never read as "none left out". */
const readLeftOut = async ($: EngineInterface): Promise<string[]> => asRoots(await $.store.get(SERVER_LEFT_OUT_KEY))

const asRoots = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string').slice(0, 500) : []

/** Whether this session's project is left out of the server. */
const isLeftOutHere = async ($: EngineInterface): Promise<boolean> => {
  const { root } = await projectHere($)
  const isCaseless = await isCaselessHere($, root)

  return (await readLeftOut($)).some(one => isSameRoot(one, root, isCaseless))
}

/** Leaves this session's project out, or brings it back. Answers what was done, in words. */
const setLeftOutHere = async ($: EngineInterface, isOut: boolean): Promise<string> => {
  const { root, isProject } = await projectHere($)
  const isCaseless = await isCaselessHere($, root)
  const what = isProject ? `the project **${root}**` : `the folder **${root}** (it is in no git repository or beads project)`
  await changeStored($, SERVER_LEFT_OUT_KEY, value => {
    const others = asRoots(value).filter(one => !isSameRoot(one, root, isCaseless))

    return isOut ? [...others, root] : others
  })
  serverLeftOut = isOut

  if (isOut) {
    await stopServer($, true)
    await setServerStatus($, 'off', 'left out')

    return `Left out: ${what}. Its sessions don't connect to the server or send their queue; the other sessions on this computer still do. \`/docket server on here\` brings it back.`
  }

  if (await read($, usesServer)) {
    await startServer($)
  }

  return `Brought back: ${what}. Its sessions use the server again${(await read($, usesServer)) ? '' : ' once it is on (`/docket server on`)'}.`
}

/** Follows a change made in another session of this project: stops or starts the link. */
const followLeftOut = async ($: EngineInterface): Promise<void> => {
  const isOut = await isLeftOutHere($)

  if (serverLeftOut === undefined || isOut === serverLeftOut) {
    serverLeftOut = isOut

    return
  }

  serverLeftOut = isOut

  if (await read($, usesServer)) {
    await (isOut ? stopServer($, true) : startServer($))
  }
}

/**
 * Starts the link if it should be on and nothing holds it up. A session that
 * ends in this process and goes on as another, by a resume or a clear, took
 * the link down with it and has no start of its own; and a start that failed
 * before the link was up is tried again here. A refused key is not.
 */
const keepServerUp = async ($: EngineInterface): Promise<void> => {
  if (serverConfig !== undefined && liveRun === 0 && !isServerHalted && serverLeftOut !== true && (await read($, usesServer))) {
    await startServer($)
  }
}

const startServer = async ($: EngineInterface): Promise<void> => {
  serverRun += 1
  const run = serverRun
  liveRun = run
  isServerHalted = false

  try {
    if (await mayStartServer($, run)) {
      void runServer($, run).catch(() => undefined)

      return
    }
  } catch (error) {
    if (liveRun === run) {
      liveRun = 0
    }

    throw error
  }

  // Not started, and no later start under way.
  if (liveRun === run) {
    liveRun = 0
  }
}

/** Whether this start may go ahead. When it may not, the status says why. */
const mayStartServer = async ($: EngineInterface, run: number): Promise<boolean> => {
  serverTarget = ''

  if (serverConfig === undefined || !(await read($, usesServer))) {
    await setServerStatus($, 'off', serverConfig === undefined ? 'not set up' : '')

    return false
  }

  const problem = addressProblemOf(serverConfig.url)

  if (problem !== undefined) {
    isServerHalted = true
    await setServerStatus($, 'error', problem)

    return false
  }

  // A project left out never connects. If that can't be told, nothing is
  // sent: the person may have left this project out.
  try {
    serverLeftOut = await isLeftOutHere($)
  } catch {
    await setServerStatus($, 'error', "CC-Docket couldn't tell whether this project is left out, so it sends nothing.")

    return false
  }

  if (serverLeftOut) {
    await setServerStatus($, 'off', 'left out')

    return false
  }

  // Started again while those reads waited: the later start runs, not this one.
  return run === serverRun
}

const stopServer = async ($: EngineInterface, isEnding: boolean): Promise<void> => {
  const config = serverConfig
  const target = serverTarget
  serverRun += 1
  liveRun = 0
  serverTarget = ''
  wakeDocket()

  if (isEnding && config !== undefined && target !== '') {
    await askServer($, config, 'POST', `/v1/targets/${target}/end`).catch(() => undefined)
  }

  await setServerStatus($, 'off', '')
}

const saveServer = async ($: EngineInterface, isOn: boolean): Promise<void> => {
  await update($, usesServer, () => isOn, { lasts: 'transcript' })
  await saveSetting($, SERVER_KEY, isOn)

  if (isOn) {
    await startServer($)
  } else {
    await stopServer($, true)
  }
}

// ---------------------------------------------------------------------------
// Signing in to a server by device code: `/docket server connect <address>`.
// The server gives a short code; the person enters it on the server's page
// and approves; the server then hands this machine a session key. A mod can't
// write its own secret setting, so CC-Docket has Claude Code's own command
// store it (`claude plugin configure`), the key passed on standard input. If
// that fails, the pane shows the key for the person to paste, and nowhere
// else: never in a command's reply, never in a message to Claude.
// ---------------------------------------------------------------------------

/** How Claude Code knows this plugin, for `claude plugin configure`. */
const PLUGIN_ID = 'cc-docket@cc-docket'
let signInRun = 0
/**
 * A key the server issued that CC-Docket couldn't store, held here for the
 * pane to show until the person has pasted it. Not in `$.state`, where any
 * installed plugin may read any value: here only this module can, and a
 * reload forgets it.
 */
let keyToPaste = ''

/** A call to the server before there is a key: sign-in only. */
const askServerOpen = async (
  $: EngineInterface,
  url: string,
  path: string,
  body: DeviceStartIn | DeviceTokenIn,
): Promise<{ status: number; json: Record<string, unknown> }> => {
  const answer = await $.http.fetch(`${url}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    timeoutMs: 20000,
    // A key the server hands back comes from the address given, not a redirect.
    redirect: 'manual',
  })
  let json: Record<string, unknown> = {}

  try {
    const parsed: unknown = JSON.parse(answer.text)
    json = typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {}
  } catch {
    // Not JSON: the status says enough.
  }

  return { status: answer.status, json }
}

const setSignIn = async ($: EngineInterface, change: Partial<SignIn>): Promise<void> => {
  await update($, signIn, was => ({ ...was, ...change }))
}

/** Starts a sign-in, and answers what the person should do, or why it couldn't start. */
const startSignIn = async ($: EngineInterface, url: string): Promise<string> => {
  const run = (signInRun += 1)
  const machine = await machineName($)
  const label = forServer(oneLine(`Claude Code on ${machine}`, 200))
  keyToPaste = ''

  let started: Record<string, unknown>

  try {
    const { status, json } = await askServerOpen($, url, '/v1/device', { label })

    if (status !== 200) {
      await setSignIn($, { state: 'failed', url, detail: failureOf(status, json) })

      return `Couldn't start signing in: ${failureOf(status, json)}`
    }

    started = json
  } catch (error) {
    const message = oneLine(error instanceof Error ? error.message : String(error), 200)
    await setSignIn($, { state: 'failed', url, detail: message })

    return `Couldn't reach ${url}: ${message}`
  }

  const { deviceCode, userCode, verificationUri, expiresIn, interval } = started

  if (typeof deviceCode !== 'string' || typeof userCode !== 'string' || typeof verificationUri !== 'string') {
    await setSignIn($, { state: 'failed', url, detail: 'The server answered something CC-Docket does not understand.' })

    return 'The server answered something CC-Docket does not understand.'
  }

  await setSignIn($, { state: 'waiting', userCode: oneLine(userCode, 20), verificationUri: oneLine(verificationUri, 300), url, detail: '' })
  // The device code stays here, in this closure, and goes only to the server.
  void pollSignIn($, run, url, deviceCode, Number(interval) || 5, Number(expiresIn) || 600)

  return `To sign this computer in to ${url.replace(/^https?:\/\//, '')}: open ${oneLine(verificationUri, 300)} and enter the code **${oneLine(userCode, 20)}**. CC-Docket waits for you to approve it there, and then stores the key itself.`
}

const pollSignIn = async (
  $: EngineInterface,
  run: number,
  url: string,
  deviceCode: string,
  interval: number,
  expiresIn: number,
): Promise<void> => {
  const until = (await $.clock.now()) + expiresIn * 1000

  while (run === signInRun && (await $.clock.now()) < until) {
    await $.clock.sleep(Math.max(1, interval) * 1000)

    if (run !== signInRun) {
      return
    }

    try {
      const { status, json } = await askServerOpen($, url, '/v1/device/token', { deviceCode })

      // Cancelled, or another sign-in started, while that request was open.
      if (run !== signInRun) {
        return
      }

      if (status !== 200) {
        await setSignIn($, { state: 'failed', detail: failureOf(status, json) })

        return
      }

      if (json.status === 'approved' && typeof json.key === 'string') {
        await storeSignInKey($, run, url, json.key)

        return
      }

      if (json.status === 'denied') {
        await setSignIn($, { state: 'failed', detail: 'The request was refused on the server.' })

        return
      }

      if (json.status === 'expired') {
        await setSignIn($, { state: 'failed', detail: 'The code expired. Start again with /docket server connect.' })

        return
      }
    } catch {
      // A missed poll is tried again at the next interval.
    }
  }

  if (run === signInRun) {
    await setSignIn($, { state: 'failed', detail: 'The code expired. Start again with /docket server connect.' })
  }
}

/**
 * Claude Code's own command, as this computer may name it: a native install is
 * `claude`; an npm one on Windows is `claude.cmd`, which runs only by that name.
 */
const CLAUDE_COMMANDS = ['claude', 'claude.cmd']

/**
 * Has Claude Code store the address and the key in CC-Docket's settings, the
 * key in secure storage, by its own command with the values on standard
 * input, and only then turns the link on, for the next load. A known limit:
 * another installed plugin's `process.run` hook sees that input, key included.
 * The engine hides a request's `Authorization` from other plugins but not a
 * program's input, and offers a mod no private way to hand a secret over. If the command
 * can't be run, the key is shown in the pane alone, for the person to paste,
 * and the link is turned on when they say they have.
 *
 * On Windows it runs from the person's home folder: a program is looked for in
 * the folder it is started from before the PATH, and a project could hold a
 * `claude` of its own.
 */
const storeSignInKey = async ($: EngineInterface, run: number, url: string, key: string): Promise<void> => {
  await setSignIn($, { state: 'storing', detail: '' })
  const home = (await $.env.get('USERPROFILE')) ?? ''
  let why = ''

  for (const command of CLAUDE_COMMANDS) {
    try {
      const ran = await $.process.run([command, 'plugin', 'configure', PLUGIN_ID, '--values-stdin'], {
        stdin: JSON.stringify({ serverUrl: url, serverKey: key }),
        timeoutMs: 60000,
        ...(home === '' ? {} : { cwd: home }),
      })

      // Cancelled while it was being stored: the link isn't turned on, and no
      // later step of this sign-in is shown.
      if (run !== signInRun) {
        if (ran.exitCode === 0) {
          $.ui.toast("The sign-in was cancelled just after its key was stored. The key stays in CC-Docket's settings, and the server was not turned on.")
        }

        return
      }

      if (ran.exitCode === 0) {
        await turnServerOnLater($)
        await setSignIn($, { state: 'done', detail: '' })

        return
      }

      // It ran and refused: another name for it won't do better.
      why = oneLine(ran.stderr || ran.stdout, 200)
      break
    } catch (error) {
      // Not found by this name: try the next.
      why = oneLine(error instanceof Error ? error.message : String(error), 200)
    }
  }

  if (run !== signInRun) {
    return
  }

  keyToPaste = key
  await setSignIn($, { state: 'paste', detail: why })
}

/** On for every session, from its next load, once the address and key are in the settings. */
const turnServerOnLater = async ($: EngineInterface): Promise<void> => {
  await update($, usesServer, () => true, { lasts: 'transcript' })
  await saveSetting($, SERVER_KEY, true)
}

const cancelSignIn = async ($: EngineInterface): Promise<void> => {
  signInRun += 1
  keyToPaste = ''
  await setSignIn($, { state: 'idle', userCode: '', verificationUri: '', detail: '' })
}

/** The person says they pasted the address and key: on from the next load. */
const pastedSignIn = async ($: EngineInterface): Promise<void> => {
  await turnServerOnLater($)
  await cancelSignIn($)
}

const SERVER_SETUP =
  'Connect with `/docket server connect <address>`: you approve a code on your server\'s page, and its key goes to secure storage. Or set the address and a session key in the plugin\'s settings: `/plugin`, then CC-Docket. Never paste a key into the chat.'

/**
 * Whether the server speaks the formats this code was written against, in
 * words, or empty when it does or can't say. A difference is noted, not
 * refused: most changes add something either side can pass over.
 */
const formatsNoteOf = async ($: EngineInterface, config: ServerConfig): Promise<string> => {
  try {
    const { status, json } = await askServer($, config, 'GET', '/v1/health')

    if (status === 404) {
      return 'The server is older than this CC-Docket and says nothing of its formats; update Eponine.'
    }

    if (status !== 200 || typeof json.formats !== 'string' || json.formats === SERVER_FORMATS) {
      return ''
    }

    return `This CC-Docket's server formats (${SERVER_FORMATS}) differ from the server's (${oneLine(json.formats, 32)}); update one or the other.`
  } catch {
    return ''
  }
}

const serverSummary = async ($: EngineInterface): Promise<string> => {
  const isOn = await read($, usesServer)
  const status = await read($, serverStatus)

  if (serverConfig === undefined) {
    return `Your server is **${isOn ? 'on' : 'off'}**, and not set up. ${SERVER_SETUP}`
  }

  const host = serverConfig.url.replace(/^https?:\/\//, '')

  if (isOn && (await isLeftOutHere($).catch(() => false))) {
    const { root } = await projectHere($)

    return `Your server is **on** for this computer, but this project is left out (${root}): its sessions don't connect or send their queue. \`/docket server on here\` brings it back.`
  }

  const state =
    status.state === 'on' ? `connected to ${host}`
    : status.state === 'connecting' ? `connecting to ${host}`
    : status.state === 'error' ? `not connected: ${status.detail}`
    : `off; set up for ${host}`

  const then = !isOn
    ? '`/docket server on` connects this session.'
    : status.state === 'error'
      ? 'Nothing is sent until it connects.'
      : 'Your questions, in full, go to it, and answers given there come back here.'

  const note = isOn && status.state === 'on' && formatsNote !== '' ? ` ${formatsNote}` : ''

  const waiting = (await read($, pendingDevices)).length
  const devices = waiting === 0 ? '' : ` ${waiting === 1 ? 'A device waits' : `${waiting} devices wait`} for you to trust it before its answers are taken: \`/docket devices\`.`

  return `Your server is **${isOn ? 'on' : 'off'}**: ${state.replace(/\.$/, '')}. ${then}${note}${devices}`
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
  '- `/docket answer 2: <a note>`: option 2 with a note of your own',
  '- `/docket answer use Postgres`: answer it in your own words',
  '- `/docket answer q3 2`: answer a particular question',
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
const RELEASES = 'https://github.com/bbuehne/cc-docket/releases'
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
    `- **${question.id}** · ${stateOf(question)}${isTask(question) ? ' · for you to do' : ''}${question.group === undefined ? '' : ` · group "${question.group}"`}${held[question.id] === undefined ? '' : ' · answered, held'} · ${question.text}`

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
      problem: `${question.id} has options 1 to ${question.options.length}; ${beyond.join(', ')} is not one of them. If the number is your answer, put it in quotation marks: \`/docket answer ${question.id} "${words}"\`.`,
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
      const isTold = await finishTask($, task, rest(named), 'command')

      return andNext(isTold ? `Told Claude **${task.id}** is done.` : `Nothing was sent: ${await goneText($, task.id)}`)
    }

    if (verb === 'cant' || verb === "can't") {
      const isTold = await refuseTask($, task, rest(named), 'command')

      return andNext(isTold ? `Told Claude you cannot do **${task.id}**.` : `Nothing was sent: ${await goneText($, task.id)}`)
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

      return andNext(`Dismissed **${question.id}**.`)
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

    return sent === 0
      ? `Nothing in "${group}" has an answer yet.`
      : andNext(`Sent the group "${group}" to Claude: ${count(sent, 'answer')}.`)
  }

  return `\`/docket ${verb}\` is not a command.\n\n${HELP}`
}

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

/** How long a question that takes the top from another is guarded against a press meant for the other. */
const LEAD_GUARD_MS = 1500
/** The question at the top of the pane, since when, and whether it took the place of one still waiting. */
let leadShown = { id: '', at: 0, hasDisplaced: false }

/** What Claude reads when a tool of the mod's failed: the reason, and what to do instead. */
const failedNote = (error: unknown, instead: string): string => {
  const message = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : ''

  return `CC-Docket failed on this call${message === '' ? '' : ` (${oneLine(message, 200)})`}. ${instead} Tell the user that CC-Docket had an error.`
}

export const register: Register = (on, options) => {
  serverConfig = configOf(options)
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
        required: ['question'],
        properties: {
          question: { type: 'string', description: 'The question, one line.' },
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

  on('command.run', { command: 'docket' }, async ($, e) => {
    const word = e.args.trim().toLowerCase()
    const typedAt = await $.clock.now()
    await update($, lastActAt, () => typedAt)

    const [verb = '', value = ''] = word.split(/\s+/)

    if (verb === 'width') {
      const width = PANE_WIDTHS.find(one => one === (value === 'minimum' ? 'min' : value === 'automatic' ? 'auto' : value))

      if (width === undefined) {
        await loadTextSize($)

        return {
          text: `The pane's width in a terminal is: **${inSentence(PANE_WIDTH_NAME[await read($, paneWidth)])}**. Change it with \`/docket width auto\`, \`min\`, \`narrow\`, \`medium\` or \`wide\`. ${PANE_WIDTH_HELP}`,
        }
      }

      await savePaneWidth($, width)

      return { text: `The pane's width in a terminal is now: **${inSentence(PANE_WIDTH_NAME[width])}**. ${PANE_WIDTH_HELP}` }
    }

    if (verb === 'idle') {
      if (value !== 'shrink' && value !== 'keep') {
        await loadTextSize($)
        const isOn = await read($, shrinksIdle)

        return {
          text: `With nothing waiting, the pane in a terminal: **${isOn ? 'shrinks' : 'keeps its width'}**. Change it with \`/docket idle shrink\` or \`/docket idle keep\`. ${isOn ? SHRINKS_HELP_ON : SHRINKS_HELP_OFF}`,
        }
      }

      await saveShrinks($, value === 'shrink')

      return {
        text: `With nothing waiting, the pane in a terminal now: **${value === 'shrink' ? 'shrinks' : 'keeps its width'}**. ${value === 'shrink' ? SHRINKS_HELP_ON : SHRINKS_HELP_OFF}`,
      }
    }

    if (verb === 'server') {
      if (value === 'connect') {
        const url = (e.args.trim().split(/\s+/)[2] ?? '').replace(/\/+$/, '')

        const problem = addressProblemOf(url)

        if (problem !== undefined) {
          return { text: problem }
        }

        return { text: await startSignIn($, url) }
      }

      if (value === 'cancel') {
        await cancelSignIn($)

        return { text: 'Signing in is cancelled.' }
      }

      if (value !== 'on' && value !== 'off') {
        await loadTextSize($)
        await keepServerUp($)

        return { text: await serverSummary($) }
      }

      if ((e.args.trim().split(/\s+/)[2] ?? '').toLowerCase() === 'here') {
        try {
          return { text: await setLeftOutHere($, value === 'off') }
        } catch (error) {
          return { text: `Nothing was changed: ${oneLine(error instanceof Error ? error.message : String(error), 200)}` }
        }
      }

      if (value === 'on' && serverConfig === undefined) {
        await saveServer($, true)

        return { text: `Turned on, but nothing is set up yet. ${SERVER_SETUP}` }
      }

      await saveServer($, value === 'on')

      return { text: await serverSummary($) }
    }

    if (verb === 'devices') {
      await pruneDevices($)

      return { text: await devicesSummary($) }
    }

    if (verb === 'device') {
      // The fingerprint as typed, in upper case: it is hex.
      const fingerprint = (e.args.trim().split(/\s+/)[2] ?? '').toUpperCase()

      if ((value !== 'trust' && value !== 'forget' && value !== 'keep') || !FINGERPRINT.test(fingerprint)) {
        return { text: 'Name what to do and the device: `/docket device trust XXXX-XXXX-XXXX-XXXX-XXXX`, or `/docket device forget` or `keep` with one. `/docket devices` lists them.' }
      }

      try {
        return {
          text: value === 'trust' ? await trustDevice($, fingerprint)
            : value === 'keep' ? await keepDevice($, fingerprint)
            : await forgetDevice($, fingerprint),
        }
      } catch (error) {
        return { text: `Nothing was changed: ${oneLine(error instanceof Error ? error.message : String(error), 200)}` }
      }
    }

    if (verb === 'mods') {
      if (value !== 'on' && value !== 'off') {
        await loadTextSize($)
        const isOn = await read($, opensToMods)

        return {
          text: `Other mods reading and answering the queue: **${isOn ? 'on' : 'off'}**. Change it with \`/docket mods on\` or \`/docket mods off\`. ${isOn ? MODS_HELP_ON : MODS_HELP_OFF}`,
        }
      }

      await saveMods($, value === 'on')

      return { text: `Other mods reading and answering the queue: now **${value}**. ${value === 'on' ? MODS_HELP_ON : MODS_HELP_OFF}` }
    }

    if (verb === 'keys') {
      if (value !== 'on' && value !== 'off') {
        await loadTextSize($)

        return {
          text: `Number keys for the question at the top are: **${(await read($, hasKeys)) ? 'on' : 'off'}**. Change it with \`/docket keys on\` or \`/docket keys off\`. ${(await read($, hasKeys)) ? KEYS_HELP_ON : KEYS_HELP_OFF}`,
        }
      }

      await saveKeys($, value === 'on')

      return { text: `Number keys for the question at the top are now: **${value}**. ${value === 'on' ? KEYS_HELP_ON : KEYS_HELP_OFF}` }
    }

    if (verb === 'text') {
      const size = TEXT_SIZES.find(one => one === value)

      if (size === undefined) {
        await loadTextSize($)

        return {
          text: `The pane's text is: **${inSentence(TEXT_SIZE_NAME[await read($, textSize)])}**. Change it with \`/docket text normal\`, \`/docket text large\` or \`/docket text largest\`. ${TEXT_SIZE_HELP}`,
        }
      }

      await saveTextSize($, size)

      return { text: `The pane's text is now: **${inSentence(TEXT_SIZE_NAME[size])}**. ${TEXT_SIZE_HELP}` }
    }

    if (verb === 'asks') {
      const wanted = LEVELS.find(one => one === value)

      if (wanted === undefined) {
        const now = await read($, level)

        return {
          text: `Claude asks: **${inSentence(LEVEL_NAME[now])}**. ${LEVEL_HELP[now]} Change it with \`/docket asks sparingly\`, \`moderately\` or \`freely\`.`,
        }
      }

      const isTold = await setLevel($, wanted)

      return { text: `Claude now asks: **${inSentence(LEVEL_NAME[wanted])}**. ${LEVEL_HELP[wanted]}${isTold ? '' : ' It reaches Claude with your next prompt.'}` }
    }

    if (verb === 'tasks') {
      const way = WALKINGS.find(one => one === value)

      if (way === undefined) {
        return {
          text: `A task's steps are shown: **${inSentence(WALKING_NAME[await read($, walking)])}**. Change it with \`/docket tasks all\`, \`/docket tasks steps\` or \`/docket tasks summary\`.`,
        }
      }

      await update($, walking, () => way, { lasts: 'transcript' })

      return { text: `A task's steps are now shown: **${inSentence(WALKING_NAME[way])}**. ${WALKING_HELP[way]}` }
    }

    if (verb === 'others') {
      if (value !== 'show' && value !== 'hide') {
        return {
          text: `Other sessions are: **${(await read($, hidesOthers)) ? 'hidden' : 'shown'}** in this conversation. Change it with \`/docket others hide\` or \`/docket others show\`. Hide them when you share or record your screen: the folder names of your other sessions are then left out of the pane, the row above the prompt and \`/docket\`.`,
        }
      }

      await update($, hidesOthers, () => value === 'hide', { lasts: 'transcript' })
      await survey($)

      return {
        text:
          value === 'hide'
            ? 'Other sessions are now **hidden** in this conversation: their folder names are left out of the pane, the row above the prompt and `/docket`. This session still tells them how its own queue stands.'
            : 'Other sessions are now **shown** in this conversation.',
      }
    }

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
      const opened = await openPane($, { focus: true })

      return {
        text: opened.isPlaced
          ? 'CC-Docket pane opened where the session runs, with the keyboard in it: Esc returns to the prompt. A client that only relays the conversation does not show it: `/docket list` works there.'
          : 'No surface is drawing the CC-Docket pane. `/docket list` shows the questions as text.',
      }
    }

    // Bare, it opens the pane where one can be drawn and lists the questions
    // as text besides, since whoever typed it may be somewhere a pane is not.
    if (word === '') {
      void openPane($)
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
  on('ui.close', async ($, e, next) => {
    if (e.id === PANE && e.origin.kind === 'person') {
      isPaneShut = true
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
    isServerHalted = false
    hasSessionEnded = true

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

    if (hasSessionEnded && (e.source === 'clear' || e.source === 'resume')) {
      hasSessionEnded = false
      void markOrphans($).catch(() => undefined)
      void loadTextSize($).then(() => keepServerUp($)).catch(() => undefined)
    }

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
    const asked: Omit<Question, 'id'> = {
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
    }

    const noRoom = `${FULL} Decide this one yourself and record it with assume({ question, assumption }), or wait until some are answered.`

    if (!hasRoomFor(before, [{ ...asked, id: 'q00000' }])) {
      return { deny: noRoom }
    }

    let id = ''
    await update($, counter, n => {
      id = `q${n + 1}`

      return n + 1
    }, { lasts: 'transcript' })

    if (!(await addQuestion($, { ...asked, id }))) {
      return { deny: noRoom }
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
  }).catch(($, e, next) => ({ deny: failedNote(next.error, 'Ask it in your reply instead.') }))

  on('tool.run', { tool: TASK }, async ($, e) => {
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
    const before = await readQuestions($)

    if (before.filter(one => one.status === 'open').length >= OPEN_CAP) {
      return {
        deny: `${OPEN_CAP} things are already waiting on the user, which is the limit. Say what you need done in your reply instead.`,
      }
    }

    if (agentId !== undefined) {
      const mine = before.filter(one => one.status === 'open' && one.agentId === agentId)

      if (blocks === '') {
        return { deny: 'From a subagent, `blocks` (the work held up) is required.' }
      }

      if (mine.length >= AGENT_CAP) {
        return {
          deny: `You already have ${AGENT_CAP} things queued for the user (${mine.map(one => one.id).join(', ')}). Raise this one in your final report.`,
        }
      }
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
    }

    const noRoom = `${FULL} Say what you need done in your reply instead.`

    if (!hasRoomFor(before, [{ ...asked, id: 't00000' }])) {
      return { deny: noRoom }
    }

    let id = ''
    await update($, taskCounter, n => {
      id = `t${n + 1}`

      return n + 1
    }, { lasts: 'transcript' })

    if (!(await addQuestion($, { ...asked, id }))) {
      return { deny: noRoom }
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
    $.ui.toast(`For you to do: ${text.slice(0, 80)}`)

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
      ],
    }
  }).catch(($, e, next) => ({ deny: failedNote(next.error, 'Say what you need done in your reply instead.') }))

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
  }).catch(($, e, next) => ({ deny: failedNote(next.error, 'Say in your reply what you decided.') }))

  on('tool.run', { tool: RESOLVE }, async ($, e) => {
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

    await remember($, taken, 'settled', 'Settled in chat')
    // Its group no longer waits for it: what the person answered may go now.
    await settleGroupOf($, taken, 'press')

    return {
      result: id,
      content: [{ type: 'text', text: `Removed ${id} from the queue.` }],
    }
  }).catch(($, e, next) => ({ deny: failedNote(next.error, 'The question may still be listed; carry on.') }))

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
  }).catch(($, e, next) => ({ deny: failedNote(next.error, 'The question may stand as it was; carry on.') }))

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
  }).catch(($, e, next) => ({ deny: failedNote(next.error, 'Say in your reply what still waits on the user.') }))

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

    // A prompt another hook turns away never reaches Claude, and neither does
    // what rode with it: that goes back, to be sent another way or next time.
    const putRidersBack = async (): Promise<void> => {
      await update($, instructed, () => given, { lasts: 'transcript' })
      await update($, announced, () => wasAnnounced)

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

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      isTurnRunning = true
      const at = await $.clock.now()
      await update($, turnBeganAt, () => at)
      await update($, hasAskedThisTurn, () => false)
    }

    return next(e)
  })

  // A long turn that ends on a question in Claude's reply, with nothing
  // queued, is the stall this mod exists to prevent. Claude is told so, once.
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      isTurnRunning = false
    }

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

    // A summary made ahead of time, as while the session sits idle, compacts
    // nothing: the note is for the compaction that uses it, which comes here too.
    if (done.skip !== undefined || e.trigger === 'precompute') {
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

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Code, Input, Link, Text } = $.ui.resolve(e)
    const big = await read($, textSize)
    const z = (step: Step = 'body') => enlarged(step, big)
    // Text with its web addresses as links. Only for text drawn as text: words
    // on a button can't hold a link, so those are listed beneath it.
    const linked = (text: string) =>
      partsOf(text).map(part => (typeof part === 'string' ? part : <Link href={part.href}>{part.href}</Link>))
    const copyIt = async (text: string, surface: typeof e.surface) => {
      const done = await $.ui.copy({ text, surface }).catch(() => undefined)

      $.ui.toast(done?.isCopied === true ? 'Copied.' : "That couldn't be copied here. Select the text and copy it yourself.")
    }
    // Exactly what is copied stands beside its button, so nothing is pasted unseen.
    const copies = (text: string, id: string) =>
      copiesIn(text).map((piece, index) => (
        <Box key={`copy-row-${id}-${index}`} flexDirection="row" gap={1} paddingLeft={2}>
          <Button key={`copy-${id}-${index}`} label="Copy" onPress={press => copyIt(piece, press.surface)} />
          <Box flexGrow={1} flexShrink={1} minWidth={0}>
            <Text size={z('footnote')} wrap="wrap">{piece}</Text>
          </Box>
        </Box>
      ))
    // Several lines Claude wrote: words with their links, and what is to be copied.
    const written = (text: string, id: string) => (
      <Box key={`written-${id}`} flexDirection="column" gap={1}>
        {blocksOf(text).map((part, index) =>
          typeof part === 'string' ? (
            <Box key={`words-${id}-${index}`} flexDirection="column">
              <Text size={z()}>{linked(part)}</Text>
              {copies(part, `${id}-${index}`)}
            </Box>
          ) : (
            <Box key={`block-${id}-${index}`} flexDirection="column">
              <Code source={part.code} />
              <Box flexDirection="row">
                <Button key={`copy-${id}-block-${index}`} label="Copy" onPress={press => copyIt(part.code, press.surface)} />
              </Box>
            </Box>
          ),
        )}
      </Box>
    )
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
    const signing = await read($, signIn)
    // Each session keeps its own list of devices waiting for trust; one trusted
    // or turned away in another session is hidden here at once, not after
    // this session's next look. With none waiting the store isn't read: this
    // runs at every keystroke.
    const untrusted = await read($, pendingDevices)
    const settledDevices = untrusted.length === 0
      ? new Set<string>()
      : await readDevices($).then(
          async trusted => new Set([...Object.keys(trusted), ...(await readRefused($))]),
          () => new Set<string>(),
        )
    const waitingDevices = untrusted.filter(one => !settledDevices.has(one.fingerprint))
    const goneDevices = await read($, unlistedDevices)
    const trustedNow = goneDevices.length === 0 ? {} : await readDevices($)
    const wholeStep = await read($, openStep)
    const typed = await read($, notes)
    const asking = await read($, confirming)
    const keyed = await read($, hasKeys)
    const isOpenToMods = await read($, opensToMods)
    const wideness = await read($, paneWidth)
    const shrinking = await read($, shrinksIdle)
    const caught = await read($, catching)
    const alerting = await read($, notifying)
    const told = await read($, sharing)
    const walk = await read($, walking)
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

    if ((hero?.id ?? '') !== leadShown.id) {
      leadShown = { id: hero?.id ?? '', at: clock, hasDisplaced: unanswered.some(one => one.id === leadShown.id) }
    }

    const blockers = pinned.filter(one => one !== hero)
    const waiting = queued.filter(one => one !== hero)
    const todo = tasks.filter(one => one !== hero)
    const isTodoShown = byHand.todo ?? true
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


    // Expanding a question is what marks it seen: its "new" mark goes, and the
    // row above the prompt stops counting it as new.
    const expand = async (id: string, isOpen: boolean) => {
      await update($, expanded, () => (isOpen ? null : id))
      await update($, seen, ids => (ids.includes(id) ? ids : [...ids, id]), {
        lasts: 'transcript',
      })
    }

    // Only the ones on show when it was pressed: its label counted them.
    const clearAssumed = async () => {
      await inTurn(() => takeQuestions($, assumed.map(one => one.id), one => one.status === 'assumed'))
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
    // What is in a question's box when an option or "Send picks" is pressed
    // goes with it, as a note after the choice: "Yes; only for staging".
    // An answer to a question Claude moved on from waits here for a second
    // press: Claude may have built more on its guess, so the person sees what
    // it went with before the answer goes as a correction.
    const respondByButton = async (question: Question, answer: string) => {
      // A blocker that arrives takes the top, and its buttons and number keys
      // with it, from under a hand already on its way to the one before.
      if (
        leadShown.id === question.id &&
        leadShown.hasDisplaced &&
        (await $.clock.now()) - leadShown.at < LEAD_GUARD_MS
      ) {
        $.ui.toast(`${question.id} has only just come to the top, so that press was not sent. Press again if you meant it.`)

        return { isBlank: false, isHeld: false, isGone: false, sent: 0 }
      }

      return respond(question, answer)
    }
    const respond = async (question: Question, answer: string) => {
      if (question.status === 'assumed' && answer.trim() !== '') {
        await update($, confirming, map => ({ ...map, [question.id]: answer }))

        return { isBlank: false, isHeld: true, isGone: false, sent: 0 }
      }

      await update($, notes, map => without(map, question.id))

      return respondTo($, question, answer, 'press')
    }
    const sendCorrection = async (question: Question) => {
      const answer = asking[question.id]

      if (answer === undefined) {
        return
      }

      await update($, confirming, map => without(map, question.id))
      await update($, notes, map => without(map, question.id))
      await respondTo($, question, answer, 'press')
    }
    const keepAnswering = (question: Question) =>
      update($, confirming, map => without(map, question.id))
    const withNote = (question: Question, choice: string[]) =>
      [...choice, (typed[question.id] ?? '').trim()].filter(Boolean).join('; ')
    const dismiss = (question: Question) => dismissQuestion($, question, 'press')
    const discuss = (question: Question) => discussQuestion($, question, 'press')

    // A multi-select answer is the ticked options in the order Claude listed
    // them, with anything typed added last.
    const chosen = (question: Question): string[] =>
      question.options.filter(option =>
        (ticks[question.id] ?? []).includes(option),
      )

    const pressLevel = async (next: Level) => {
      if (!(await setLevel($, next))) {
        $.ui.toast('The new level will reach Claude with your next prompt.')
      }
    }

    const defer = (question: Question, isDeferred: boolean) =>
      deferQuestion($, question, isDeferred, 'press')

    // Has Claude look over its work for decisions it has been guessing at.
    const sweep = () => {
      void $.prompt
        .submit({
          text: checkText('pressed "Check for open questions" in the CC-Docket pane'),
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
    // A row is one line, so it leaves out the mark a card has room for.
    const marksOf = (question: Question, isCard = true): Mark[] => {
      const isAssumed = question.status === 'assumed'
      const mode = modeOf(question)

      const marks: (Mark | false)[] = [
        isAssumed && { text: 'Moved on', color: 'inactive' },
        !isAssumed && isTask(question) && { text: 'For you to do', color: 'permission' },
        !isAssumed && mode === 'blocked' && { text: 'Blocked', color: 'error' },
        !isAssumed &&
          mode === 'wait' && { text: 'Waiting on you', color: 'warning' },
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

    // What answers a question: its context, its options, a field for words of
    // the person's own, and the two ways out. The same under the hero and
    // under an opened row.
    // A task laid open: why, its steps in the way the person chose, and the
    // ways out. Nothing is answered: it is done, or it cannot be.
    const taskBody = (task: Question) => {
      const steps = stepsOf(task)
      const at = stepAtOf(task)
      const ticked = task.ticked ?? []
      const isLast = at >= steps.length - 1
      const isListed = walk === 'all' || (walk === 'summary' && task.stepAt !== undefined)
      const isWalked = walk === 'steps' && steps.length > 0

      return (
        <Box key={`body-${task.id}`} flexDirection="column" gap={1}>
          {task.context !== '' && written(task.context, task.id)}
          {isWalked && (
            <Box key={`walk-${task.id}`} flexDirection="column">
              <Text size={z()} weight="semibold">
                Step {at + 1} of {steps.length}
              </Text>
              <Text size={z()}>{linked(steps[at] ?? '')}</Text>
              {copies(steps[at] ?? '', `${task.id}-step-${at}`)}
            </Box>
          )}
          {steps.length > 0 && isListed && (
            <Box key={`steps-${task.id}`} flexDirection="column">
              {steps.map((step, index) => (
                // Two buttons to a step: the box ticks it, and its words open
                // it. A button's words are cut to one line, so the step the
                // person pressed is also drawn as text beneath, where it wraps.
                <Box key={`step-${task.id}-${index}`} flexDirection="column">
                  <Box flexDirection="row" gap={1}>
                    <Button
                      key={`tick-${task.id}-${index}`}
                      plain
                      label={`${ticked.includes(index) ? 'Untick' : 'Tick'} step ${index + 1}`}
                      onPress={() => tickStep($, task, index)}
                    >
                      {ticked.includes(index) ? '☑' : '☐'} {index + 1}.
                    </Button>
                    {/* Without a width of its own to give up, the button is as
                        wide as its words and runs out of the card. */}
                    <Box flexGrow={1} flexShrink={1} minWidth={0}>
                      <Button
                        key={`read-${task.id}-${index}`}
                        plain
                        label={`${wholeStep === `${task.id}:${index}` ? 'Fold' : 'Read all of'} step ${index + 1}`}
                        onPress={() =>
                          update($, openStep, was =>
                            was === `${task.id}:${index}` ? '' : `${task.id}:${index}`,
                          )
                        }
                      >
                        {wholeStep === `${task.id}:${index}` ? '▾' : '▸'} {step}
                      </Button>
                    </Box>
                  </Box>
                  {wholeStep === `${task.id}:${index}` && (
                    <Box paddingLeft={2}>
                      <Text size={z()} wrap="wrap">
                        {linked(step)}
                      </Text>
                    </Box>
                  )}
                  {wholeStep !== `${task.id}:${index}` &&
                    linksIn([step]).map(href => (
                      <Box key={`step-link-${task.id}-${index}-${href}`} paddingLeft={2}>
                        <Text size={z('footnote')}><Link href={href}>{href}</Link></Text>
                      </Box>
                    ))}
                  {copies(step, `${task.id}-step-${index}`)}
                </Box>
              ))}
            </Box>
          )}
          {steps.length > 0 && walk === 'summary' && task.stepAt === undefined && (
            <Button
              key={`steps-show-${task.id}`}
              label={`Show the ${count(steps.length, 'step')}`}
              onPress={() => stepTo($, task, 0)}
            />
          )}
          {task.check !== undefined && (
            <Text dimColor size={z('footnote')}>
              Claude will check: {linked(task.check)}
            </Text>
          )}
          {isWalked && (
            <Box flexDirection="row" flexWrap="wrap" gap={1}>
              {!isLast && (
                <Button
                  key={`step-next-${task.id}`}
                  label="Done, next step"
                  variant="primary"
                  onPress={() => stepTo($, task, at + 1)}
                />
              )}
              {at > 0 && (
                <Button
                  key={`step-back-${task.id}`}
                  label="Back"
                  onPress={() => stepTo($, task, at - 1)}
                />
              )}
              <Button
                key={`stuck-${task.id}`}
                label="I'm stuck on this step"
                onPress={() => stuckOn($, task, 'press')}
              />
            </Box>
          )}
          <Input
            key={`answer-${task.id}`}
            placeholder="A note for Claude, if you like. Never a password or key"
            value={typed[task.id] ?? ''}
            onInput={value => update($, notes, map => ({ ...map, [task.id]: value }))}
            submitLabel={isWalked && !isLast ? 'keep note' : 'done'}
            onSubmit={async value => {
              // Before the last step the task isn't done, and the note may be
              // about a step that went wrong: it waits for the button that
              // says which.
              if (isWalked && !isLast) {
                await update($, notes, map => ({ ...map, [task.id]: value }))
                $.ui.toast(`Note kept. It goes with ${task.id} when you press Done on the last step, or "Can't do this".`)

                return
              }

              await update($, notes, map => without(map, task.id))
              await finishTask($, task, value, 'press')
            }}
          />
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            {(!isWalked || isLast) && (
              <Button
                key={`done-${task.id}`}
                label="Done"
                variant="primary"
                onPress={async () => {
                  // What is in the note box goes with the button, as it
                  // does with Enter in the box.
                  const note = typed[task.id] ?? ''
                  await update($, notes, map => without(map, task.id))
                  await finishTask($, task, note, 'press')
                }}
              />
            )}
            <Button
              key={`cant-${task.id}`}
              label="Can't do this"
              onPress={async () => {
                const reason = typed[task.id] ?? ''
                await update($, notes, map => without(map, task.id))
                await refuseTask($, task, reason, 'press')
              }}
            />
            <Button
              key={`discuss-${task.id}`}
              label={talking.includes(task.id) ? 'Discuss again' : "Let's discuss"}
              onPress={() => discuss(task)}
            />
            {task.status === 'open' && (
              <Button
                key={`defer-${task.id}`}
                label={task.isDeferred === true ? 'Bring back' : 'Defer'}
                dimColor={task.isDeferred !== true}
                onPress={() => defer(task, task.isDeferred !== true)}
              />
            )}
          </Box>
        </Box>
      )
    }

    const body = (question: Question, isLead = false) => {
      if (isTask(question)) {
        return taskBody(question)
      }

      const isAssumed = question.status === 'assumed'
      const selection = chosen(question)
      const draft = isAssumed ? undefined : held[question.id]

      return (
        <Box key={`body-${question.id}`} flexDirection="column" gap={1}>
          {question.context !== '' && written(question.context, question.id)}
          {!isAssumed && question.pick !== undefined && (
            <Text size={z()}>
              <Text weight="semibold">Claude would pick:</Text> {linked(question.pick)}
              {question.why !== undefined && (
                <Text dimColor> · {linked(question.why)}</Text>
              )}
            </Text>
          )}
          {isAssumed && (
            <Text size={z()} dimColor>
              {question.agentId === undefined ? 'Claude' : 'It'} went with:{' '}
              {linked(question.assumption ?? '')}
            </Text>
          )}
          {isAssumed && asking[question.id] !== undefined && (
            <Box key={`correct-box-${question.id}`} flexDirection="column" gap={1}>
              <Text size={z()} color="warning">
                {question.agentId === undefined ? 'Claude' : 'It'} already went ahead with{' '}
                {question.assumption} and may have built on it. Your answer,{' '}
                {asking[question.id]}, would reach {question.agentId === undefined ? 'Claude' : 'it'} as
                a correction, to check what depended on the guess.
              </Text>
              <Box flexDirection="row" flexWrap="wrap" gap={1}>
                <Button
                  key={`correct-${question.id}`}
                  label="Send as a correction"
                  variant="primary"
                  onPress={() => sendCorrection(question)}
                />
                <Button
                  key={`uncorrect-${question.id}`}
                  label="Not yet"
                  onPress={() => keepAnswering(question)}
                />
              </Box>
            </Box>
          )}
          {draft !== undefined && (
            <Text color="success" size={z('footnote')}>
              Your answer, held until the group is sent: {draft}
            </Text>
          )}
          {question.isMulti && (
            <Text dimColor size={z('footnote')}>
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
                    hotkey={keyed && isLead ? String(index + 1) : undefined}
                    variant={isTicked ? 'primary' : 'secondary'}
                    onPress={() => toggle(question.id, option)}
                  />
                ) : (
                  <Button
                    key={`option-${question.id}-${index}`}
                    label={option === question.pick ? `${option} · Claude's pick` : option}
                    hotkey={keyed && isLead ? String(index + 1) : undefined}
                    variant={draft === option ? 'primary' : 'secondary'}
                    onPress={() => respondByButton(question, withNote(question, [option]))}
                  />
                )
              })}
            </Box>
          )}
          {linksIn(question.options).map(href => (
            <Text key={`option-link-${question.id}-${href}`} size={z('footnote')}><Link href={href}>{href}</Link></Text>
          ))}
          <Input
            key={`answer-${question.id}`}
            placeholder={
              question.isMulti
                ? 'Add a note to your picks, or type your own answer'
                : question.options.length > 0
                  ? 'Add a note to an option, or type your own answer'
                  : 'Type your answer'
            }
            value={typed[question.id] ?? ''}
            onInput={value => update($, notes, map => ({ ...map, [question.id]: value }))}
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
                onPress={() => respond(question, withNote(question, selection))}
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
      const isOpen = isLead ? byHand[`closed:${question.id}`] !== true : true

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
            label={`${isOpen ? 'Collapse' : 'Expand'} ${spokenOf(question)}`}
            onPress={async () => {
              if (isLead) {
                // Kept apart from which row is open, so that opening another
                // doesn't open this one again.
                await update($, tiers, ({ [`closed:${question.id}`]: _was, ...map }) =>
                  isOpen ? { ...map, [`closed:${question.id}`]: true } : map,
                  { lasts: 'transcript' },
                )
              } else {
                await update($, expanded, () => null)
              }

              await update(
                $,
                seen,
                ids => (ids.includes(question.id) ? ids : [...ids, question.id]),
                { lasts: 'transcript' },
              )
            }}
          >
            {/* A button's words are cut to one line. The id goes first, where
                the cut cannot reach it, and only short things follow it. */}
            <Text size={z()} color={tintOf(question)}>●</Text>{' '}
            <Text weight="semibold" size={z('footnote')}>{question.id}</Text>
            <Text dimColor size={z('footnote')}> · </Text>
            {marksOf(question).map(mark => (
              <Text color={mark.color} weight="semibold" size={z('footnote')}>
                {mark.text}{' '}
              </Text>
            ))}
            <Text dimColor size={z('footnote')}>
              {ageOf(question)} {isOpen ? '▾' : '▸'}
            </Text>
          </Button>
          {/* What may run long sits beneath as text, where it wraps. */}
          {factsOf(question).length > 0 && (
            <Text key={`facts-${question.id}`} dimColor size={z('footnote')}>
              {factsOf(question).join(' · ')}
            </Text>
          )}
          <Text size={z(isLead ? 'heading' : 'body')} weight="semibold">
            {linked(question.text)}
          </Text>
          {isOpen && body(question, isLead)}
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
            label={`Expand ${spokenOf(question)}`}
            onPress={() => expand(question.id, false)}
          >
            <Text size={z()} color={tintOf(question)}>●</Text>{' '}
            <Text size={z('footnote')} dimColor>{question.id} · </Text>
            {marksOf(question, false).map(mark => (
              <Text color={mark.color} size={z('footnote')}>
                {mark.text}{' '}
              </Text>
            ))}
            <Text size={z()}
              dimColor={isAssumed}
              weight={isUnread(question) ? 'semibold' : 'regular'}
            >
              {question.text}
            </Text>{' '}
            <Text size={z()} dimColor>▸</Text>
          </Button>
          {!isAssumed && held[question.id] !== undefined && (
            <Box paddingLeft={2}>
              <Text color="success" size={z('footnote')}>
                Your answer, held until the group is sent: {held[question.id]}
              </Text>
            </Box>
          )}
          {isAssumed && (
            <Box paddingLeft={2}>
              <Text dimColor size={z('footnote')}>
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
      const key = groupKey(title)
      const isShown = byHand[`group:${key}`] ?? isLeading
      const isFresh = members.some(isUnread)

      return (
        <Box key={`group-${key}`} flexDirection="column">
          <Button
            key={`group-toggle-${key}`}
            plain
            label={`${isShown ? 'Collapse' : 'Expand'} ${title}`}
            onPress={() =>
              update(
                $,
                tiers,
                map => ({ ...map, [`group:${key}`]: !isShown }),
                { lasts: 'transcript' },
              )
            }
          >
            <Text size={z()} color={tintOf(one)}>●</Text>{' '}
            <Text size={z()} weight={isFresh ? 'semibold' : 'regular'}>{title}</Text>{' '}
            <Text size={z()} dimColor>
              · {count(members.length, 'question')} · {done} answered{' '}
              {isShown ? '▾' : '▸'}
            </Text>
          </Button>
          {isShown && (
            <Box flexDirection="column" paddingLeft={2}>
              <Text dimColor size={z('footnote')}>
                Answered together, sent as one message.
              </Text>
              {members.map(row)}
              {done > 0 && (
                <Button
                  key={`group-send-${key}`}
                  label={done < members.length ? `Send what I have (${done} of ${members.length})` : `Send ${count(done, 'answer')}`}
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
            <Text size={z()} dimColor>{isShown ? '▾' : '▸'}</Text>{' '}
            <Text size={z()} color={PRIORITY_COLOR[priority]} weight="semibold">
              {PRIORITY_NAME[priority]}
            </Text>{' '}
            <Text size={z()} dimColor>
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
          ? waitingWords(unanswered.filter(one => !isBlocker(one)))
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
          <Text size={z()} color={headlineColor} weight="semibold">
            {headline}
          </Text>
          <Text dimColor size={z('footnote')}>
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
          <Text size={z('title')} weight="semibold">
            {HEADING}
          </Text>
          {blocking > 0 ? (
            <Text size={z()} color="error">
              {headline}
              {off && ' · switched off'}
            </Text>
          ) : isReviewDue ? (
            <Text size={z()}>
              {headline}
              {off && ' · switched off'}
            </Text>
          ) : (
            <Text size={z()} dimColor>
              {headline}
              {off && ' · switched off'}
            </Text>
          )}
          {others.length > 0 && (
            <Text
              key="elsewhere"
              size={z('footnote')}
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
    // Signing in to a server: the code to enter, then what came of it. The key
    // is shown here only when CC-Docket couldn't store it, for pasting: this
    // pane is the one place it appears.
    const host = signing.url.replace(/^https?:\/\//, '')
    const signInBox = signing.state !== 'idle' && (
      <Box key="sign-in" flexDirection="column" gap={1} borderStyle="round" borderColor="permission" paddingX={1}>
        <Text size={z()} weight="semibold">Signing in to {host || 'your server'}</Text>
        {signing.state === 'waiting' && (
          <Text size={z()}>
            Open <Link href={signing.verificationUri}>{signing.verificationUri}</Link> and enter{' '}
            <Text weight="semibold">{signing.userCode}</Text>, then approve it there. Waiting for you.
          </Text>
        )}
        {signing.state === 'storing' && <Text size={z()}>Approved. Storing the key in CC-Docket's settings.</Text>}
        {signing.state === 'done' && (
          <Text size={z()}>
            Signed in. The key is stored in CC-Docket's settings. Run /reload-plugins to connect.
          </Text>
        )}
        {signing.state === 'paste' && (
          <Box flexDirection="column" gap={1}>
            {keyToPaste === '' ? (
              <Text size={z()}>
                The key was shown here until CC-Docket reloaded, and is no longer kept. Sign in again with /docket server connect.
              </Text>
            ) : (
              <Box flexDirection="column" gap={1}>
                <Text size={z()}>
                  Signed in, but CC-Docket couldn't store the address and key itself{signing.detail === '' ? '' : ` (${signing.detail})`}.
                  Put both in CC-Docket's settings: /plugin, then CC-Docket. Then press the button below and run /reload-plugins.
                </Text>
                <Text key="sign-in-url" size={z()}>Server address: {signing.url}</Text>
                <Text key="sign-in-key" size={z()} weight="semibold">Server key: {keyToPaste}</Text>
                <Text size={z('footnote')} dimColor>
                  Shown only here. Don't paste it into the chat.
                </Text>
              </Box>
            )}
          </Box>
        )}
        {signing.state === 'failed' && <Text size={z()} color="error">Not signed in: {signing.detail}</Text>}
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {signing.state === 'waiting' ? (
            <Button key="sign-in-cancel" label="Cancel" onPress={() => cancelSignIn($)} />
          ) : (
            <Button
              key="sign-in-close"
              label={signing.state === 'paste' && keyToPaste !== '' ? "I've pasted them" : 'Close'}
              onPress={() => (signing.state === 'paste' && keyToPaste !== '' ? pastedSignIn($) : cancelSignIn($))}
            />
          )}
        </Box>
      </Box>
    )
    // A device signed an answer this computer doesn't trust yet: its
    // fingerprint, to compare with the one the device shows, and the choice.
    const devicesBox = waitingDevices.length > 0 && (
      <Box key="devices" flexDirection="column" gap={1} borderStyle="round" borderColor="permission" paddingX={1}>
        <Text size={z()} weight="semibold">
          {waitingDevices.length === 1 ? 'A device wants to answer here' : `${waitingDevices.length} devices want to answer here`}
        </Text>
        <Text size={z()}>
          Its answers wait here, unapplied, until you trust it. Trust it only if the fingerprint matches the one the device
          shows (Eponine's page, under Keys).
        </Text>
        {waitingDevices.map(device => (
          <Box key={`device-${device.fingerprint}`} flexDirection="column" gap={1}>
            <Text size={z()}>
              {deviceName(device)}: <Text weight="semibold">{device.fingerprint}</Text>
              {device.waiting > 0 && <Text dimColor>{waitingNote(device.waiting)}</Text>}
            </Text>
            <Box flexDirection="row" flexWrap="wrap" gap={1}>
              <Button key={`device-trust-${device.fingerprint}`} label="Trust it" onPress={() => trustDevice($, device.fingerprint).catch(() => undefined)} />
              <Button key={`device-forget-${device.fingerprint}`} label="Not mine" variant="secondary" onPress={() => forgetDevice($, device.fingerprint).catch(() => undefined)} />
            </Box>
          </Box>
        ))}
      </Box>
    )
    // Trusted devices the server stopped listing: the person decides.
    const goneBox = goneDevices.length > 0 && (
      <Box key="gone-devices" flexDirection="column" gap={1} borderStyle="round" borderDimColor paddingX={1}>
        <Text size={z()}>
          Your server no longer lists {goneDevices.length === 1 ? 'a device' : `${goneDevices.length} devices`} you trust here
          (its key was revoked, or a project is no longer shared). Untrust it, unless you know why.
        </Text>
        {goneDevices.map(fingerprint => (
          <Box key={`gone-${fingerprint}`} flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
            <Text size={z()}>
              {trustedNow[fingerprint] === undefined ? 'A device' : deviceName(trustedNow[fingerprint])}: {fingerprint}
            </Text>
            <Button key={`gone-untrust-${fingerprint}`} label="Untrust" onPress={() => forgetDevice($, fingerprint).catch(() => undefined)} />
            <Button key={`gone-keep-${fingerprint}`} label="Keep" variant="secondary" onPress={() => keepDevice($, fingerprint).catch(() => undefined)} />
          </Box>
        ))}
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
          <Text size={z()} weight="semibold">CC-Docket</Text>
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
        <Text dimColor size={z('footnote')}>
          {off
            ? 'Off: Claude asks in chat. Questions already here can still be answered.'
            : 'On: Claude parks questions here and keeps working.'}
        </Text>
        <Text size={z()} weight="semibold">Notify me</Text>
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
        <Text dimColor size={z('footnote')}>
          {NOTIFYING_HELP[alerting]}
        </Text>
        <Text size={z()} weight="semibold">Text size</Text>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {TEXT_SIZES.map(one => (
            <Button
              key={`text-${one}`}
              label={TEXT_SIZE_NAME[one]}
              variant={one === big ? 'primary' : 'secondary'}
              onPress={() => saveTextSize($, one)}
            />
          ))}
        </Box>
        <Text dimColor size={z('footnote')}>
          {TEXT_SIZE_HELP}
        </Text>
        {e.surface === 'terminal' && (
          <Box key="pane-width" flexDirection="column" gap={1}>
            <Text size={z()} weight="semibold">Pane width</Text>
            <Box flexDirection="row" flexWrap="wrap" gap={1}>
              {PANE_WIDTHS.map(one => (
                <Button
                  key={`width-${one}`}
                  label={PANE_WIDTH_NAME[one]}
                  variant={one === wideness ? 'primary' : 'secondary'}
                  onPress={() => savePaneWidth($, one)}
                />
              ))}
            </Box>
            <Text dimColor size={z('footnote')}>
              {PANE_WIDTH_HELP}
            </Text>
            <Text size={z()} weight="semibold">When nothing is waiting</Text>
            <Box flexDirection="row" flexWrap="wrap" gap={1}>
              <Button
                key="idle-keep"
                label="Keep the width"
                variant={shrinking ? 'secondary' : 'primary'}
                onPress={() => saveShrinks($, false)}
              />
              <Button
                key="idle-shrink"
                label="Shrink to the minimum"
                variant={shrinking ? 'primary' : 'secondary'}
                onPress={() => saveShrinks($, true)}
              />
            </Box>
            <Text dimColor size={z('footnote')}>
              {shrinking ? SHRINKS_HELP_ON : SHRINKS_HELP_OFF}
            </Text>
          </Box>
        )}
        <Text size={z()} weight="semibold">Number keys answer the top question</Text>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          <Button
            key="keys-off"
            label="Off"
            variant={keyed ? 'secondary' : 'primary'}
            onPress={() => saveKeys($, false)}
          />
          <Button
            key="keys-on"
            label="On"
            variant={keyed ? 'primary' : 'secondary'}
            onPress={() => saveKeys($, true)}
          />
        </Box>
        <Text dimColor size={z('footnote')}>
          {keyed ? KEYS_HELP_ON : KEYS_HELP_OFF}
        </Text>
        <Text size={z()} weight="semibold">Let other mods read and answer the queue</Text>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          <Button
            key="mods-off"
            label="Off"
            variant={isOpenToMods ? 'secondary' : 'primary'}
            onPress={() => saveMods($, false)}
          />
          <Button
            key="mods-on"
            label="On"
            variant={isOpenToMods ? 'primary' : 'secondary'}
            onPress={() => saveMods($, true)}
          />
        </Box>
        <Text dimColor size={z('footnote')}>
          {isOpenToMods ? MODS_HELP_ON : MODS_HELP_OFF}
        </Text>
        <Text size={z()} weight="semibold">Take me through a task</Text>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {WALKINGS.map(one => (
            <Button
              key={`walking-${one}`}
              label={WALKING_NAME[one]}
              variant={one === walk ? 'primary' : 'secondary'}
              onPress={() => update($, walking, () => one, { lasts: 'transcript' })}
            />
          ))}
        </Box>
        <Text dimColor size={z('footnote')}>
          {WALKING_HELP[walk]}
        </Text>
        <Text size={z()} weight="semibold">Tell my other sessions</Text>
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
        <Text dimColor size={z('footnote')}>
          {SHARING_HELP[told]}
        </Text>
        <Text size={z()} weight="semibold">Catch Claude's blocking dialog</Text>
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
        <Text dimColor size={z('footnote')}>
          {CATCHING_HELP[caught]}
        </Text>
        <Text size={z()} weight="semibold">How readily Claude asks</Text>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {LEVELS.map(one => (
            <Button
              key={`level-${one}`}
              label={LEVEL_NAME[one]}
              variant={one === now ? 'primary' : 'secondary'}
              onPress={() => pressLevel(one)}
            />
          ))}
        </Box>
        <Text dimColor size={z('footnote')}>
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
        <Text dimColor size={z('caption')}>
          CC-Docket {VERSION} · Pane width: {columns} columns ({width} layout)
        </Text>
        {/* The mod makes no network calls, so it cannot say whether this is
            the newest: the link is how the person finds out. */}
        <Link href={RELEASES}>See the latest release on GitHub</Link>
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
          size={z('title')}
          weight="semibold"
          tabular
          color={value === 0 ? 'inactive' : tint}
        >
          {String(value)}
        </Text>
        <Text dimColor size={z('footnote')}>
          {label}
        </Text>
      </Box>
    )
    const counters =
      width === 'narrow' ? (
        <Text key="counters" dimColor size={z('footnote')}>
          {blocking} blocking · {pending} waiting · {assumed.length} moved on
        </Text>
      ) : (
        <Box key="counters" flexDirection="row" gap={1}>
          {tile('Blocking', blocking, 'error')}
          {tile('Waiting', pending, 'text')}
          {tile('Moved on', assumed.length, 'text')}
        </Box>
      )

    const heading = (text: string) => <Text size={z()} weight="semibold">{text}</Text>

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
        {todo.length > 0 && (
          <Box key="todo" flexDirection="column" paddingTop={sectionGap}>
            <Button
              key="todo-toggle"
              plain
              label={`${isTodoShown ? 'Collapse' : 'Expand'} for you to do`}
              onPress={() =>
                update($, tiers, map => ({ ...map, todo: !isTodoShown }), {
                  lasts: 'transcript',
                })
              }
            >
              <Text size={z()} weight="semibold">For you to do</Text>{' '}
              <Text size={z()} dimColor>
                · {count(todo.length, 'task')} {isTodoShown ? '▾' : '▸'}
              </Text>
            </Button>
            {isTodoShown && todo.map(row)}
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
            <Text size={z()} weight="semibold">{assumed.length} moved on</Text>{' '}
            <Text size={z()} dimColor>· still answerable {isMovedShown ? '▾' : '▸'}</Text>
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
          <Text size={z()} weight="semibold">{deferred.length} deferred</Text>{' '}
          <Text size={z()} dimColor>· answer when you like {isDeferredShown ? '▾' : '▸'}</Text>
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
          <Text dimColor size={z('caption')}>
            {count(asked, 'question')} asked
          </Text>
        </Box>
        {shown.length === 0 && (
          <Text dimColor size={z('footnote')}>
            None yet. Questions Claude can keep working past collect here, and
            what you decide is listed below them.
          </Text>
        )}
        {shown.map(one => (
          <Text size={z('footnote')}>
            <Text color={one.kind === 'answered' ? 'success' : 'inactive'}>
              {one.kind === 'answered' ? '✓' : one.kind === 'assumed' ? '→' : '·'}
            </Text>{' '}
            {one.text} <Text dimColor>{one.outcome}</Text>{' '}
            <Text dimColor>· {ago(clock - one.at)} · {clockOf(one.at, clock)}</Text>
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
        <Text dimColor size={z('footnote')}>
          Asks {LEVEL_NAME[now].toLowerCase()}
        </Text>
        {all.length === 0 && (
          <Button key="sweep" label="Check for open questions" onPress={sweep} />
        )}
      </Box>
    )

    const undelivered = failure !== '' && (
      <Text key="undelivered" color="error" size={z('footnote')}>
        Not delivered, and put back: {failure}
      </Text>
    )

    // Wide: the questions on the left, the record on the right.
    if (width === 'wide' && all.length > 0) {
      return (
        <Box flexDirection="column" gap={1} paddingX={1}>
          {header}
          {undelivered}
          {signInBox}
          {devicesBox}
          {goneBox}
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
        {undelivered}
        {signInBox}
        {devicesBox}
        {goneBox}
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
    const fresh = waiting.filter(one => !looked.includes(one.id)).length
    const tint: Color = blockers.length > 0 ? 'error' : PRIORITY_COLOR[highest.priority]
    const summary = [
      blockers.length > 0 &&
        `${count(blockers.length, 'blocker')}: ${[
          ...new Set(blockers.map(one => one.blocks ?? 'everything')),
        ]
          .join(', ')
          .slice(0, 50)}`,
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
        <Text size={z()} dimColor>{highest.text.slice(0, 60)}</Text>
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
