// What each value of the session's state is before anything has written it. The
// engine reads a file's state from that file alone, so each one names the values
// it uses; what they start as is said only here. `questions` starts empty.
import type { PluginState } from 'claude-code'

// Change the tag when a question's fields change: it declines what an earlier
// version stored, which outlives a reload.
export const QUESTIONS_SHAPE = 'questions-2'

export const START: Omit<PluginState['cc-docket'], 'questions'> = {
  expanded: null,
  cursor: null,
  outbox: [],
  // Handed to the engine, and not yet known to have reached Claude.
  onItsWay: [],
  lastFailure: '',
  counter: 0,
  picked: {},
  seen: [],
  discussing: [],
  history: [],
  tick: 0,
  elsewhere: [],
  recentLines: [],
  repeated: [],
  sharing: 'counts',
  walking: 'all',
  textSize: 'normal',
  hidesOthers: false,
  paneWidth: 'auto',
  shrinksIdle: false,
  hasKeys: false,
  opensToMods: false,
  usesServer: false,
  serverStatus: { state: 'off', detail: '' },
  serverSeen: [],
  serverOutcomes: [],
  serverNonces: [],
  serverWords: {},
  uploads: {},
  shown: [],
  heard: { since: 0, decisions: [], passedOn: [], brief: '' },
  looked: null,
  follows: [],
  docketNews: { text: '', seen: null },
  feedback: { count: 0, list: [], waiting: [] },
  documents: { repository: '', paths: [] },
  toSend: 0,
  serverWarning: '',
  pendingDevices: [],
  unlistedDevices: [],
  // Signing this machine in to a server by device code. Neither is kept with the
  // conversation: a code is good for ten minutes, and a key shown for pasting
  // must never reach the transcript.
  signIn: {
    state: 'idle',
    userCode: '',
    verificationUri: '',
    url: '',
    detail: '',
  },
  taskCounter: 0,
  drafts: {},
  given: {},
  level: 'moderately',
  isOff: false,
  catching: 'quiet',
  lastActAt: 0,
  notifying: 'blockers',
  lastNotifiedAt: 0,
  lastNotice: '',
  hasAskedThisTurn: false,
  turnBeganAt: 0,
  notes: {},
  confirming: {},
  changing: '',
  openStep: '',
  isSettingsOpen: false,
  announced: '',
  instructed: '',
  footNotedAt: 0,
  tiers: {},
}
