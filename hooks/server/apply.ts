// Taking the server's answers: each once, held while its device waits for trust,
// and reported back as it went.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import {
  EXTERNAL,
  docketAnswer,
  docketChange,
  docketDecline,
  docketDefer,
  docketDiscuss,
  docketFinish,
  docketKeep,
  docketSend,
  refusal,
} from '../mods'
import { readQuestions } from '../queue'
import { markOf, post } from '../sending'
import { askServer, changeStored, connection, forServer } from './connection'
import type { ServerConfig } from './connection'
import {
  DEVICES_KEY,
  DEVICES_REFUSED_KEY,
  asDeviceRecord,
  asFingerprints,
  countsAs,
  deviceName,
  readDevices,
  readDevicesStrict,
  readRefused,
} from './devices'
import { applyLeft, leftIn } from './left'
import type { Left } from './left'
import { saidIn } from './responses'
import type { ServerResponse } from './responses'
import { checkSigned, isOwnOf, keepNonce, noncesInFlight, originOf } from './signed'
import type { Checked } from './signed'
import { START } from '../start'
import { oneLine } from '../text'
import type { OutcomeIn } from '../../types/docket-server'
import type { DocketResult, Question } from '../../types'

// The session's state read or written here. Each file has to name its own.
const history = atom({ plugin: 'cc-docket', key: 'history' } as const, START.history)
const serverSeen = atom({ plugin: 'cc-docket', key: 'serverSeen' } as const, START.serverSeen)
const serverOutcomes = atom({ plugin: 'cc-docket', key: 'serverOutcomes' } as const, START.serverOutcomes)
const pendingDevices = atom({ plugin: 'cc-docket', key: 'pendingDevices' } as const, START.pendingDevices)
const unlistedDevices = atom({ plugin: 'cc-docket', key: 'unlistedDevices' } as const, START.unlistedDevices)

/** Responses being applied now, so that a second read of the server can't apply one twice. */
export const serverApplying = new Set<string>()

/**
 * Answers waiting here for their device to be trusted, by response id. Not
 * applied and not reported but as waiting: the server offers them again when
 * this session connects anew, and they wait again.
 */
export const heldForTrust = new Map<string, Held>()
/** `left` for a vote that was given to an earlier session. */
type Held = { response: ServerResponse; fingerprint: string; left?: Left }
/** At most this many wait here. The oldest makes way: the server still has it, and offers it again. */
const HELD_FOR_TRUST = 200

const holdForTrust = (id: string, held: Held): void => {
  heldForTrust.set(id, held)

  for (const oldest of [...heldForTrust.keys()].slice(0, Math.max(0, heldForTrust.size - HELD_FOR_TRUST))) {
    heldForTrust.delete(oldest)
  }
}

export async function countHeld($: EngineInterface): Promise<void> {
  const counts = new Map<string, number>()
  heldForTrust.forEach(one => counts.set(one.fingerprint, (counts.get(one.fingerprint) ?? 0) + 1))
  await update($, pendingDevices, list => list.map(one => ({ ...one, waiting: counts.get(one.fingerprint) ?? 0 })))
}

/**
 * Settles the answers a device's trust decided: applied, now the device is
 * trusted, or refused, when the person turned it away. Says how many went
 * each way. One that can't be settled now (the link down, the server not
 * answering, a failure here) goes back to waiting, and is settled on a later
 * look.
 */
