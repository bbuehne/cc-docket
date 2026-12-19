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
      /** Whether Claude has been told once, in this process, to queue what it asks in prose. */
      hasBeenReminded: boolean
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
      /** The one step whose whole text is drawn, as `t1:2`; empty for none. */
      openStep: string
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
