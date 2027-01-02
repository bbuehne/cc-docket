// Talking to an Eponine server: the address, the calls, and how the link stands.

import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { START } from '../start'
import { oneLine } from '../text'
import type { SessionPlace } from './place'
import type { FORMATS } from '../../types/docket-server'
import type { ServerStatus } from '../../types'

// The session's state read or written here. Each file has to name its own.
const serverStatus = atom({ plugin: 'cc-docket', key: 'serverStatus' } as const, START.serverStatus)

/** The link to the server as it now stands. One object, since several files change it. */
export const connection: {
  /** Read from the plugin's settings at each load; a change there reloads the mod. */
  config: ServerConfig | undefined
  /** Counts each start: a loop from an earlier one sees it moved on, and stops. */
  run: number
  /** The start that is connecting or connected now, or 0 when no link is up. */
  liveRun: number
  /** Whether the link stopped on something trying again can't help, as a refused key. */
  isHalted: boolean
  /** Whether a session ended in this process: a resume or a clear then goes on without a fresh start. */
  hasSessionEnded: boolean
  /** This session's id at the server, or empty when no link is up. */
  target: string
  /** This session's own mark, which a device signs with its answers: see session-mark.ts. Empty before the first connection. */
  mark: string
  /** The folder the server knows this session's project by; empty before the first connection. */
  project: string
  /** The project's repository, `github.com/owner/name`, when the server was told it: only then is feedback on its documents taken. Empty otherwise. */
  repository: string
  /** The folder the session's working copy is in, which documents are named from; empty when it is in none. */
  topLevel: string
  /** Where the session belonged when the link was last started, or when it was last seen to have moved; undefined before the first start. */
  place: SessionPlace | undefined
  /** The session owner's name, as the server gave it on connecting; empty when it gives none. */
  owner: string
  /** What the server's formats were found to be against this code's, said by `/docket server`; empty when they match. */
  formatsNote: string
  /** Why comments on documents could not be taken when last tried, said by `/docket server`; empty when they could. */
  feedbackNote: string
  /** Whether this session's project was left out when last looked at; undefined before the first look. */
  leftOut: boolean | undefined
  /** The server's devicesAt last seen on this link: the device list is read again when it rises. */
  devicesAt: number | undefined
  /** How many stakeholder questions the server last said wait to be sent; undefined for a server that doesn't say. */
  toSend: number | undefined
  /** The server's mark of what this session may see of other projects' dockets: empty when it may see none, undefined for a server that doesn't say. */
  dockets: string | undefined
  /**
   * A key the server issued that CC-Docket couldn't store, held here for the
   * pane to show until the person has pasted it. Not in `$.state`, where any
   * installed plugin may read any value: here only this mod can, and a
   * reload forgets it.
   */
  keyToPaste: string
} = {
  config: undefined,
  run: 0,
  liveRun: 0,
  isHalted: false,
  hasSessionEnded: false,
  target: '',
  mark: '',
  project: '',
  repository: '',
  topLevel: '',
  place: undefined,
  owner: '',
  formatsNote: '',
  feedbackNote: '',
  leftOut: undefined,
  devicesAt: undefined,
  toSend: undefined,
  dockets: undefined,
  keyToPaste: '',
}

export type ServerConfig = { url: string; key: string }

export const SERVER_API = 1
/**
 * The fingerprint of the message formats this code was written against: the
 * server's own, from the copy of its types. Typed as that copy's, so copying
 * the types again without updating this fails the type check.
 */
const SERVER_FORMATS: typeof FORMATS = '22ce1cc8d87b6fd9'

/** How long the server is asked to hold the request; its own limit is 90 s. */
export const SERVER_WAIT = 60
export const SERVER_BACKOFF = [2000, 5000, 15000, 30000, 60000]
export const SERVER_TITLE = 500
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

export const configOf = (options: Record<string, unknown>): ServerConfig | undefined => {
  const url = typeof options.serverUrl === 'string' ? options.serverUrl.trim().replace(/\/+$/, '') : ''
  const key = typeof options.serverKey === 'string' ? options.serverKey.trim() : ''

  return /^https?:\/\/\S+$/.test(url) && key !== '' ? { url, key } : undefined
}

