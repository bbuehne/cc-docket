// Whether an answer was signed by a trusted device, for this session, once.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { verifyP256 } from '../vendor/p256'
import { changeStored, connection } from './connection'
import {
  FINGERPRINT,
  deviceName,
  noteSignsWords,
  fingerprintOf,
  fromBase64Url,
  notePendingDevice,
  readDevices,
  readRefused,
} from './devices'
import { itemNamed } from './responses'
import type { ServerResponse } from './responses'
import { wordsShown } from './words'
import { fromOf } from '../mods'
import { readQuestions } from '../queue'
import { START } from '../start'

// The session's state read or written here. Each file has to name its own.
const serverWarning = atom({ plugin: 'cc-docket', key: 'serverWarning' } as const, START.serverWarning)
const serverNonces = atom({ plugin: 'cc-docket', key: 'serverNonces' } as const, START.serverNonces)

/** Nonces of signed answers being applied now, so two reads can't both take one. */
export const noncesInFlight = new Set<string>()

/** Records a signed answer's nonce as taken, once it has been applied or refused. */
export async function keepNonce($: EngineInterface, nonce: string | undefined): Promise<void> {
  if (nonce === undefined) {
    return
  }

  await update($, serverNonces, kept => [...kept.filter(one => one !== nonce), nonce].slice(-SERVER_NONCES), { lasts: 'transcript' })
  // And for the other sessions, so none of them takes it either. The answer
  // is already applied: a store that can't be written must not undo that.
  await changeStored($, SERVER_NONCES_KEY, value => [...asStrings(value).filter(one => one !== nonce), nonce].slice(-SERVER_NONCES)).catch(() => undefined)
  noncesInFlight.delete(nonce)
}

/** The nonces of signed answers taken by any session on this computer. */
const SERVER_NONCES_KEY = 'server:nonces'

const asStrings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string') : []

/** How many signed answers' nonces a session remembers, and how long one may be: together, less than one stored value holds. */
const SERVER_NONCES = 1000
const NONCE_LENGTH = 64

/** How the words an answer was given to are judged: `shown` of a digest the device signed, and whether there are words to sign at all. */
export type Words = {
  shown: (digest: string) => Promise<'same' | 'changed' | 'other' | 'unknown'>
  isHere: () => Promise<boolean>
}

/** As this session asked them. */
function wordsHere($: EngineInterface, item: string): Words {
  return {
    shown: digest => wordsShown($, item, digest),
    isHere: async () => (await readQuestions($)).some(one => one.id === item),
  }
}

/**
 * Where an answer came from, and what Claude is told of it. One from someone
 * other than the session's owner says who; one without a signature is taken,
 * as the person chose, and says so. The marks travel apart from the names and
 * the words, each held to its own length, so none of those can crowd a mark
 * out: see `withOrigin`.
 */
export const originOf = (response: ServerResponse, isSigned: boolean): { name: string; marks: string[] } => {
  const isOwn = response.isOwnDevice ?? (response.person === undefined || response.person === connection.owner)
  const by = response.person !== undefined && !isOwn ? `by ${response.person}` : ''

  return { name: fromOf(response.client), marks: [isSigned ? '' : 'unsigned', by].filter(Boolean) }
}

export type Checked = { response: ServerResponse; isSigned: boolean; nonce?: string } | { refuse: string } | { hold: string }

/**
 * Whether a response from the server may be acted on, and what it says: for a
 * signed one, the fields its signature covers, never the outer ones. Checks,
 * in order: the parts are all there and well formed; the key is the one the
 * signature names; that key is trusted here; the signature holds over the
 * text; it was signed for this session and this item; the item's words, when
 * the device signed those too, are the ones CC-Docket sent; and its nonce is new.
 */
