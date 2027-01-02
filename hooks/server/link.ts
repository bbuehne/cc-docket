// Keeping up the link: connecting, sending the queue, and waiting for answers.

import { atom, read } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { changes, wakeDocket } from '../changes'
import { docketItemsOf, nextChange } from '../mods'
import { topLevelFrom } from '../projects'
import { readQuestions } from '../queue'
import { send } from '../sending'
import { applyOnce, heldForTrust, pruneDevices, sayWaiting, serverApplying, takeLeft } from './apply'
import {
  SERVER_API,
  SERVER_BACKOFF,
  SERVER_WAIT,
  askServer,
  changeStored,
  connection,
  failureOf,
  forServer,
  healthOf,
  machineName,
  refusalOf,
  setServerStatus,
  unknownFieldsOf,
} from './connection'
import type { Health, ServerConfig } from './connection'
import { asDeviceRecord, followDevicesAt } from './devices'
import { noteDockets } from './dockets'
import { hearFeedback, offerFeedbackTool, repositoryOf, sendDocuments } from './feedback'
import { nudgeUploads, runUploads } from './files'
import { noteAsked } from './left'
import { sweepPassed } from './passed-files'
import { hasMovedFrom, projectAt } from './place'
import type { SessionPlace } from './place'
import { briefOnDecisions, hearDecisions, hearPassedOn, noteToSend } from './stakeholders'
import { SERVER_TARGETS_KEY, markOfSession } from './session-mark'
import { decidedOf, noteWords, serverItemOf } from './words'
import { SERVER_ID, asServerResponse } from './responses'
import type { ServerResponse } from './responses'
import { folderOf } from '../sessions'
import { START } from '../start'
import { oneLine } from '../text'
import type { ConnectIn } from '../../types/docket-server'

// The session's state read or written here. Each file has to name its own.
const history = atom({ plugin: 'cc-docket', key: 'history' } as const, START.history)
const drafts = atom({ plugin: 'cc-docket', key: 'drafts' } as const, START.drafts)

class ServerStop extends Error {}

/** The most items one send may carry (`QueueIn.items`, `maxItems`). */
const SERVER_ITEMS = 500

/** The most responses taken from one read. Far more than anyone has waiting: a server with more isn't passing on answers. */
const SERVER_RESPONSES = 500

/**
 * How often the server may be asked, at most: a read normally stays open for a
 * minute or until there is an answer. One that comes back at once, over and
 * over, would otherwise be asked again as fast as the network goes.
 */
const TURNS = 30
const TURNS_MS = 30000
const TURNS_PAUSE_MS = 5000

/** How often it is looked at whether the server still keeps the files stakeholders sent in, besides at each connection. */
const SWEEP_MS = 6 * 60 * 60 * 1000

/** After how many failed sends of the queue in a row the person is told. */
const MISSES_TOLD = 3

/**
 * The name Eponine titles notifications about CC-Docket's items with. A server
 * keeps it per person and tool; one older than the field refuses it, and is
 * asked again without it (see connectToServer).
 */
const SERVICE_NAME = 'Docket'

/** What this version applies beyond what every version does: the server offers a person no more than that. */
const ACTIONS = ['change', 'decline']

/** The repository of the folder the session goes by, from its `origin`; the engine gives that without any sign-in in it. */
async function repositoryAt($: EngineInterface, folder: string, isInFolder: boolean): Promise<string | undefined> {
  const at = isInFolder ? await $.session.repo().catch(() => null) : await $.vcs.detect({ path: folder }).catch(() => null)

  return repositoryOf(at?.remote)
}

