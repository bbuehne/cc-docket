export type Priority = 'low' | 'medium' | 'high'

/**
 * `open`: waiting for the person. `assumed`: Claude picked an answer and moved
 * on; the question stays queued as a notification the person can still answer.
 */
export type Status = 'open' | 'assumed'

/**
 * `assume`: Claude keeps working and may go ahead on a guess. `wait`: Claude
 * keeps working on other things and never guesses this one. `blocked`: the
 * work named in `blocks` has stopped until the answer arrives.
 */
export type Mode = 'assume' | 'wait' | 'blocked'

/** How readily Claude queues a question instead of deciding by itself. */
export type Level = 'sparingly' | 'moderately' | 'freely'

/**
 * When the mod queues what Claude puts to its blocking question dialog:
 * `quiet` only after the person has done nothing for a while, `always`, or
 * `never`.
 */
export type Catching = 'quiet' | 'always' | 'never'

/** When the mod sends a notification: for what stops Claude, or never. */
export type Notifying = 'blockers' | 'never'

/** How wide the pane asks to be beside the chat in a terminal; `auto` leaves it to the terminal. */
export type PaneWidth = 'auto' | 'min' | 'narrow' | 'medium' | 'wide'

/** How large the pane's text is drawn: steps up the surface's own scale. */
export type TextSize = 'normal' | 'large' | 'largest'

/** How the person is taken through the steps of something only they can do. */
export type Walking = 'all' | 'steps' | 'summary'

/** What this session tells the person's other sessions about its queue. */
export type Sharing = 'counts' | 'text'

export type Question = {
  id: string
  text: string
  context: string
  options: string[]
  /** True: the person may pick several options and send them together. */
  isMulti: boolean
  /**
   * `task`: something only the person can do, such as merging a pull request.
   * There is nothing to answer: they do it and say so, or say they cannot.
   */
  kind?: 'task'
  /** A task's steps, in order, each one thing to do. */
  steps?: string[]
  /** How Claude said it would check that a task was done. */
  check?: string
  /** Files to open with it, in the order Claude gave them. */
  files?: QuestionFiles
  /**
   * The step of a task the person is on, counted from 0. In the summary,
   * where the steps start folded away, it is set once they are shown.
   */
  stepAt?: number
  /** The steps of a task the person has ticked, each counted from 0. */
  ticked?: number[]
  priority: Priority
  status: Status
  /** What Claude went with, once `status` is `assumed`. */
  assumption: string
  /** What Claude does without an answer. Absent: `assume`. */
  mode?: Mode
  /** The work that is stopped or held up, in a few words; `blocked` and `wait`. */
  blocks?: string
  /** The subagent that asked; absent when the main conversation asked. */
  agentId?: string
  /** That subagent's type, known once it has reported. */
  agentType?: string
  /**
   * Set once the subagent that asked has finished without an answer:
   * `unsettled` until Claude closes it, records an assumption or takes it over,
   * `held` once Claude has taken it over.
   */
  orphan?: 'unsettled' | 'held'
  /**
   * The title of the group this question is answered with: the person's
   * answers to a group are held in the pane and sent as one message.
   */
  group?: string
  /** When it was queued, in `$.clock.now()`'s milliseconds. */
  askedAt?: number
  /** What Claude would choose if it had to: an option's text, or its own words. */
  pick?: string
  /** Why it would choose that, in a line. */
  why?: string
  /** True when Claude said the choice is hard to undo: it is never guessed. */
  isHardToUndo?: true
  /** True for a question Claude put to its blocking dialog, queued in its place. */
  isCaught?: boolean
  /**
   * True once the person set it aside to answer later: out of the list and
   * the counts, kept on one line of its own until they bring it back.
   */
  isDeferred?: boolean
}