export async function checkSigned($: EngineInterface, response: ServerResponse, target: string, words: Words = wordsHere($, response.item)): Promise<Checked> {
  const { signed, signature, signerKey } = response

  if (signature === undefined) {
    return signed === undefined && signerKey === undefined
      ? { response, isSigned: false }
      : { refuse: 'It carries part of a signature but no signature, so it was not applied.' }
  }

  const key = fromBase64Url(signerKey ?? '')
  const value = fromBase64Url(signature.value)

  if (signed === undefined || key?.length !== 65 || key[0] !== 4 || value?.length !== 64 || !FINGERPRINT.test(signature.key)) {
    return { refuse: 'Its signature is incomplete or malformed, so it was not applied.' }
  }

  const fingerprint = fingerprintOf(key)

  if (fingerprint !== signature.key) {
    return { refuse: `Its signature names the device ${signature.key}, but the key it carries is ${fingerprint}, so it was not applied.` }
  }

  if ((await readRefused($)).includes(fingerprint)) {
    return { refuse: `It was signed by a device the person turned away, ${fingerprint}, so it was not applied.` }
  }

  const trusted = (await readDevices($))[fingerprint]

  // A device not trusted yet: its answer waits here, unapplied, until the
  // person trusts the device or turns it away. Nothing is spent.
  if (trusted === undefined) {
    await notePendingDevice($, fingerprint, signerKey ?? '', response.client, response.person ?? '')

    return { hold: fingerprint }
  }

  if (trusted.key !== signerKey) {
    return { refuse: `Its key isn't the one trusted for ${fingerprint}, so it was not applied.` }
  }

  if (!verifyP256(value, new TextEncoder().encode(signed), key)) {
    return { refuse: 'Its signature does not hold over what it says, so it was not applied.' }
  }

  let fields: Record<string, unknown>

  try {
    const parsed: unknown = JSON.parse(signed)
    fields = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch {
    return { refuse: 'Its signed text is not readable, so it was not applied.' }
  }

  if (fields.target !== target) {
    return { refuse: 'It was signed for another session, so it was not applied.' }
  }

  if (typeof fields.item !== 'string' || itemNamed(fields.item) !== response.item) {
    return { refuse: 'It was signed for another item, so it was not applied.' }
  }

  // Left out by a device that doesn't sign the words it showed.
  if (fields.asked !== undefined && fields.asked !== null) {
    if (typeof fields.asked !== 'string' || !/^[0-9a-f]{64}$/.test(fields.asked)) {
      return { refuse: 'What it signed of the words it answers is malformed, so it was not applied.' }
    }

    const shown = await words.shown(fields.asked)

    if (shown === 'changed') {
      return { refuse: `${response.item} changed after it was shown, so this was not applied. Look at it as it is now, and answer again.` }
    }

    if (shown === 'other') {
      // Said here, and not only to the server: the server may be what's wrong.
      await update($, serverWarning, () => `An answer to ${response.item} from ${deviceName(trusted)} was not applied: the words it was given to are not ones CC-Docket sent. Your server may have shown you something Claude never asked. Check it before you answer there again.`, { lasts: 'transcript' })
      $.ui.toast(`An answer to ${response.item} was not applied: it was given to words Claude never asked. See the CC-Docket pane, or /docket server.`)

      return { refuse: `It was given to other words than CC-Docket sent for ${response.item}, so it was not applied.` }
    }
  }

  const nonce = fields.nonce

  if (typeof nonce !== 'string' || nonce === '' || nonce.length > NONCE_LENGTH) {
    return { refuse: 'Its signed text has no nonce, so it was not applied.' }
  }

  if (
    noncesInFlight.has(nonce) ||
    (await read($, serverNonces)).includes(nonce) ||
    asStrings(await $.store.get(SERVER_NONCES_KEY)).includes(nonce)
  ) {
    return { refuse: 'It was signed and taken before: the same signed answer is not applied twice.' }
  }

  if (typeof fields.action !== 'string') {
    return { refuse: 'Its signed text says no action, so it was not applied.' }
  }

  if (typeof fields.asked === 'string') {
    if (trusted.signsWords !== true) {
      await noteSignsWords($, signature.key, true)
    }
  } else if (trusted.signsWords === true && (await words.isHere())) {
    // A device leaves the words out for a server too old to take them, so one
    // that says it is older than it is could slip past the check above. With
    // the item gone there are no words to sign, and nothing is amiss. Said
    // once: from here on it is a device that doesn't sign them.
    await noteSignsWords($, signature.key, false)
    const news = `${deviceName(trusted)} answered ${response.item} without signing the question's words, which it did before. The answer was taken. That is to be expected if your server went back to an Eponine older than 0.2.0. If it didn't, check the server: CC-Docket can't tell which question it showed you.`
    await update($, serverWarning, said => (said === '' ? news : `${said} ${news}`), { lasts: 'transcript' })
    $.ui.toast(`${deviceName(trusted)} no longer signs the words of what it answers. See the CC-Docket pane, or /docket server.`)
  }

  // Taken while it is applied; recorded for good once it has been, so a
  // failure here lets the same answer be tried again rather than refused.
  noncesInFlight.add(nonce)

  return {
    isSigned: true,
    nonce,
    response: {
      id: response.id,
      item: response.item,
      action: fields.action,
      // What it answered from, as signed; never the server's label.
      client: typeof fields.client === 'string' ? fields.client : 'a device',
      // Who answered isn't signed: it is the person the device was trusted
      // as, never the label the server puts beside the answer; and whether
      // it is the person's own was settled when they trusted it.
      ...(trusted.person === '' ? {} : { person: trusted.person }),
      isOwnDevice: trusted.isOwn ?? (trusted.person === '' || trusted.person === connection.owner),
      asCorrection: fields.asCorrection === true,
      body: {
        choices: Array.isArray(fields.choices) ? fields.choices.filter((one): one is string => typeof one === 'string') : [],
        text: typeof fields.text === 'string' ? fields.text : '',
        ...(typeof fields.isDone === 'boolean' ? { isDone: fields.isDone } : {}),
        ...(typeof fields.isDeferred === 'boolean' ? { isDeferred: fields.isDeferred } : {}),
        group: typeof fields.group === 'string' ? fields.group : '',
      },
    },
  }
}
