// `/docket` with a setting or a server word. The rest is in commands.ts.

import { atom, read, update } from 'claude-code'
import type { CommandRunInput, CommandRunResult, EngineInterface } from 'claude-code'
import { runText } from './commands'
import { loadTextSize } from './follow'
import { TEST_DELAY_MS, pushNotice } from './notify'
import { openPane } from './placement'
import { forgetDevice, pruneDevices, trustDevice } from './server/apply'
import { addressProblemOf, connection } from './server/connection'
import { FINGERPRINT, devicesSummary, keepDevice } from './server/devices'
import { keepServerUp, saveServer, setLeftOutHere } from './server/leaving-out'
import { SERVER_SETUP, cancelSignIn, serverSummary, startSignIn } from './server/sign-in'
import { elsewhereText, survey } from './sessions'
import { setOff } from './settings'
import { runSetting } from './settings-table'
import { START } from './start'
import { oneLine } from './text'

// The session's state read or written here. Each file has to name its own.
const hidesOthers = atom({ plugin: 'cc-docket', key: 'hidesOthers' } as const, START.hidesOthers)
const lastActAt = atom({ plugin: 'cc-docket', key: 'lastActAt' } as const, START.lastActAt)
const lastNotice = atom({ plugin: 'cc-docket', key: 'lastNotice' } as const, START.lastNotice)

export async function runDocket($: EngineInterface, e: CommandRunInput): Promise<CommandRunResult> {
  const word = e.args.trim().toLowerCase()
  const typedAt = await $.clock.now()
  await update($, lastActAt, () => typedAt)

  const [verb = '', value = ''] = word.split(/\s+/)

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

    if (value === 'on' && connection.config === undefined) {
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

  if (verb === 'notify' && value === 'test') {
    // Claude Code withholds a notification from someone at the terminal, so
    // the test leaves time to look away.
    $.clock.after(TEST_DELAY_MS, () => {
      void pushNotice($, 'CC-Docket test: this is what a question that stops Claude looks like.')
    })

    return {
      text: `A test notification goes out in ${TEST_DELAY_MS / 1000} seconds. Claude Code holds one back while you are at this terminal, so switch to another window or lock your phone now. Afterwards \`/docket notify\` says what became of it.`,
    }
  }

  const setting = await runSetting($, verb, value)

  if (setting !== undefined) {
    // Asked how notifications stand, it says what became of the last one too.
    const last = verb === 'notify' && !setting.hasChanged ? await read($, lastNotice) : ''

    return { text: last === '' ? setting.text : `${setting.text} Last time, ${last}.` }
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
}
