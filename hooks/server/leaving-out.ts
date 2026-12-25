// Turning the link on and off, for this computer or for one project.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { wakeDocket } from '../changes'
import { holdsBeads, normalizeRoot, projectRootFrom } from '../projects'
import {
  addressProblemOf,
  askServer,
  changeStored,
  connection,
  setServerStatus,
} from './connection'
import { runServer } from './link'
import { offerStakeholderTool } from './stakeholders'
import { SERVER_KEY, saveSetting } from '../settings'
import { START } from '../start'

// The session's state read or written here. Each file has to name its own.
const usesServer = atom({ plugin: 'cc-docket', key: 'usesServer' } as const, START.usesServer)

const SERVER_LEFT_OUT_KEY = 'server:leftOut'

/** This session's project for leaving it out: its root by the shared rule, else its folder. */
export async function projectHere($: EngineInterface): Promise<{ root: string; isProject: boolean }> {
  const cwd = await $.session.cwd()
  const mainRoot = (await $.session.repo())?.root ?? null
  const project = await projectRootFrom(mainRoot, cwd, folder => holdsBeads(folder, path => $.fs.exists(path)))

  return project === null ? { root: normalizeRoot(cwd), isProject: false } : { root: project, isProject: true }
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

/** Whether this session's project is left out of the server. */
export async function isLeftOutHere($: EngineInterface): Promise<boolean> {
  const { root } = await projectHere($)
  const isCaseless = await isCaselessHere($, root)

  return (await readLeftOut($)).some(one => isSameRoot(one, root, isCaseless))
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
  const isOut = await isLeftOutHere($)

  if (connection.leftOut === undefined || isOut === connection.leftOut) {
    connection.leftOut = isOut

    return
  }

  connection.leftOut = isOut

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
      void runServer($, run).catch(() => undefined)
      // The link does without it.
      await offerStakeholderTool($).catch(() => undefined)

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
  try {
    connection.leftOut = await isLeftOutHere($)
  } catch {
    await setServerStatus($, 'error', "CC-Docket couldn't tell whether this project is left out, so it sends nothing.")

    return false
  }

  if (connection.leftOut) {
    await setServerStatus($, 'off', 'left out')

    return false
  }

  // Started again while those reads waited: the later start runs, not this one.
  return run === connection.run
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
