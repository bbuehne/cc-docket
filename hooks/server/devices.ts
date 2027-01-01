// The devices that sign answers: which the person trusts, turned away or has yet
// to decide on.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { sha256 } from '../vendor/p256'
import { askServer, changeStored, connection } from './connection'
import type { ServerConfig } from './connection'
import { START } from '../start'
import { oneLine } from '../text'

// The session's state read or written here. Each file has to name its own.
const pendingDevices = atom({ plugin: 'cc-docket', key: 'pendingDevices' } as const, START.pendingDevices)
const unlistedDevices = atom({ plugin: 'cc-docket', key: 'unlistedDevices' } as const, START.unlistedDevices)

/** The devices this computer trusts, by fingerprint, in the store every session reads and only CC-Docket writes. */
export const DEVICES_KEY = 'devices'

/** Devices the person turned away ("Not mine"), by fingerprint: not offered again, their answers refused. */
export const DEVICES_REFUSED_KEY = 'devices:refused'

export async function readRefused($: EngineInterface): Promise<string[]> {
  try {
    const kept = await $.store.get(DEVICES_REFUSED_KEY)

    return Array.isArray(kept) ? kept.filter((one): one is string => typeof one === 'string' && FINGERPRINT.test(one)).slice(-200) : []
  } catch {
    return []
  }
}

/**
 * Trusted devices the person chose to keep though the server stopped listing
 * them, by fingerprint: not asked about again.
 */
const DEVICES_KEPT_KEY = 'devices:kept'

async function readKept($: EngineInterface): Promise<string[]> {
  try {
    const kept = await $.store.get(DEVICES_KEPT_KEY)

    return Array.isArray(kept) ? kept.filter((one): one is string => typeof one === 'string' && FINGERPRINT.test(one)).slice(-200) : []
  } catch {
    return []
  }
}

/** Keeps trusting a device the server no longer lists, and stops asking about it. */
export async function keepDevice($: EngineInterface, fingerprint: string): Promise<string> {
  if ((await readDevices($))[fingerprint] === undefined) {
    return `No trusted device has the fingerprint ${oneLine(fingerprint, 30)}.`
  }

  await changeStored($, DEVICES_KEPT_KEY, value => [...asFingerprints(value).filter(one => one !== fingerprint), fingerprint])
  await update($, unlistedDevices, list => list.filter(one => one !== fingerprint))

  return `${fingerprint} stays trusted. You won't be asked about it again.`
}

/**
 * Offers to trust the devices the server lists for this person (theirs, and
 * those of people their projects are shared with), as they register, before
 * any answers. Trust is still the person's: a listed device is only offered,
 * its key checked against its fingerprint first. A device that leaves the
 * list, revoked, stops being offered unless an answer of its waits.
 */
async function readServerDevices($: EngineInterface, config: ServerConfig): Promise<boolean> {
  const { status, json } = await askServer($, config, 'GET', '/v1/devices')

  if (status !== 200 || !Array.isArray(json.devices)) {
    return false
  }

  const trusted = await readDevices($)
  const refused = await readRefused($)
  const listed: string[] = []
  // Each listed device's name, as the server now gives it.
  const labels = new Map<string, string>()

  for (const raw of json.devices.slice(0, 200)) {
    const one = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
    const fingerprint = typeof one.fingerprint === 'string' ? one.fingerprint : ''
    const signerKey = typeof one.signerKey === 'string' ? one.signerKey : ''
    const key = fromBase64Url(signerKey)

    if (!FINGERPRINT.test(fingerprint) || key?.length !== 65 || key[0] !== 4 || fingerprintOf(key) !== fingerprint) {
      continue
    }

    listed.push(fingerprint)
    const label = oneLine(typeof one.label === 'string' ? one.label : '', 40)

    if (label !== '') {
      labels.set(fingerprint, label)
    }

    if (trusted[fingerprint] === undefined && !refused.includes(fingerprint)) {
      await notePendingDevice($, fingerprint, signerKey, label, typeof one.person === 'string' ? one.person : '', one.feedbackOnly === true)
    }
  }

  await update($, pendingDevices, list =>
    list
      .filter(one => one.waiting > 0 || listed.includes(one.fingerprint))
      .map(one => ({ ...one, client: labels.get(one.fingerprint) ?? one.client })),
  )

  // A device's name is only shown, never trusted: the server's current one is
  // taken for trusted devices too. Their key and person stay as trusted.
  const renamed = [...labels].filter(([fingerprint, label]) => trusted[fingerprint] !== undefined && trusted[fingerprint].client !== label)

  if (renamed.length > 0) {
    await changeStored($, DEVICES_KEY, value => {
      const record = asDeviceRecord(value)

      for (const [fingerprint, label] of renamed) {
        const device = record[fingerprint]

        if (typeof device === 'object' && device !== null) {
          record[fingerprint] = { ...(device as Record<string, unknown>), client: label }
        }
      }

      return record
    }).catch(() => undefined)
  }

  // A trusted device the server stopped listing: revoked, or no longer shared.
  // Untrusting is the person's choice, never the server's: it is only asked.
  const kept = await readKept($)
  const unlisted = Object.keys(trusted).filter(fingerprint => !listed.includes(fingerprint) && !kept.includes(fingerprint))
  await update($, unlistedDevices, () => unlisted)

  return true
}

