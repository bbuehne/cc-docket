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

export type Question = {
  id: string
  text: string
  context: string
  options: string[]
  /** True: the person may pick several options and send them together. */
  isMulti: boolean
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
  /** True for a question Claude put to its blocking dialog, queued in its place. */
  isCaught?: boolean
  /**
   * True once the person set it aside to answer later: out of the list and
   * the counts, kept on one line of its own until they bring it back.
   */
  isDeferred?: boolean
}

/**
 * A message on its way to Claude, with what to undo if it cannot be sent:
 * the questions it answers and their held answers, to put back, or the id of
 * a question to stop marking as under discussion.
 */
export type Parcel = {
  text: string
  back: Question[]
  kept: { [id: string]: string }
  unmark?: string
}

/**
 * One decision the pane remembers: what was asked and what became of it.
 * `answered` by the person, `assumed` by Claude, `dismissed` by the person,
 * `settled` in conversation.
 */
export type Past = {
  id: string
  text: string
  kind: 'answered' | 'assumed' | 'dismissed' | 'settled'
  outcome: string
  at: number
}

declare module 'claude-code' {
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
      /** The level the person set; `moderately` until they set one. */
      level: Level
      /** True while the person has the queue switched off: Claude asks in chat. */
      isOff: boolean
      /** When the blocking dialog is queued instead of shown; `quiet` until set. */
      catching: Catching
      /** Whether a question that stops Claude sends a notification; `blockers` until set. */
      notifying: Notifying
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
      /** Whether Claude has been told once, in this process, to queue what it asks in prose. */
      hasBeenReminded: boolean
      /**
       * The level Claude was last told of, or '' for none yet in this process:
       * not kept, so a restart tells it again.
       */
      announced: string
      /** Whether the pane's settings are shown; closed until the person opens them. */
      isSettingsOpen: boolean
      /** The answer held for each question of a group not yet sent, by id. */
      drafts: { [id: string]: string }
      /**
       * The tiers the person opened or closed by hand, by priority: true is open.
       * A tier not named follows the default, where only the highest tier that
       * holds a waiting question is open.
       */
      tiers: { [priority: string]: boolean }
    }
  }
}