async function releaseHeld($: EngineInterface, fingerprint: string, isTrusted: boolean): Promise<{ applied: number; refused: number }> {
  const config = connection.config
  const target = connection.target
  const mine = [...heldForTrust.entries()].filter(([, one]) => one.fingerprint === fingerprint)

  const settled = { applied: 0, refused: 0 }

  // With the link down, they stay waiting, and are settled on a later look.
  if (config === undefined || target === '' || mine.length === 0) {
    return settled
  }

  for (const [id, held] of mine) {
    // Turned off meanwhile, or connected anew: the rest wait.
    if (connection.target !== target) {
      break
    }

    // Another read of the server is handling it: left to that one.
    if (serverApplying.has(id)) {
      continue
    }

    heldForTrust.delete(id)
    serverApplying.add(id)

    try {
      if ((await read($, serverSeen)).includes(id)) {
        continue
      }

      if (isTrusted) {
        // Withdrawn on the page meanwhile? Saying it still waits answers how it
        // stands. Applied only on a plain "still open": anything else, or no
        // answer at all, and it isn't applied now.
        const asked = await askServer($, config, 'POST', `/v1/targets/${held.left?.target ?? target}/responses/${id}/outcome`, {
          accepted: false,
          waiting: 'trust',
        } satisfies OutcomeIn).catch(() => undefined)

        // The server no longer has it, or not this session: nothing to settle.
        // Known again after a new connection, it is offered again.
        if (asked?.status === 404) {
          continue
        }

        if (asked === undefined || asked.status !== 200) {
          heldForTrust.set(id, held)
          continue
        }

        if (asked.json.state !== 'pending' && asked.json.state !== 'delivered') {
          await keepOutcome($, id, { accepted: false, reason: 'It was withdrawn before it was applied.' })
          continue
        }
      }

      const refusing = isTrusted ? undefined : `The person didn't trust the device that signed it, ${fingerprint}, so it was not applied.`
      const became = held.left === undefined
        ? await applyOnce($, config, target, held.response, refusing)
        : await applyLeft($, config, target, held.left, refusing)

      if (became === 'applied' || became === 'refused') {
        settled[became] += 1
      } else if (became !== 'held') {
        // Another session is telling it, or it could not be sent: it waits.
        heldForTrust.set(id, held)
      }
    } catch {
      // Not settled: it waits again, for a later look.
      if (!(await read($, serverSeen).catch(() => [] as string[])).includes(id)) {
        heldForTrust.set(id, held)
      }
    } finally {
      serverApplying.delete(id)
    }
  }

  await countHeld($).catch(() => undefined)

  return settled
}

/**
 * Settles held answers whose device was trusted or turned away since, here
 * or in another session: run at each read of the server and each minute.
 */
async function recheckHeld($: EngineInterface): Promise<void> {
  if (heldForTrust.size === 0) {
    return
  }

  const trusted = await readDevices($)
  const refused = await readRefused($)
  const prints = new Set([...heldForTrust.values()].map(one => one.fingerprint))

  for (const fingerprint of prints) {
    if (trusted[fingerprint] !== undefined) {
      await releaseHeld($, fingerprint, true)
    } else if (refused.includes(fingerprint)) {
      await releaseHeld($, fingerprint, false)
    }
  }
}

/** Trusts a waiting device on this computer, for every session. Answers what became of it, in words. */
export async function trustDevice($: EngineInterface, fingerprint: string): Promise<string> {
  const waiting = (await read($, pendingDevices)).find(one => one.fingerprint === fingerprint)

  if (waiting === undefined) {
    return `No device is waiting with the fingerprint ${oneLine(fingerprint, 30)}. \`/docket devices\` lists them.`
  }

  // Whether it is the person's own device is settled now, as they trust it,
  // by the name shown to them, never later by a name the server gives.
  const isOwn = waiting.person === '' || waiting.person === connection.owner
  const trustedAt = await $.clock.now()
  await changeStored($, DEVICES_KEY, value => ({
    ...asDeviceRecord(value),
    [fingerprint]: { key: waiting.key, client: waiting.client, person: waiting.person, isOwn, ...(waiting.isForFeedback === true ? { isForFeedback: true } : {}), trustedAt },
  }))
  await changeStored($, DEVICES_REFUSED_KEY, value => asFingerprints(value).filter(one => one !== fingerprint))
  await update($, pendingDevices, list => list.filter(one => one.fingerprint !== fingerprint))
  const { applied, refused } = await releaseHeld($, fingerprint, true)

  return `Trusted ${fingerprint} (${deviceName(waiting)}) on this computer. ${countsAs(waiting)}${
    applied === 0 ? '' : ` ${applied === 1 ? 'Its answer that was waiting has' : `Its ${applied} answers that were waiting have`} gone to Claude.`
  }${
    refused === 0 ? '' : ` ${refused === 1 ? 'An answer that was waiting was' : `${refused} answers that were waiting were`} not applied; the server has the reason.`
  }`
}