/** Reads the device list again when the server says it changed since this link last read it. */
export async function followDevicesAt($: EngineInterface, config: ServerConfig, devicesAt: unknown): Promise<void> {
  if (typeof devicesAt !== 'number' || (connection.devicesAt !== undefined && devicesAt <= connection.devicesAt)) {
    return
  }

  // Remembered only once the list was read: a failed read is tried again at the next answer.
  if (await readServerDevices($, config).catch(() => false)) {
    connection.devicesAt = devicesAt
  }
}

/**
 * A trusted device. `isOwn`: the person's own, settled when they trusted it;
 * absent on ones trusted before that was kept. `signsWords`: when it last
 * answered a question, it signed the question's words and not its answer alone.
 * `signsSession`: it has signed a session's own mark, and must from then on.
 * `isForFeedback`: it was trusted for comments on documents, and answers nothing.
 */
type TrustedDevice = { key: string; client: string; person: string; isOwn?: boolean; signsWords?: boolean; signsSession?: boolean; isForFeedback?: boolean; trustedAt: number }

export const FINGERPRINT = /^[0-9A-F]{4}(-[0-9A-F]{4}){4}$/

export const fromBase64Url = (text: string): Uint8Array | undefined => {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) {
    return undefined
  }

  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4))

    return Uint8Array.from(binary, char => char.charCodeAt(0))
  } catch {
    return undefined
  }
}

/** A key's fingerprint as the server and the device show it: the first 80 bits of its SHA-256, in five groups of four. */
export const fingerprintOf = (key: Uint8Array): string => {
  const hex = [...sha256(key).slice(0, 10)].map(byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase()

  return (hex.match(/.{4}/g) ?? []).join('-')
}

/** The trusted devices, from the store; throws when it can't be read, so a write never follows a failed read. */
export async function readDevicesStrict($: EngineInterface): Promise<Record<string, TrustedDevice>> {
  const kept = await $.store.get(DEVICES_KEY)

  if (typeof kept !== 'object' || kept === null) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(kept as Record<string, unknown>).flatMap(([fingerprint, value]) => {
      const one = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}

      return FINGERPRINT.test(fingerprint) && typeof one.key === 'string'
        ? [[fingerprint, {
            key: one.key,
            client: typeof one.client === 'string' ? one.client : '',
            person: typeof one.person === 'string' ? one.person : '',
            ...(typeof one.isOwn === 'boolean' ? { isOwn: one.isOwn } : {}),
            ...(one.signsWords === true ? { signsWords: true } : {}),
            ...(one.signsSession === true ? { signsSession: true } : {}),
            ...(one.isForFeedback === true ? { isForFeedback: true } : {}),
            trustedAt: Number(one.trustedAt) || 0,
          }]]
        : []
    }),
  )
}

/** The trusted devices, for reading only: none when the store can't be read, which trusts nothing. */
export async function readDevices($: EngineInterface): Promise<Record<string, TrustedDevice>> {
  try {
    return await readDevicesStrict($)
  } catch {
    return {}
  }
}