/** Introduces the session, and answers the id the server gives it; empty when the link was turned off first and nothing was sent. */
async function connectToServer($: EngineInterface, config: ServerConfig, { root, folder }: SessionPlace, { takes }: Health, isCurrent: () => boolean): Promise<string> {
  const machine = await machineName($)
  // Two roots: `repoRoot` the literal git top level (a linked worktree's own
  // folder), `project` the project by the shared rule (that worktree's main
  // repository, else a beads folder). The server keys projects by `project`.
  // All from the place that was looked for among the left-out projects before
  // this start, not from where the shell happens to be.
  const project = await projectAt($, folder)
  const isInFolder = folder === (await $.session.cwd())
  const topLevel = await topLevelFrom(() => $.vcs.detect({ path: folder }), isInFolder ? ((await $.session.repo())?.root ?? null) : null)
  const repository = takes.includes('feedback') ? await repositoryAt($, folder, isInFolder) : undefined
  const session = await $.session.id()
  const mark = await markOfSession($, session)
  const connect: ConnectIn = {
    api: SERVER_API,
    tool: 'cc-docket',
    session,
    name: forServer(oneLine(folderOf(folder), 200)),
    cwd: forServer(oneLine(folder, 1024)),
    root: forServer(oneLine(root, 1024)),
    repoRoot: topLevel === null ? null : forServer(oneLine(topLevel, 1024)),
    project: project === null ? null : forServer(oneLine(project, 1024)),
    machine: forServer(oneLine(machine, 200)),
    service: { name: SERVICE_NAME },
    ...(takes.includes('actions') ? { actions: ACTIONS } : {}),
    ...(takes.includes('origin') ? { origin: mark } : {}),
    ...(repository === undefined ? {} : { repository }),
  }

  if (!isCurrent()) {
    return ''
  }

  connection.mark = mark
  connection.repository = repository ?? ''
  connection.topLevel = topLevel ?? ''

  const belongsTo = connect.project ?? connect.repoRoot ?? connect.root
  connection.project = belongsTo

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
  connection.owner = typeof json.person === 'string' ? oneLine(json.person, 40) : ''
  connection.devicesAt = undefined
  await followDevicesAt($, config, json.devicesAt)

  if (!SERVER_ID.test(json.target)) {
    throw new ServerStop('The server gave this session an id CC-Docket cannot use. Check the server address.')
  }

  await claimTarget($, json.target, connect.session)
  await briefOnDecisions($, json.decisions, belongsTo)
  await noteToSend($, json.drafts)
  await noteDockets($, config, json.target, json.dockets)
  await offerFeedbackTool($).catch(() => undefined)

  return json.target
}

const SERVER_TARGETS = 1000
/**
 * How many ids one session may be given. A server that lost its data gives a
 * new one, which is rare. Without a limit it could give so many that another
 * session's id drops off the end of the list, and then give that one out too.
 */
const TARGETS_EACH = 10

/**
 * Holds the server to one id per session. A signed answer names the session it
 * is for by this id alone, so a server that gave two sessions the same one
 * could pass an answer meant for the first off on the second, where `q1` is
 * another question. A session that resumes has the id it had, and may.
 */
async function claimTarget($: EngineInterface, target: string, session: string): Promise<void> {
  const ownerIn = (value: unknown): unknown => {
    const record = asDeviceRecord(value)

    return Object.hasOwn(record, target) ? record[target] : undefined
  }
  let owner = ownerIn(await $.store.get(SERVER_TARGETS_KEY))

  if (owner === undefined) {
    await changeStored($, SERVER_TARGETS_KEY, value => {
      owner = ownerIn(value) ?? session

      if (Object.values(asDeviceRecord(value)).filter(one => one === session).length >= TARGETS_EACH) {
        throw new ServerStop('The server keeps giving this session new ids, so the link is off. A server that works as it should gives a session one and keeps to it.')
      }

      return Object.fromEntries([...Object.entries(asDeviceRecord(value)).filter(([one]) => one !== target), [target, owner]].slice(-SERVER_TARGETS))
    })
  }

  if (owner !== session) {
    throw new ServerStop("The server gave this session an id that belongs to another session on this computer. An answer signed for that session could then be taken for this one, so the link is off. A server that works as it should doesn't do this.")
  }
}