/** Lets a device go: no longer trusted, and no longer waiting. */
export async function forgetDevice($: EngineInterface, fingerprint: string): Promise<string> {
  const wasTrusted = (await readDevicesStrict($))[fingerprint] !== undefined
  const wasWaiting = (await read($, pendingDevices)).some(one => one.fingerprint === fingerprint)
  const refused = asFingerprints(await $.store.get(DEVICES_REFUSED_KEY))

  // Already turned away: forgotten, so it may ask again.
  if (!wasWaiting && !wasTrusted && refused.includes(fingerprint)) {
    await changeStored($, DEVICES_REFUSED_KEY, value => asFingerprints(value).filter(one => one !== fingerprint))

    return `${fingerprint} is no longer turned away. It may ask to be trusted again.`
  }

  // Turned away while it waited: remembered, so it isn't offered again.
  if (wasWaiting && !wasTrusted) {
    await changeStored($, DEVICES_REFUSED_KEY, value => [...asFingerprints(value).filter(one => one !== fingerprint), fingerprint])
  }

  if (wasTrusted) {
    await changeStored($, DEVICES_KEY, value => {
      const record = asDeviceRecord(value)
      delete record[fingerprint]

      return record
    })
    await update($, unlistedDevices, list => list.filter(one => one !== fingerprint))
  }

  await update($, pendingDevices, list => list.filter(one => one.fingerprint !== fingerprint))
  const { refused: turnedAway } = await releaseHeld($, fingerprint, false)

  return wasTrusted || wasWaiting
    ? `${fingerprint} is ${wasTrusted ? 'no longer trusted. Its next answer waits for you to trust it again.' : 'turned away: its answers are refused, and it isn\'t offered again.'}${turnedAway === 0 ? '' : ` ${turnedAway === 1 ? 'Its waiting answer was' : `Its ${turnedAway} waiting answers were`} refused.`}`
    : `No device has the fingerprint ${oneLine(fingerprint, 30)}.`
}

/**
 * Drops waiting devices another session has since trusted or turned away,
 * and settles any answers of theirs held here.
 */
export async function pruneDevices($: EngineInterface): Promise<void> {
  const waiting = await read($, pendingDevices)

  if (waiting.length > 0) {
    const devices = await readDevices($)
    const refused = await readRefused($)
    const isSettled = (fingerprint: string) => devices[fingerprint] !== undefined || refused.includes(fingerprint)

    if (waiting.some(one => isSettled(one.fingerprint))) {
      await update($, pendingDevices, list => list.filter(one => !isSettled(one.fingerprint)))
    }
  }

  await recheckHeld($)
}

/** How the item of a follow-up stands now, and what Claude is to do with what was said. */
const followedUp = (id: string, item: Question | undefined): { stands: string; advice: string } => {
  const weigh = 'Weigh it against what you have done.'

  if (item === undefined) {
    return { stands: `${id}, which is no longer queued`, advice: weigh }
  }

  const words = oneLine(item.text, 200)

  if (item.status === 'assumed') {
    return { stands: `${id} ("${words}"), which you moved on from with "${oneLine(item.assumption ?? '', 200)}"`, advice: weigh }
  }

  return {
    stands: `${id}, which is still queued as "${words}"`,
    advice: `It was not applied as an answer, and may have been given to earlier words of ${id}. If it settles ${id} as it stands now, act on it and call resolve with ${id}. If it doesn't, leave ${id} queued.`,
  }
}

/**
 * Applies one response from the server as a press in the pane would, and says
 * what became of it. One that came too late, its item already answered or
 * closed, is told to Claude with what it said, as well as to the person:
 * nothing is dropped silently. Any other refusal, as an answer to a question
 * Claude moved on from, goes back to the server alone, which holds it for the
 * person to review: the person, not this link, decides whether Claude hears it.
 */
