// Turning the link on and off, for this computer or for one project.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { changes, wakeDocket } from '../changes'
import { nextChange } from '../mods'
import { normalizeRoot } from '../projects'
import { readQuestions } from '../queue'
import {
  addressProblemOf,
  askServer,
  changeStored,
  connection,
  setServerStatus,
} from './connection'
import { runServer } from './link'
import { isSamePlace, isSpare, placeNow, projectAt } from './place'
import { offerFeedbackTool } from './feedback'
import { offerStakeholderTool } from './stakeholders'
import type { SessionPlace } from './place'
import { SERVER_KEY, saveSetting } from '../settings'
import { START } from '../start'

// The session's state read or written here. Each file has to name its own.
const usesServer = atom({ plugin: 'cc-docket', key: 'usesServer' } as const, START.usesServer)

const SERVER_LEFT_OUT_KEY = 'server:leftOut'
const UNTOLD = "CC-Docket couldn't tell whether this project is left out, so it sends nothing."

/** The status of a session that waits for a project, and is not listed meanwhile. */
export const SPARE = 'waits for a project'

type Project = { root: string; isProject: boolean }

async function projectFor($: EngineInterface, folder: string): Promise<Project> {
  const project = await projectAt($, folder)

  return project === null ? { root: normalizeRoot(folder), isProject: false } : { root: project, isProject: true }
}

/** This session's project for leaving it out, by the shared rule, else its folder. */
export async function projectHere($: EngineInterface): Promise<Project> {
  return projectFor($, (await placeNow($, connection.place)).folder)
}

/** Roots are compared without case on Windows and macOS, as the shared rule says. */
const isSameRoot = (one: string, other: string, isCaseless: boolean): boolean =>
  isCaseless ? one.toLowerCase() === other.toLowerCase() : one === other

async function isCaselessHere($: EngineInterface, root: string): Promise<boolean> {
  return /^([A-Za-z]:|\\\\)/.test(root) || (await $.session.machine()).sysname === 'Darwin'
}

/** The left-out roots. Throws when the store can't be read: an unread list must never read as "none left out". */
async function readLeftOut($: EngineInterface): Promise<string[]> {
  return asRoots(await $.store.get(SERVER_LEFT_OUT_KEY))
}

const asRoots = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string').slice(0, 500) : []

/** Whether this session's project is left out of the server, or the one a shell `cd` has taken it into. */
export async function isLeftOutHere($: EngineInterface): Promise<boolean> {
  const leftOut = await readLeftOut($)

  for (const folder of new Set([(await placeNow($, connection.place)).folder, await $.session.root(), await $.session.cwd()])) {
    const { root } = await projectFor($, folder)
    const isCaseless = await isCaselessHere($, root)

    if (leftOut.some(one => isSameRoot(one, root, isCaseless))) {
      return true
    }
  }

  return false
}