/** One file on a question or task. */
export type FileOf = {
  /** What Claude calls it: "Voice 1". Its own name when Claude gave none. */
  label: string
  name: string
  /** Where it is on this computer. Never sent anywhere. */
  path: string
  /** Its type as the file service names it, and its digest; '' for one that has nowhere to go. */
  type: string
  size: number
  digest: string
}

/** The files of one question or task. The list doesn't change once it is queued, unless the person removes or resends them. */
export type QuestionFiles = {
  /** The id they are kept under on the file service; '' while they are on this computer only. */
  bundle: string
  /** The folder the session ran in, by which the file service lists them. */
  project: string
  items: FileOf[]
  /** What the person is asked of them: to choose `one`, or yes or no to `each`. Absent: nothing. */
  vote?: 'one' | 'each'
  /** Whether they are asked for a comment on each. */
  hasComments?: boolean
}

/** How the upload of one question's files stands. */
export type Upload = {
  state: 'sending' | 'ready' | 'failed' | 'removing'
  /** Bytes there, of all there are to send. */
  done: number
  total: number
  /** Each file, in order, and why one could not be uploaded. */
  items: { state: 'waiting' | 'ready' | 'failed'; why?: string }[]
}

/** Files that go with a stakeholder question, still on their way to the file service. The question itself is the server's. */
export type Shown = {
  /** The question at the server, as Claude and the person know it: `s12`. */
  id: string
  title: string
  files: QuestionFiles
}

/** One message of feedback as the server gave it: what it says of the sender is the server's word, the rest is checked. */
export type FeedbackGiven = { id: string; signed: string; key: string; value: string; signerKey: string; person: string; level: string; passedOnBy: string; takenBefore: boolean }

/** Feedback on documents that Claude was told of. */
export type Feedback = {
  /** How many were numbered: the next is `f` and this plus one. */
  count: number
  /** By the server's id, and the name Claude has for it. */
  list: { id: string; name: string; isAnswered: boolean; isQuestion?: boolean }[]
  /** On the way to Claude, from before the server is told that this session takes it. `isSent`: its prompt was handed over, and nothing is known of it yet. */
  waiting: { given: FeedbackGiven; name: string; tries: number; isSent: boolean }[]
}

/** What Claude has been told of the project's stakeholder questions, by the server's numbers. */
export type Heard = {
  /** When this conversation was told what had been decided in its project before it came there, or 0. */
  since: number
  /** That project, as the server was told of it. Missing in what a version before 0.14.1 kept. */
  project?: string
  decisions: number[]
  passedOn: number[]
  /** What came before that, until it has gone with a prompt. */
  brief: string
}

/** How each entry of other dockets stood when this session last looked, by session and id. */
export type Seen = { [session: string]: { [id: string]: string } }

/** Something in another project's docket that Claude asked to be told of in full: one entry, or all of them. */
export type Follow = {
  machine: string
  root: string
  /** The project's name, for the person and Claude. */
  name: string
  /** One entry, by its session at the server and its id; both missing for the whole project. */
  session?: string
  item?: string
  title?: string
}

/** What to tell Claude of other dockets beside its next prompt, and what it has then been told of. */
export type DocketNews = { text: string; seen: Seen | null }

/**
 * A message on its way to Claude, with what to undo if it cannot be sent:
 * the questions it answers and their held answers, to put back, or the id of
 * a question to stop marking as under discussion.
 */
export type Parcel = {
  text: string
  back: Question[]
  kept: { [id: string]: string }
  /** What stands behind those held answers. */
  given?: { [id: string]: Given }
  /** The person's own words, by question, to go back in its box. */
  typed?: { [id: string]: string }
  unmark?: string
  /** A new answer to a question already answered: the record's line as it was, and the answer that took its place. */
  change?: { was: Past; to: string }
}

/** An answer held for its group, as it was given, and the server's id of it when it came from there. */
export type Given = Said & { response?: string }

/**
 * One decision the pane remembers: what was asked and what became of it.
 * `answered` by the person, `assumed` by Claude, `dismissed` by the person,
 * `settled` in conversation.
 */