async function applyFromServer($: EngineInterface, response: ServerResponse, isSigned: boolean): Promise<DocketResult> {
  const { name: from, marks } = originOf(response, isSigned)
  const mark = markOf({ name: from, marks })
  const body = response.body

  if (response.action === 'followup') {
    // Sent for an answer whose item has gone, and for any this session refused:
    // then the item may be here still, and Claude must not take it as closed.
    const item = (await readQuestions($)).find(one => one.id === response.item)
    const { stands, advice } = followedUp(response.item, item)
    await post($, {
      text: `[CC-Docket] ${mark}A follow-up from ${from} about ${stands}. The person reviewed it and sends it anyway: "${saidIn(response)}". ${advice}`,
      back: [],
      kept: {},
    }, EXTERNAL)

    return { isAccepted: true, outcome: 'sent' }
  }

  const result =
    response.action === 'answer'
      ? await docketAnswer($, { id: response.item, choices: body.choices, text: body.text, from, asCorrection: response.asCorrection }, 'server', marks, response.id)
      : response.action === 'finish'
        ? await docketFinish($, { id: response.item, isDone: body.isDone === true, note: body.text, from }, 'server', marks)
        : response.action === 'defer'
          ? await docketDefer($, { id: response.item, isDeferred: body.isDeferred === true, from }, 'server', marks)
          : response.action === 'discuss'
            ? await docketDiscuss($, { id: response.item, from }, 'server', marks)
            : response.action === 'send'
              ? await docketSend($, { group: body.group ?? '', from }, 'server', marks)
              : response.action === 'keep'
                ? await docketKeep($, { id: response.item, from }, 'server', marks)
                : response.action === 'change'
                  ? await docketChange($, { id: response.item, choices: body.choices, text: body.text, from }, marks, response.id)
                  : response.action === 'decline'
                    ? isOwnOf(response)
                      ? await docketDecline($, { id: response.item, from }, marks, response.id)
                      : refusal(`Only the person ${response.item} was asked can leave it unanswered.`)
                : refusal(`This version of CC-Docket doesn't know "${oneLine(response.action, 40)}".`)
  // Looked at once it has been refused: it may have gone while this was applied.
  const wasGone =
    !result.isAccepted &&
    // A change is to one that has gone, and refused it is the person's to send again.
    response.action !== 'change' &&
    !(await readQuestions($)).some(one => one.id === response.item) &&
    (await read($, history)).some(one => one.id === response.item)

  if (!result.isAccepted && wasGone && saidIn(response) !== '') {
    await post($, {
      text: `[CC-Docket] ${mark}An answer to ${response.item} from ${from} came too late and was not applied: ${result.reason} It said: "${saidIn(response)}". The person is told too. Check whether it changes anything.`,
      back: [],
      kept: {},
    }, EXTERNAL)
  }

  return result
}

/** Tells the server that an answer to `target` waits here for its device to be trusted: it keeps it open, and shows the person why. */
export async function sayWaiting($: EngineInterface, config: ServerConfig, target: string, id: string): Promise<void> {
  await countHeld($)
  const waiting: OutcomeIn = {
    accepted: false,
    waiting: 'trust',
    reason: forServer(`Waiting for you to trust the device that signed it, ${heldForTrust.get(id)?.fingerprint ?? ''}, in Claude Code.`),
  }
  await askServer($, config, 'POST', `/v1/targets/${target}/responses/${id}/outcome`, waiting).catch(() => undefined)
}

/** Takes the votes the server holds for sessions of this project that have ended. */
export async function takeLeft($: EngineInterface, config: ServerConfig, target: string, value: unknown): Promise<void> {
  for (const left of leftIn(value, target)) {
    const id = left.response.id

    // Offered again while it is told, or waits for its device to be trusted.
    if (serverApplying.has(id) || heldForTrust.has(id)) {
      continue
    }

    serverApplying.add(id)

    try {
      const became = await applyLeft($, config, target, left)

      if (typeof became === 'object') {
        holdForTrust(id, { response: left.response, fingerprint: became.hold, left })
        await sayWaiting($, config, left.target, id)
      }
    } finally {
      serverApplying.delete(id)
    }
  }
}

/** Lets a refusal go once the server has it: the person may send that response on, under the same id. */
async function forgetOutcome($: EngineInterface, id: string): Promise<void> {
  await update($, serverOutcomes, list => list.filter(one => one.id !== id), { lasts: 'transcript' })
  await update($, serverSeen, ids => ids.filter(one => one !== id), { lasts: 'transcript' })
}