/** Leaves this session's project out, or brings it back. Answers what was done, in words. */
export async function setLeftOutHere($: EngineInterface, isOut: boolean): Promise<string> {
  const { root, isProject } = await projectHere($)
  const isCaseless = await isCaselessHere($, root)
  const what = isProject ? `the project **${root}**` : `the folder **${root}** (it is in no git repository or beads project)`
  await changeStored($, SERVER_LEFT_OUT_KEY, value => {
    const others = asRoots(value).filter(one => !isSameRoot(one, root, isCaseless))

    return isOut ? [...others, root] : others
  })
  connection.leftOut = isOut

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
export async function followLeftOut($: EngineInterface): Promise<void> {
  const known = connection.leftOut
  const isOut = await isLeftOutHere($)

  // Left out, brought back or moved here while that was looked up: what was
  // read may be from before, and this session has followed the change already.
  if (connection.leftOut !== known) {
    return
  }

  if (connection.leftOut === undefined || isOut === connection.leftOut) {
    connection.leftOut = isOut

    return
  }

  connection.leftOut = isOut

  if (await read($, usesServer)) {
    await (isOut ? stopServer($, true) : startServer($))
  }
}

let following: Promise<void> = Promise.resolve()

/**
 * Follows the session to where it was moved: the link stops if that project is
 * left out, and otherwise connects anew, which tells the server the project.
 * One at a time, so whoever waits for this knows the move has been followed.
 */
export function followMove($: EngineInterface): Promise<void> {
  const follow = async (): Promise<void> => {
    const known = connection.place

    if (connection.config === undefined || known === undefined) {
      return
    }

    const place = await placeNow($, known)

    // The same, or a start came between and has looked for itself.
    if (isSamePlace(place, known) || connection.place !== known) {
      return
    }

    connection.place = place

    if (connection.isHalted || !(await read($, usesServer))) {
      return
    }

    const isOut = await isLeftOutHere($).catch(() => undefined)

    if (isOut === false) {
      await startServer($)

      return
    }

    connection.leftOut = isOut
    await stopServer($, true)
    await (isOut === true ? setServerStatus($, 'off', 'left out') : setServerStatus($, 'error', UNTOLD))
  }
  const done = following.then(follow)
  following = done.catch(() => undefined)

  return done
}

/**
 * Starts the link if it should be on and nothing holds it up. A session that
 * ends in this process and goes on as another, by a resume or a clear, took
 * the link down with it and has no start of its own; and a start that failed
 * before the link was up is tried again here. A refused key is not.
 */
export async function keepServerUp($: EngineInterface): Promise<void> {
  if (connection.config !== undefined && connection.liveRun === 0 && !connection.isHalted && connection.leftOut !== true && (await read($, usesServer))) {
    await startServer($)
  }
}
/** Starts the link if it is set up and on; stops any earlier one. */
export async function startServer($: EngineInterface): Promise<void> {
  connection.run += 1
  const run = connection.run
  connection.liveRun = run
  connection.isHalted = false

  try {
    if (await mayStartServer($, run)) {
      // One the app keeps ready isn't listed until it has a project, or
      // something in its queue that the person must see.
      if (connection.place !== undefined && isSpare(connection.place) && (await readQuestions($)).length === 0) {
        await waitAsSpare($, run)
      } else {
        void runServer($, run).catch(() => undefined)
      }

      // The link does without it.
      await offerStakeholderTool($).catch(() => undefined)
      await offerFeedbackTool($).catch(() => undefined)

      return
    }
  } catch (error) {
    if (connection.liveRun === run) {
      connection.liveRun = 0
    }

    throw error
  }

  // Not started, and no later start under way.
  if (connection.liveRun === run) {
    connection.liveRun = 0
  }
}

/** Leaves the link down until something is queued. `followMove` starts it once the session has a project. */
async function waitAsSpare($: EngineInterface, run: number): Promise<void> {
  if (run !== connection.run) {
    return
  }

  await setServerStatus($, 'off', SPARE)

  const waiting = async (): Promise<void> => {
    while (run === connection.run) {
      // Noted first, so that a change while the queue is read isn't missed.
      const { revision } = changes

      if ((await readQuestions($)).length > 0) {
        if (run === connection.run) {
          await startServer($)
        }

        return
      }

      if (revision === changes.revision) {
        await nextChange(undefined)
      }
    }
  }
  void waiting().catch(() => undefined)
}

/** Whether this start may go ahead. When it may not, the status says why. */
async function mayStartServer($: EngineInterface, run: number): Promise<boolean> {
  connection.target = ''

  if (connection.config === undefined || !(await read($, usesServer))) {
    await setServerStatus($, 'off', connection.config === undefined ? 'not set up' : '')

    return false
  }

  const problem = addressProblemOf(connection.config.url)

  if (problem !== undefined) {
    connection.isHalted = true
    await setServerStatus($, 'error', problem)

    return false
  }

  // A project left out never connects. If that can't be told, nothing is
  // sent: the person may have left this project out.
  let place: SessionPlace | undefined

  try {
    place = await placeNow($, connection.place)
    connection.place = place
    connection.leftOut = await isLeftOutHere($)
  } catch {
    await setServerStatus($, 'error', UNTOLD)

    return false
  }

  if (connection.leftOut) {
    await setServerStatus($, 'off', 'left out')

    return false
  }

  // Started again while those reads waited: the later start runs, not this one.
  // Moved meanwhile: what was looked at is not where the session is now, and
  // `followMove` starts it from there.
  return run === connection.run && connection.place === place
}

/** How long the end of a session, or a command, waits for the server to hear that it is over. */
const END_MS = 3000

export async function stopServer($: EngineInterface, isEnding: boolean): Promise<void> {
  const config = connection.config
  const target = connection.target
  connection.run += 1
  connection.liveRun = 0
  connection.target = ''
  wakeDocket()
  // Off from here on, whatever the server says to it: a late reply must not
  // overwrite the status of a link turned on again meanwhile.
  await setServerStatus($, 'off', '')

  if (isEnding && config !== undefined && target !== '') {
    await askServer($, config, 'POST', `/v1/targets/${target}/end`, undefined, END_MS).catch(() => undefined)
  }
}

export async function saveServer($: EngineInterface, isOn: boolean): Promise<void> {
  await update($, usesServer, () => isOn, { lasts: 'transcript' })
  await saveSetting($, SERVER_KEY, isOn)

  if (isOn) {
    await startServer($)
  } else {
    await stopServer($, true)
  }
}
