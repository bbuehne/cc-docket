// Signing this computer in to a server by a code, and `/docket server`.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { connection, failureOf, forServer, machineName } from './connection'
import { SPARE, isLeftOutHere, projectHere } from './leaving-out'
import { SERVER_KEY, saveSetting } from '../settings'
import { START } from '../start'
import { oneLine } from '../text'
import type { DeviceStartIn, DeviceTokenIn } from '../../types/docket-server'
import type { SignIn } from '../../types'

// The session's state read or written here. Each file has to name its own.
const usesServer = atom({ plugin: 'cc-docket', key: 'usesServer' } as const, START.usesServer)
const serverStatus = atom({ plugin: 'cc-docket', key: 'serverStatus' } as const, START.serverStatus)
const serverWarning = atom({ plugin: 'cc-docket', key: 'serverWarning' } as const, START.serverWarning)
const pendingDevices = atom({ plugin: 'cc-docket', key: 'pendingDevices' } as const, START.pendingDevices)
const signIn = atom({ plugin: 'cc-docket', key: 'signIn' } as const, START.signIn)

/** How Claude Code knows this plugin, for `claude plugin configure`. */
const PLUGIN_ID = 'cc-docket@cc-docket'
let signInRun = 0

/** A call to the server before there is a key: sign-in only. */
async function askServerOpen(
  $: EngineInterface,
  url: string,
  path: string,
  body: DeviceStartIn | DeviceTokenIn,
): Promise<{ status: number; json: Record<string, unknown> }> {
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

async function setSignIn($: EngineInterface, change: Partial<SignIn>): Promise<void> {
  await update($, signIn, was => ({ ...was, ...change }))
}

/** Starts a sign-in, and answers what the person should do, or why it couldn't start. */
export async function startSignIn($: EngineInterface, url: string): Promise<string> {
  const run = (signInRun += 1)
  const machine = await machineName($)
  const label = forServer(oneLine(`Claude Code on ${machine}`, 200))
  connection.keyToPaste = ''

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

async function pollSignIn(
  $: EngineInterface,
  run: number,
  url: string,
  deviceCode: string,
  interval: number,
  expiresIn: number,
): Promise<void> {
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
async function storeSignInKey($: EngineInterface, run: number, url: string, key: string): Promise<void> {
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

  connection.keyToPaste = key
  await setSignIn($, { state: 'paste', detail: why })
}

/** On for every session, from its next load, once the address and key are in the settings. */
async function turnServerOnLater($: EngineInterface): Promise<void> {
  await update($, usesServer, () => true, { lasts: 'transcript' })
  await saveSetting($, SERVER_KEY, true)
}

export async function cancelSignIn($: EngineInterface): Promise<void> {
  signInRun += 1
  connection.keyToPaste = ''
  await setSignIn($, { state: 'idle', userCode: '', verificationUri: '', detail: '' })
}

/** The person says they pasted the address and key: on from the next load. */
export async function pastedSignIn($: EngineInterface): Promise<void> {
  await turnServerOnLater($)
  await cancelSignIn($)
}

export const SERVER_SETUP =
  'Connect with `/docket server connect <address>`: you approve a code on your server\'s page, and its key goes to secure storage. Or set the address and a session key in the plugin\'s settings: `/plugin`, then CC-Docket. Never paste a key into the chat.'

export async function serverSummary($: EngineInterface): Promise<string> {
  const isOn = await read($, usesServer)
  const status = await read($, serverStatus)

  if (connection.config === undefined) {
    return `Your server is **${isOn ? 'on' : 'off'}**, and not set up. ${SERVER_SETUP}`
  }

  const host = connection.config.url.replace(/^https?:\/\//, '')

  if (isOn && (await isLeftOutHere($).catch(() => false))) {
    const { root } = await projectHere($)

    return `Your server is **on** for this computer, but this project is left out (${root}): its sessions don't connect or send their queue. \`/docket server on here\` brings it back.`
  }

  if (isOn && status.state === 'off' && status.detail === SPARE) {
    return `Your server is **on** for this computer. This session waits for a project, so ${host} doesn't list it yet. It connects once it is opened in one, or once Claude queues something.`
  }

  const state =
    status.state === 'on' ? `connected to ${host}`
    : status.state === 'stuck' ? `connected to ${host}, but your latest questions aren't reaching it: ${status.detail}`
    : status.state === 'connecting' ? `connecting to ${host}`
    : status.state === 'error' ? `not connected: ${status.detail}`
    : `off; set up for ${host}`

  const then = !isOn
    ? '`/docket server on` connects this session.'
    : status.state === 'error'
      ? 'Nothing is sent until it connects.'
      : status.state === 'stuck'
      ? 'It is tried again every minute or so. Answers given there still come back here.'
      : 'Your questions, in full, go to it, and answers given there come back here.'

  const note = isOn && status.state === 'on' ? [connection.formatsNote, connection.feedbackNote].filter(Boolean).map(one => ` ${one}`).join('') : ''

  const waiting = (await read($, pendingDevices)).length
  const devices = waiting === 0 ? '' : ` ${waiting === 1 ? 'A device waits' : `${waiting} devices wait`} for you to trust it before its answers are taken: \`/docket devices\`.`

  // Said once here: where no pane is drawn, there is nothing to close it with.
  const warning = await read($, serverWarning)

  if (warning !== '') {
    await update($, serverWarning, () => '', { lasts: 'transcript' })
  }

  return `${warning === '' ? '' : `**Warning.** ${warning}\n\n`}Your server is **${isOn ? 'on' : 'off'}**: ${state.replace(/\.$/, '')}. ${then}${note}${devices}`
}