/** Keeps what became of a response, so that one offered again is answered as it was the first time. */
async function keepOutcome($: EngineInterface, id: string, outcome: OutcomeIn): Promise<void> {
  const detail = oneLine(outcome.accepted ? outcome.outcome : outcome.reason, 300)
  await update($, serverOutcomes, list => [...list.filter(one => one.id !== id), { id, isAccepted: outcome.accepted, detail }].slice(-200), { lasts: 'transcript' })
  await update($, serverSeen, ids => [...ids.filter(one => one !== id), id].slice(-200), { lasts: 'transcript' })
}

/** What became of a response already handled here, or nothing for a new one. */
async function keptOutcome($: EngineInterface, id: string): Promise<OutcomeIn | undefined> {
  const kept = (await read($, serverOutcomes)).find(one => one.id === id)

  if (kept !== undefined) {
    return kept.isAccepted ? { accepted: true, outcome: kept.detail } : { accepted: false, reason: kept.detail }
  }

  // Handled before outcomes were kept (0.7.5 and earlier): only that it was is known.
  return (await read($, serverSeen)).includes(id) ? { accepted: true, outcome: 'sent' } : undefined
}

/**
 * Applies one response, unless it was before, and reports what became of it.
 * The one way an answer from the server is settled, whether it came just now
 * or waited for its device to be trusted. `refusing` refuses it unread, for
 * that reason. The caller marks it as being applied.
 *
 * A report that doesn't arrive is not made up for here: the server offers the
 * response again, and is then told the same thing.
 */
export async function applyOnce(
  $: EngineInterface,
  config: ServerConfig,
  target: string,
  response: ServerResponse,
  refusing?: string,
): Promise<'applied' | 'refused' | 'held'> {
  let outcome = await keptOutcome($, response.id)
  // Offered again, it is only reported again: nothing of it was checked anew,
  // so nothing it says now may reach Claude.
  const isKept = outcome !== undefined

  // Refused before, and sent on by the person all the same: a new decision of
  // theirs, though it comes under the id it had.
  if (outcome?.accepted === false && response.action === 'followup') {
    outcome = undefined
  }

  if (outcome === undefined) {
    let nonce: string | undefined

    try {
      const checked: Checked = refusing === undefined ? await checkSigned($, response, target, connection.mark) : { refuse: refusing }

      if ('hold' in checked) {
        holdForTrust(response.id, { response, fingerprint: checked.hold })

        return 'held'
      }

      nonce = 'nonce' in checked ? checked.nonce : undefined
      const result = 'refuse' in checked ? refusal(checked.refuse) : await applyFromServer($, checked.response, checked.isSigned)
      outcome = result.isAccepted
        ? { accepted: true, outcome: result.outcome }
        : { accepted: false, reason: forServer(oneLine(result.reason, 2000)) }
      await keepNonce($, nonce)
      nonce = undefined
      await keepOutcome($, response.id, outcome)
    } finally {
      // Not applied after all: its nonce is free, so it can be tried again.
      if (nonce !== undefined) {
        noncesInFlight.delete(nonce)
      }
    }
  }

  const told = await askServer($, config, 'POST', `/v1/targets/${target}/responses/${response.id}/outcome`, outcome).catch(() => undefined)

  // Withdrawn on the page just before this report: Claude already has it, so
  // Claude is told, and the two agree again. That it was withdrawn is the
  // server's word alone, whoever signed the answer.
  if (!isKept && outcome.accepted && told?.status === 200 && told.json.state === 'dismissed') {
    await post($, {
      text: `[CC-Docket] [unsigned] The person withdrew their answer to ${response.item} on the page just as it reached you. Set it aside unless they give it again.`,
      back: [],
      kept: {},
    }, EXTERNAL)
  }

  // It has the refusal, and won't offer this again unless the person does.
  if (!outcome.accepted && told?.status === 200) {
    await forgetOutcome($, response.id)
  }

  return outcome.accepted ? 'applied' : 'refused'
}