/** Keeps what a trusted device signs beside its answer: the words it answers, the session's mark. A failure to keep it is let go: its next answer says it again. */
export async function noteSigns($: EngineInterface, fingerprint: string, signs: { signsWords?: boolean; signsSession?: true }): Promise<void> {
  try {
    await changeStored($, DEVICES_KEY, kept => {
      const devices = asDeviceRecord(kept)
      const device = devices[fingerprint]

      // Untrusted meanwhile: it is not brought back.
      return device === undefined ? devices : { ...devices, [fingerprint]: { ...asDeviceRecord(device), ...signs } }
    })
  } catch {
    // Nothing depends on it now.
  }
}

/** Shows a device that signed an answer here, for the person to trust or not. */
export async function notePendingDevice($: EngineInterface, fingerprint: string, key: string, client: string, person: string, isForFeedback = false): Promise<void> {
  const now = await $.clock.now()
  await update($, pendingDevices, list => {
    if (list.some(one => one.fingerprint === fingerprint)) {
      return list
    }

    const next = [...list, { fingerprint, key, client: oneLine(client, 40), person: oneLine(person, 40), waiting: 0, seenAt: now, ...(isForFeedback ? { isForFeedback } : {}) }]
    // A long list keeps its newest, but never drops one whose answer waits.
    const spare = next.filter(one => one.waiting === 0)
    const dropped = new Set(spare.slice(0, Math.max(0, spare.length - PENDING_DEVICES)).map(one => one.fingerprint))

    return next.filter(one => !dropped.has(one.fingerprint))
  })
}

/** How many devices waiting to be trusted are kept, beyond those with an answer waiting. */
const PENDING_DEVICES = 50

export const asDeviceRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? { ...(value as Record<string, unknown>) } : {}

export const asFingerprints = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string' && FINGERPRINT.test(one)) : []

/** A device, for a person to recognise: whose it is, where it answered from. */
export const deviceName = (device: { client: string; person: string }): string =>
  [device.person, device.client || 'a device'].filter(Boolean).join(' · ')

/** Whose answers a device's will be taken as once it is trusted: said before, since the server names both the device's person and the owner. */
export const countsAs = (device: { person: string; isForFeedback?: boolean }): string =>
  device.isForFeedback === true
    ? `It can only comment on documents. ${device.person === '' || device.person === connection.owner ? 'Claude takes its requests about a document as your own.' : `Its comments are marked as ${device.person}'s.`}`
    : device.person === '' || device.person === connection.owner
    ? 'Its answers count as your own.'
    : `Its answers are marked as ${device.person}'s.`

/** " · 2 answers wait", for a device not yet trusted; nothing when none do. */
export const waitingNote = (waiting: number): string =>
  waiting === 0 ? '' : ` · ${waiting === 1 ? '1 answer waits' : `${waiting} answers wait`}`

/** The trusted and waiting devices, as text for `/docket devices`. */
export async function devicesSummary($: EngineInterface): Promise<string> {
  const trusted = Object.entries(await readDevices($))
  const waiting = await read($, pendingDevices)
  const unlisted = await read($, unlistedDevices)
  const lines = [
    `**Devices that sign answers.** Trusted on this computer: ${trusted.length === 0 ? 'none' : ''}`,
    ...trusted.map(([fingerprint, one]) => `- ${fingerprint} · ${deviceName(one)}${one.isForFeedback === true ? ' · comments on documents only' : ''}${one.signsWords === true ? ' · signs the question too' : ''}${one.isOwn === true && one.person !== '' ? ' · counts as you' : ''}`),
    `Waiting for you: ${waiting.length === 0 ? 'none' : ''}`,
    ...waiting.map(one => `- ${one.fingerprint} · ${deviceName(one)}${waitingNote(one.waiting)}`),
    ...(unlisted.length === 0
      ? []
      : [
          'Trusted, but your server no longer lists them (revoked, or no longer shared): `/docket device forget <fingerprint>` untrusts one, `/docket device keep <fingerprint>` keeps it.',
          ...unlisted.map(fingerprint => {
            const device = trusted.find(([one]) => one === fingerprint)?.[1]

            return `- ${fingerprint} · ${device === undefined ? 'a device' : deviceName(device)}`
          }),
        ]),
    '',
    'Compare a fingerprint with the one the device shows (on the Eponine page, under Keys) before you trust it: `/docket device trust XXXX-XXXX-XXXX-XXXX-XXXX`. `/docket device forget <fingerprint>` lets one go.',
  ]

  return lines.join('\n')
}