/** One run of the link to the server: what belongs to it alone, so an earlier run can't touch a later one's. */
export type Link = {
  config: ServerConfig
  /** Where the session belonged as this run began: once it has moved from there, this run sends nothing more. */
  place: SessionPlace
  /** The id the server gave this session; empty until connected, and again when the server forgets it. */
  target: string
  /** The queue's revision as last sent, or -1: while it isn't the present one, there is something to send. */
  sent: number
  /** The send under way: the next waits for it, so an older queue can't land after a newer one. */
  sending: Promise<unknown>
  /** Whether the server takes the decisions that can still be changed. */
  takesDecided: boolean
  isCurrent: () => boolean
}

/** Sends the queue as it stands. Answers the server's status, or 0 when the link was turned off and nothing was sent. */
function sendQueueToServer($: EngineInterface, link: Link): Promise<number> {
  const send = async (): Promise<number> => {
    // Noted before the queue is read: a change during the send is then seen
    // as one not sent yet.
    const revision = changes.revision
    // The server takes at most 500 at once; a queue longer than that sends its first 500.
    const questions = await readQuestions($)
    const items = docketItemsOf(questions, await read($, drafts)).map(serverItemOf).slice(0, SERVER_ITEMS)

    const decided = link.takesDecided ? decidedOf(await read($, history), questions) : []

    // Noted before they go, so no answer can come to words not noted yet.
    await noteWords($, items, decided)
    // Failing that, only a vote given after this session has ended is lost on
    // Claude, and the person is told: no reason not to ask.
    await noteAsked($, link.target, items, questions).catch(() => undefined)

    // Moved, perhaps to a project left out: `followMove` looks, and starts anew.
    if (await hasMovedFrom($, link.place)) {
      return 0
    }

    // Turned off meanwhile: nothing more is sent, from the moment it is. The
    // last thing looked at before the send, with nothing waited for between.
    if (!link.isCurrent() || link.target === '') {
      return 0
    }

    const { status, json } = await askServer($, link.config, 'PUT', `/v1/targets/${link.target}/items`, link.takesDecided ? { items, decided } : { items })

    // Refused as it is, as by a server put back to an older version: what waits
    // matters more, and goes without them until this session connects anew.
    if ((status === 422 || status === 413) && link.takesDecided) {
      link.takesDecided = false

      return send()
    }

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

/** How long one answer may hold up the next. */
const APPLYING_MS = 1500

/** Applies one response and reports what became of it, or that it waits for its device to be trusted. */
async function settleResponse($: EngineInterface, config: ServerConfig, target: string, response: ServerResponse): Promise<void> {
  try {
    if ((await applyOnce($, config, target, response)) === 'held') {
      // Offered again only when this session connects anew.
      await sayWaiting($, config, target, response.id)
    }
  } finally {
    serverApplying.delete(response.id)
  }
}

/** Takes what the server holds for this session, applies each once, and reports each outcome. */
async function takeFromServer($: EngineInterface, link: Link): Promise<number> {
  const { config, target, isCurrent } = link
  const { status, json } = await askServer($, config, 'GET', `/v1/targets/${target}/responses?wait=${SERVER_WAIT}${connection.toSend === undefined ? '' : `&drafts=${connection.toSend}`}${connection.dockets === undefined ? '' : `&dockets=${encodeURIComponent(connection.dockets)}`}`, undefined, (SERVER_WAIT + 15) * 1000)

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

  await noteToSend($, json.drafts)
  await noteDockets($, config, target, json.dockets)
  await followDevicesAt($, config, json.devicesAt)
  await pruneDevices($).catch(() => undefined)
  const given = Array.isArray(json.responses) ? json.responses.slice(0, SERVER_RESPONSES) : []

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
    // One after another, in the order they were given. But not for longer than
    // this: by then it has left the queue and waits only for Claude, which in
    // a long tool call takes it late. The next ones must not wait for that.
    const applying = settleResponse($, config, target, response)
    await Promise.race([applying, $.clock.sleep(APPLYING_MS)])
    // If it fails after that, the server offers it again.
    void applying.catch(() => undefined)
  }

  if (isCurrent()) {
    // Not waited for: while Claude is in a long tool call it takes a message
    // late, and the answers that arrive meanwhile must still be read.
    void hearDecisions($, config, target, json.decisions)
      .then(() => hearPassedOn($, config, target, json.passedOn))
      .catch(() => undefined)
    void hearFeedback($, config, target, json.feedback).catch(() => undefined)
    void takeLeft($, config, target, json.left).catch(() => undefined)
  }

  return status
}

/**
 * The session's link to the server for as long as it stays on: connect, send
 * the queue, then take answers as they come, sending the queue again at each
 * change. A failure waits a little longer each time and tries again; a refused
 * key stops it, since trying again can't help.
 */
export async function runServer($: EngineInterface, run: number): Promise<void> {
  const config = connection.config
  let failures = 0
  // How many times running the server has said it doesn't know this session.
  let forgotten = 0
  const isCurrent = () => run === connection.run

  const place = connection.place

  if (config === undefined || place === undefined) {
    return
  }

  const link: Link = { config, place, target: '', sent: -1, sending: Promise.resolve(), takesDecided: false, isCurrent }
  // Set in both places, and only by the run that is current: what acts
  // outside this loop (trusting a device, turning the link off) reads the one
  // above.
  const setTarget = (target: string): void => {
    link.target = target
    connection.target = target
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
    let isTold = false

    while (isCurrent()) {
      if (link.target === '' || link.sent === changes.revision) {
        await nextChange(undefined)
      }

      await $.clock.sleep(misses === 0 ? 200 : SERVER_BACKOFF[Math.min(misses, SERVER_BACKOFF.length) - 1] ?? 60000)

      if (!isCurrent() || link.target === '' || link.sent === changes.revision) {
        misses = 0
        continue
      }

      let problem = ''
      const status = await sendQueueToServer($, link).catch((error: unknown) => {
        problem = error instanceof Error ? error.message : String(error)
      })
      misses = status === 200 ? 0 : misses + 1

      // Answers may still come while the queue doesn't get through: without
      // this it would go on reading as connected.
      if (isCurrent() && link.target !== '') {
        if (misses >= MISSES_TOLD && problem !== '') {
          isTold = true
          await setServerStatus($, 'stuck', oneLine(problem, 200))
        } else if (status === 200 && isTold) {
          isTold = false
          await setServerStatus($, 'on', config.url)
        }
      }
    }
    // Handled here: the engine going, at a reload, ends the waits above with an error.
  })().catch(() => undefined)

  const uploading = runUploads($, place, isCurrent).catch(() => undefined)

  let turns: number[] = []
  let sweptAt = 0

  while (isCurrent()) {
    try {
      if (link.target === '') {
        await setServerStatus($, 'connecting', config.url)
        const health = await healthOf($, config)

        if (!isCurrent()) {
          break
        }

        connection.formatsNote = health.note
        const target = await connectToServer($, config, place, health, isCurrent)

        if (!isCurrent()) {
          // Turned off while it connected, and not on again since: the server
          // is told this session is not there after all.
          if (connection.liveRun === 0 && target !== '') {
            await askServer($, config, 'POST', `/v1/targets/${target}/end`).catch(() => undefined)
          }

          break
        }

        link.takesDecided = health.takes.includes('decided')
        setTarget(target)
        const status = await sendQueueToServer($, link)

        if (!isCurrent()) {
          break
        }

        if (status === 404) {
          await connectAnew()
          continue
        }

        await setServerStatus($, 'on', config.url)
        nudgeUploads()
        void sendDocuments($).catch(() => undefined)
        sweptAt = 0
      }

      const began = await $.clock.now()

      if (sweptAt === 0 || began - sweptAt > SWEEP_MS) {
        sweptAt = began
        void sweepPassed($, config, link.target).catch(() => undefined)
      }

      const status = await takeFromServer($, link)
      const at = await $.clock.now()
      turns = [...turns.filter(one => at - one < TURNS_MS), at]

      if (turns.length > TURNS && isCurrent()) {
        await $.clock.sleep(TURNS_PAUSE_MS)
      }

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
        connection.isHalted = true
        connection.run += 1
        connection.target = ''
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

  if (connection.liveRun === run) {
    connection.liveRun = 0
  }

  wakeDocket()
  await pushing
  await uploading
}