/**
 * How another session's queue stands, as that session last published it to
 * the plugin's store. It carries no question's text unless that session was
 * set to share its first one.
 */
export type Elsewhere = {
  /** The last part of the folder that session runs in. */
  folder: string
  /** Questions that have stopped Claude there. */
  blocking: number
  /** The other questions waiting there. */
  waiting: number
  /** When it was published; one not renewed for a few minutes is dropped. */
  at: number
  /** The first question there, when that session shares it. */
  top?: string
}

export type Past = {
  id: string
  text: string
  kind: 'answered' | 'assumed' | 'dismissed' | 'settled'
  outcome: string
  at: number
  /** A task the person said they can't do. */
  isRefused?: boolean
  /** What it takes to answer it again: its options, whether several may apply, and the subagent that asked. */
  options?: string[]
  isMulti?: true
  agentId?: string
  /**
   * What the person's server shows of it, so that it can be answered again
   * from there. `context`: what stood beside the question. `said`: the answer,
   * its options apart from its words. Absent on one with files, and on the
   * oldest when the record runs short of room: the pane still changes those.
   */
  context?: string
  said?: Said
  /** The server's id of the answer it stands on, when it came from there. */
  response?: string
}

/** An answer: the options chosen, and the person's own words. */
export type Said = { choices: string[]; text: string }

// ---------------------------------------------------------------------------
// `$.docket`: CC-Docket's interface for other mods, version 1.
//
// Shut until the person opens it (`/docket mods on`): until then `about`
// answers and everything else refuses. Each method takes one object. A mod
// that uses it should not list cc-docket under `dependencies`, which would
// make CC-Docket required; it calls `about` in a try/catch instead, and finds
// CC-Docket missing when that throws.
// ---------------------------------------------------------------------------

/** The session a queue belongs to. */
export type DocketSession = {
  /** The session's id, the transcript file's name: stable while it lives. */
  id: string
  /** A readable name: the last part of its working folder. */
  name: string
  /** The working folder, absolute, as the session reports it. */
  cwd: string
  /** The session's project root, absolute: where it started. */
  root: string
  /**
   * The literal git top level the session works in, absolute, or null outside
   * git: for a linked worktree, the worktree's own folder. Use `project` to
   * group sessions by project.
   */
  repoRoot: string | null
  /**
   * The project the session belongs to, by the rule shared with Eponine
   * and the other tools that group work by project: the repository's main
   * working tree (a linked worktree counts as its main repository), else the
   * nearest folder above holding `.beads`, else null. Normalized: absolute, no
   * trailing separator but a drive's, on Windows an upper-case drive letter and backslashes.
   * Compare without case on Windows and macOS.
   */
  project: string | null
}

/** One question or task, as the pane shows it. */
export type DocketItem = {
  id: string
  kind: 'question' | 'task'
  /** The question, or what the task asks for, in one line. */
  title: string
  /** The few lines Claude gave to answer it cold; '' when none. */
  context: string
  /** The suggested answers; empty for a task or a free answer. */
  options: string[]
  /** True: several options may be chosen and sent together. */
  isMulti: boolean
  /** What Claude would choose, and why. */
  recommend?: string
  because?: string
  /** True when Claude said the choice is hard to undo. `context` says so too, on its first line. */
  isHardToUndo?: true
  priority: Priority
  /** What Claude does meanwhile: may guess, will not guess, or has stopped. */
  ifUnanswered: Mode
  /** The work held up, with `wait` and `blocked`. */
  blocks?: string
  /** The group it is answered with, all together. */
  group?: string
  /** An answer given and held until its group is sent. */
  heldAnswer?: string
  /** When it was queued, in milliseconds since 1970. */
  askedAt?: number
  /** `assumed`: Claude moved on with `assumption`; it can still be answered. */
  status: 'open' | 'assumed'
  assumption?: string
  /** Set aside by the person to answer later. */
  isDeferred: boolean
  /** A task's steps, and how Claude said it would check. */
  steps?: string[]
  check?: string
  /**
   * Its files on the file service, by the bundle that holds them. Absent when
   * they are on the session's computer only: `context` names them either way.
   * `vote` asks the person to choose `one` file (each file's label is then
   * among `options`) or to say yes or no to `each`; `comments` for a comment
   * on each. What they say comes as an ordinary answer.
   */
  files?: {
    bundle: string
    digest: string
    vote?: 'one' | 'each'
    comments?: true
    items: { label: string; type: string; size: number; digest: string }[]
  }
  /** Set when a subagent asked, not the main conversation. */
  askedBy?: string
}