/** Where the server's page shows one question, opened, or the whole page while the link is down. Nothing without a server. */
export const pageOf = (id: string): string | undefined =>
  connection.config === undefined
    ? undefined
    : `${connection.config.url}/docket${connection.target === '' ? '' : `#i/${encodeURIComponent(connection.target)}/${encodeURIComponent(id)}`}`

/** The server takes no control characters, nor characters that reorder text: they are dropped, and lengths capped. */
export const forServer = <T,>(value: T, max = SERVER_TEXT): T => cleanForServer(value, max) as T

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

export async function setServerStatus($: EngineInterface, state: ServerStatus['state'], detail = ''): Promise<void> {
  await update($, serverStatus, () => ({ state, detail }))
}

/** This computer's name once found: it doesn't change within a session. */
let knownMachine: string | undefined

/** One program's first line of output, or nothing if it can't be run or says nothing. */
async function firstLineOf($: EngineInterface, argv: string[]): Promise<string | undefined> {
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
export async function machineName($: EngineInterface): Promise<string> {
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
export async function askServer(
  $: EngineInterface,
  config: ServerConfig,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  timeoutMs = 20000,
): Promise<{ status: number; json: Record<string, unknown> }> {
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
export const failureOf = (status: number, json: Record<string, unknown>): string => {
  const detail = typeof json.detail === 'string' ? json.detail : ''

  return status === 401
    ? 'The server refused the key. Check the key in the plugin settings.'
    : status >= 300 && status < 400
      ? `The server answered ${status}, sending CC-Docket elsewhere, which it doesn't follow. Set the address it moved to.`
      : `The server answered ${status}${detail === '' ? '' : `: ${oneLine(detail, 200)}`}.`
}

/** The fields a 422 says the server doesn't know (`extra_forbidden`), by name. */
export const unknownFieldsOf = (json: Record<string, unknown>): string[] =>
  (Array.isArray(json.detail) ? json.detail : [])
    .filter((one): one is { type: string; loc: unknown[] } =>
      typeof one === 'object' && one !== null && (one as { type?: unknown }).type === 'extra_forbidden' && Array.isArray((one as { loc?: unknown }).loc))
    .map(one => String(one.loc[one.loc.length - 1]))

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

/**
 * Changes a value in the store every session shares, by a versioned read and
 * write, tried again if another session wrote in between. A read that fails
 * throws, so nothing is written over what couldn't be read.
 */
export async function changeStored($: EngineInterface, key: string, change: (value: unknown) => unknown): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const held = (await $.store.get(key, { isVersioned: true })) as { value: unknown; version: number }
    const { isSet } = await $.store.set(key, change(held.value), { ifVersion: held.version })

    if (isSet) {
      return
    }
  }

  throw new Error(`Another session kept changing ${key}; nothing was written.`)
}

/** What a server says of itself: what it takes that an older one would refuse, and how its formats differ, in words, or empty. */
export type Health = { takes: string[]; note: string }

/**
 * Asked before a session connects: a server refuses a message with a field it
 * doesn't know. A difference in formats is noted, not refused: most changes
 * add something either side can pass over.
 */
export async function healthOf($: EngineInterface, config: ServerConfig): Promise<Health> {
  const { status, json } = await askServer($, config, 'GET', '/v1/health')

  if (status === 404) {
    return { takes: [], note: 'The server is older than this CC-Docket and says nothing of its formats; update Eponine.' }
  }

  if (status !== 200) {
    return { takes: [], note: '' }
  }

  return {
    takes: Array.isArray(json.takes) ? json.takes.filter((one): one is string => typeof one === 'string') : [],
    note:
      typeof json.formats !== 'string' || json.formats === SERVER_FORMATS
        ? ''
        : `This CC-Docket's server formats (${SERVER_FORMATS}) differ from the server's (${oneLine(json.formats, 32)}); update one or the other.`,
  }
}