/** What `about` answers: enough to know CC-Docket is there, and how far it is open. */
export type DocketAbout = {
  /** The interface's version: 1. A caller refuses one it does not know. */
  api: number
  /** CC-Docket's own version. */
  version: string
  /** Whether the person has opened the queue to other mods. */
  isOpen: boolean
  session: DocketSession
}

/** The queue of one session, as `items` answers and `changes` streams it. */
export type DocketQueue = {
  api: number
  /** Counts up with every change this process has seen; starts over on a reload. */
  revision: number
  session: DocketSession
  /** What waits, and what Claude moved on from, in the pane's order. */
  items: DocketItem[]
}

/**
 * What became of an answer, a task's outcome, a deferral or a group's send.
 * `sent`: on its way to Claude, and gone from the queue. `held`: kept until
 * the rest of its group is answered. `deferred`, `returned`: set aside or
 * brought back. `discussing`: Claude was asked to talk it through in chat.
 * `cleared`: a question Claude moved on from, its guess kept, taken off the queue.
 */
export type DocketResult =
  | { isAccepted: true; outcome: 'sent' | 'held' | 'deferred' | 'returned' | 'discussing' | 'cleared' }
  | { isAccepted: false; reason: string }

export type Docket = {
  /** Whether CC-Docket is here, its version, and whether it is open. Always answers. */
  about: (e: Record<string, never>) => Promise<DocketAbout>
  /** The queue now. Throws while the person has not opened it. */
  items: (e: Record<string, never>) => Promise<DocketQueue>
  /** The queue now, then again at each change, until the caller stops reading. */
  changes: (e: Record<string, never>) => AsyncIterable<DocketQueue>
  /**
   * Answers a question as a press in the pane does: chosen options (labels
   * exactly as listed), text, or both. `from` names where it was answered
   * ("Notes"), and the answer says so to Claude and in the pane. A question
   * Claude moved on from (`status: 'assumed'`) is refused unless
   * `asCorrection` is true: show the person what Claude went with first.
   */
  answer: (e: { id: string; choices?: string[]; text?: string; from: string; asCorrection?: boolean }) => Promise<DocketResult>
  /** Asks Claude to talk a question or task through in chat; it stays queued. */
  discuss: (e: { id: string; from: string }) => Promise<DocketResult>
  /** Says a task is done, or that the person cannot do it, with a note. */
  finish: (e: { id: string; isDone: boolean; note?: string; from: string }) => Promise<DocketResult>
  /** Sets an item aside to answer later, or brings it back. */
  defer: (e: { id: string; isDeferred: boolean; from: string }) => Promise<DocketResult>
  /** Sends a group's answers so far, as "Send what I have" does. */
  send: (e: { group: string; from: string }) => Promise<DocketResult>
}

/**
 * Signing in by device code. `waiting`: for the person to enter `userCode` at
 * `verificationUri` and approve. `storing`: approved, the key being stored.
 * `done`: stored; a reload connects. `paste`: CC-Docket couldn't store it, so
 * the pane shows it for pasting. `failed`: refused, expired or unreachable.
 */
export type SignIn = {
  state: 'idle' | 'waiting' | 'storing' | 'done' | 'paste' | 'failed'
  userCode: string
  verificationUri: string
  url: string
  detail: string
}

/**
 * A device that signed an answer this computer hasn't trusted yet: shown in the
 * pane, and by `/docket devices`, until the person trusts it or lets it go.
 */
export type PendingDevice = {
  /** `XXXX-XXXX-XXXX-XXXX-XXXX`: the first 80 bits of SHA-256 of the key, as the device shows it. */
  fingerprint: string
  /** The device's raw P-256 public key, base64url. */
  key: string
  /** The client it answered from, as it named itself: not proof of anything. */
  client: string
  /** Who the server says answered: the person trusting it binds the device to them. Empty when the server names no one. */
  person: string
  /** How many of its answers wait here, unapplied, for the device to be trusted. */
  waiting: number
  seenAt: number
  /** It can only send comments on documents, as the server says or as it did: trusted, it still answers nothing. */
  isForFeedback?: boolean
}

/** How the session's link to the CC-Docket server stands. */
export type ServerStatus = {
  state: 'off' | 'connecting' | 'stuck' | 'on' | 'error'
  /** The server's address while connecting or on; what went wrong, in words, on error. */
  detail: string
}

declare module 'claude-code' {
  interface EngineInterface {
    docket: Docket
  }
  interface PluginState {
    'cc-docket': {
      questions: Shaped<Question[]>
      /** The id of the question drawn expanded, or null. */
      expanded: string | null
      /** The id of the question the text commands last showed, or null. */
      cursor: string | null
      /**
       * Why the last answer was put back as not delivered, or '' when the last
       * one went through. Shown until an answer does go through.
       */
      lastFailure: string
      /**
       * Messages typed as commands and not yet sent. A prompt cannot be
       * submitted while a command's own turn is held, so they wait here.
       */
      outbox: Parcel[]
      /** Messages handed to the engine that are not yet known to have reached Claude. */
      onItsWay: Parcel[]
      /** How many questions this session has queued: ids never repeat. */
      counter: number
      /** The options ticked so far on each multi-select question, by id. */
      picked: { [id: string]: string[] }
      /** The ids of the questions the person has expanded at least once. */
      seen: string[]
      /** The ids of the questions the person asked to talk through in chat. */
      discussing: string[]
      /** The last decisions, newest first, for the pane's record. */
      history: Past[]
      /** Counts the minutes: a write each one redraws the ages the pane shows. */
      tick: number
      /** Other sessions with questions waiting, as last read from the store. */
      elsewhere: Elsewhere[]
      /** The level the person set; `moderately` until they set one. */
      level: Level
      /** True while the person has the queue switched off: Claude asks in chat. */
      isOff: boolean
      /** When the blocking dialog is queued instead of shown; `quiet` until set. */
      catching: Catching
      /** Whether a question that stops Claude sends a notification; `blockers` until set. */
      notifying: Notifying
      /** What other sessions are told of this one's queue; `counts` until set. */
      sharing: Sharing
      /** How the person is taken through a task's steps; `all` until set. */
      walking: Walking
      /** The text size last read from the store; `normal` until set. */
      textSize: TextSize
      /** Whether other sessions are left out of what this conversation draws; shown until hidden. */
      hidesOthers: boolean
      /** The width asked of a terminal for the pane; `auto` until set. */
      paneWidth: PaneWidth
      /** Whether the pane shrinks to the minimum in a terminal while nothing waits. */
      shrinksIdle: boolean
      /** Whether other mods may read the queue and answer it through `$.docket`; off until opened. */
      opensToMods: boolean
      /** Whether this session connects to the person's CC-Docket server; off until turned on. */
      usesServer: boolean
      /** How the link to the server stands, for the status line and `/docket server`. */
      serverStatus: ServerStatus
      /** The server's responses already applied here, so one offered again is applied once. */
      serverSeen: string[]
      /** What became of each of those, so one offered again is reported as it was: the outcome, or why it was refused. */
      serverOutcomes: { id: string; isAccepted: boolean; detail: string }[]
      /** The nonces of signed answers already taken, so a signed answer can't be used twice. */
      serverNonces: string[]
      /** Digests of the words each item was sent to the server with, the last few versions of each, oldest first. */
      serverWords: { [id: string]: string[] }
      /** How each question's files are getting to the file service, by bundle. */
      uploads: { [bundle: string]: Upload }
      /** Files for stakeholders that are still being sent. */
      shown: Shown[]
      /** Which stakeholder decisions and passed-on answers Claude has had. */
      heard: Heard
      /** How other projects' dockets stood when Claude last looked or was told; null until it may look. */
      looked: Seen | null
      /** What Claude follows in them. */
      follows: Follow[]
      /** What changed in them since, until it has gone with a prompt. */
      docketNews: DocketNews
      /** Feedback on documents that Claude was told of. */
      feedback: Feedback
      /** The documents this session wrote, by path from the root of the repository named. */
      documents: { repository: string; paths: string[] }
      /** How many of the project's stakeholder questions wait for the person to send them, as the server last said. */
      toSend: number
      /** Shown until the person closes it, or `/docket server` has said it: an answer was signed to words CC-Docket never sent. */
      serverWarning: string
      /** Devices that signed an answer but aren't trusted on this computer yet. */
      pendingDevices: PendingDevice[]
      /** Trusted devices the server no longer lists (revoked, or no longer shared), by fingerprint, for the person to decide on. */
      unlistedDevices: string[]
      /** Signing this computer in to a server by device code, as far as it has got. */
      signIn: SignIn
      /** Whether 1 to 6 press the lead question's options; off until the person turns it on. */
      hasKeys: boolean
      /** How many tasks have been queued: the next is `t` and this plus one. */
      taskCounter: number
      /** When the last notification was sent, so that a burst sends one. */
      lastNotifiedAt: number
      /** What became of the last notification: the notifier's reply, or why it failed. */
      lastNotice: string
      /** When the person last typed a prompt or a command, or pressed something here. */
      lastActAt: number
      /** Whether Claude has queued a question in the turn now running. */
      hasAskedThisTurn: boolean
      /** When the turn now running began. */
      turnBeganAt: number
      /**
       * The list items and questions of Claude's last two replies, oldest
       * first, each reduced to its words: what a third reply is compared with.
       */
      recentLines: string[][]
      /** The lines Claude has been told it keeps repeating, so each is said once. */
      repeated: string[]
      /**
       * The level Claude was last told of, or '' for none yet in this process:
       * not kept, so a restart tells it again.
       */
      announced: string
      /**
       * Which instructions this conversation was last given, as a mark of the
       * version and their length. A conversation's system prompt is fixed when
       * it starts, so one that outlives an update is told again.
       */
      instructed: string
      /** When Claude was last told its reply ended on a list for the person. */
      footNotedAt: number
      /** Whether the pane's settings are shown; closed until the person opens them. */
      isSettingsOpen: boolean
      /** What is typed in each question's box and not yet sent, by id. */
      notes: { [id: string]: string }
      /** An answer to a question Claude moved on from, waiting for the person to confirm it as a correction, by id. */
      confirming: { [id: string]: string }
      /** The answered question whose new answer the person is choosing, by id; empty for none. */
      changing: string
      /** The one step whose whole text is drawn, as `t1:2`; empty for none. */
      openStep: string
      /** The answer held for each question of a group not yet sent, by id. */
      drafts: { [id: string]: string }
      /** Each of those as it was given. */
      given: { [id: string]: Given }
      /**
       * The tiers the person opened or closed by hand, by priority: true is open.
       * A tier not named follows the default, where only the highest tier that
       * holds a waiting question is open.
       */
      tiers: { [priority: string]: boolean }
    }
  }
}
