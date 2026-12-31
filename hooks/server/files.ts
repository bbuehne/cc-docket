// Files on a question or task: read and fingerprinted here, then sent to
// Havresac, the file service beside the person's Eponine server.
//
// An item names its files in its `content`, digest and all, before any of them
// is sent: an answer is signed over that list, so it must never change because
// an upload went one way or another. How the uploads stand is kept apart, in
// `uploads`, and is only ever shown here.

import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { changes, updateQuestions } from '../changes'
import { DIGEST, sizeText } from '../files-words'
import { nextChange } from '../mods'
import { readQuestions } from '../queue'
import { folderOf } from '../sessions'
import { START } from '../start'
import { asText, count, oneLine } from '../text'
import { SERVER_BACKOFF, addressProblemOf, askServer, connection, forServer } from './connection'
import type { ServerConfig } from './connection'
import { hasMovedFrom } from './place'
import type { SessionPlace } from './place'
import type { FileOf, Question, QuestionFiles, Shown, Upload } from '../../types'

// The session's state read or written here. Each file has to name its own.
const uploads = atom({ plugin: 'cc-docket', key: 'uploads' } as const, START.uploads)
const shown = atom({ plugin: 'cc-docket', key: 'shown' } as const, START.shown)

/** The version of Havresac's interface this is written against. */
const FILES_API = 1
/** The size of a piece: also the most Claude Code reads from a file, or sends, at once. */
export const PIECE = 4 * 1024 * 1024
/** The most files listed when there is no service to say how many it takes. */
const FILES_CAP = 20
/** How long one piece may take: 4 MiB over a slow line. */
export const PIECE_MS = 300000

/** Where files go, and what is taken there. */
type Place = { config: ServerConfig; fileBytes: number; files: number; types: { [ending: string]: string } }

/** The digests of each file's pieces, by bundle, from the reading before the question was queued. After a restart they are worked out again. */
const piecesHeld = new Map<string, string[][]>()

/** Wakes the uploads when something other than the queue has changed: the link is up, or files are to be removed. */
const uploader: { nudge: () => void } = { nudge: () => undefined }

export const nudgeUploads = (): void => uploader.nudge()

export const hexOf = (bytes: Uint8Array): string => [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('')

const sha256Of = async (bytes: Uint8Array): Promise<Uint8Array> => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))

const nameOf = (path: string): string => oneLine(path.split(/[\\/]/).at(-1) ?? '', 200) || 'file'

const endingOf = (path: string): string => /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? ''

/** Where the server says files go, or why nowhere, in words. */
async function findPlace($: EngineInterface): Promise<Place | string> {
  const config = connection.config

  if (config === undefined || connection.target === '') {
    return 'this session is not connected to an Eponine server'
  }

  try {
    const { status, json } = await askServer($, config, 'GET', '/v1/files')
    const address = asText(json.address).replace(/\/+$/, '')

    if (status === 404 || (status === 200 && address === '')) {
      return 'the Eponine server has no place for files'
    }

    // The session's key goes there too: the same rule as for the server's own address.
    if (status !== 200 || addressProblemOf(address) !== undefined) {
      return 'the Eponine server did not give a usable address for files'
    }

    const there = { url: address, key: config.key }
    const limits = await askServer($, there, 'GET', '/v1/limits')
    const { api, digest, pieceBytes, fileBytes, files, types } = limits.json

    if (limits.status !== 200) {
      return 'the file service did not answer'
    }

    if (api !== FILES_API || digest !== DIGEST || pieceBytes !== PIECE || typeof types !== 'object' || types === null) {
      return 'the file service is of a version this CC-Docket does not know'
    }

    return {
      config: there,
      fileBytes: Number(fileBytes) || 0,
      files: Number(files) || 0,
      types: Object.fromEntries(Object.entries(types).filter((one): one is [string, string] => typeof one[1] === 'string')),
    }
  } catch {
    return 'the file service could not be reached'
  }
}

/** Base64 as bytes. The engine's own way is used where it has one: letter by letter takes seconds for a large file. */
export const bytesOf = (base64: string): Uint8Array =>
  (Uint8Array as { fromBase64?: (text: string) => Uint8Array }).fromBase64?.(base64) ?? Uint8Array.from(atob(base64), one => one.charCodeAt(0))

/** One piece of a file, with its digest. */
async function readPiece($: EngineInterface, path: string, piece: number): Promise<{ base64: string; digest: Uint8Array }> {
  const { base64 } = await $.fs.read(path, { as: 'bytes', offset: piece * PIECE, length: PIECE })

  return { base64, digest: await sha256Of(bytesOf(base64)) }
}

/** A file's digest and its pieces': SHA-256 over the pieces' own, joined as raw bytes. */
export async function digestOf($: EngineInterface, path: string, size: number): Promise<{ digest: string; pieces: string[] }> {
  const all = new Uint8Array(32 * Math.ceil(size / PIECE))
  const pieces: string[] = []

  for (let piece = 0; piece * PIECE < size; piece += 1) {
    const { digest } = await readPiece($, path, piece)
    all.set(digest, piece * 32)
    pieces.push(hexOf(digest))
  }

  return { digest: hexOf(await sha256Of(all)), pieces }
}

export type Attached = { files?: QuestionFiles; note: string }

/**
 * The files Claude named, checked and fingerprinted before their question is
 * queued. Answers why not, as words for Claude, when one can't be used: it can
 * then ask again. With nowhere to send them the question still lists them, so
 * the person can find them on this computer.
 */
export async function attachFiles($: EngineInterface, given: unknown): Promise<Attached | string> {
  const wanted = (Array.isArray(given) ? given : [])
    .map(one => (typeof one === 'string' ? { path: one } : (one as { path?: unknown; label?: unknown } | null)))
    .map(one => ({ path: asText(one?.path), label: oneLine(one && 'label' in one ? one.label : '', 80) }))

  if (wanted.length === 0) {
    return { note: '' }
  }

  if (wanted.some(one => one.path === '')) {
    return 'Each of `files` needs a `path`.'
  }

  const place = await findPlace($)
  const most = typeof place === 'string' ? FILES_CAP : place.files

  if (wanted.length > most) {
    return `${wanted.length} files are more than the ${most} one question can have.`
  }

  const items: FileOf[] = []
  const pieces: string[][] = []

  for (const { path, label } of wanted) {
    const name = nameOf(path)
    const stat = await $.fs.stat(path, { resolve: true }).catch(() => undefined)

    if (stat === undefined || stat.kind !== 'file') {
      return `${name} can't be read: there is no such file at that path.`
    }

    if (stat.size === 0) {
      return `${name} is empty.`
    }

    // Where a link leads is what would be sent, so that is what is judged.
    const real = stat.realPath ?? path
    const item: FileOf = { label: label || name, name, path: real, type: '', size: stat.size, digest: '' }

    if (typeof place !== 'string') {
      const type = Object.hasOwn(place.types, endingOf(real)) ? place.types[endingOf(real)] : undefined

      if (type === undefined) {
        return `${name} is not of a type the file service takes: ${Object.keys(place.types).join(', ')}.`
      }

      if (stat.size > place.fileBytes) {
        return `${name} is ${sizeText(stat.size)}, over the ${sizeText(place.fileBytes)} a file may be.`
      }

      try {
        const read = await digestOf($, real, stat.size)
        item.type = type
        item.digest = read.digest
        pieces.push(read.pieces)
      } catch {
        return `${name} can't be read.`
      }
    }

    items.push(item)
  }

  const project = oneLine(folderOf(await $.session.cwd()), 200)

  if (typeof place === 'string') {
    return {
      files: { bundle: '', project, items },
      note: `The files were not uploaded: ${place}. The user sees their names and where they are on this computer, and can't open them from a phone.`,
    }
  }

  // The bundle's id is a secret of its own: long and random.
  const bundle = hexOf(crypto.getRandomValues(new Uint8Array(20)))
  piecesHeld.set(bundle, pieces)

  return {
    files: { bundle, project, items },
    note: `${count(items.length, 'file')} ${items.length === 1 ? 'is' : 'are'} uploading for the user to open with it. You are told if one can't be.`,
  }
}

/** Forgets the pieces of files whose question was not queued after all. */
export const forgetFiles = (files: QuestionFiles | undefined): void => {
  piecesHeld.delete(files?.bundle ?? '')
}

/** How every upload stands, at this moment. */
function uploadsNow($: EngineInterface): Promise<{ [bundle: string]: Upload }> {
  return update($, uploads, map => map)
}

async function setUpload($: EngineInterface, bundle: string, upload: Upload | undefined): Promise<void> {
  await update($, uploads, ({ [bundle]: _was, ...rest }) => (upload === undefined ? rest : { ...rest, [bundle]: upload }), {
    lasts: 'transcript',
  })
}

/** Takes files that aren't wanted any more off the file service: at once with the link up, else when it is next. */
async function withdraw($: EngineInterface, files: QuestionFiles): Promise<void> {
  if (files.bundle === '') {
    return
  }

  forgetFiles(files)
  await setUpload($, files.bundle, { state: 'removing', done: 0, total: 0, items: [] })
  uploader.nudge()
}

/** The person takes the files off a question. Answers what was done, in words. */
export async function removeFiles($: EngineInterface, id: string): Promise<string> {
  const taken: QuestionFiles[] = []
  await updateQuestions($, list =>
    list.map(one => {
      if (one.id !== id || one.files === undefined) {
        return one
      }

      const { files, ...rest } = one
      taken.push(files)

      return rest
    }))

  const files = taken[0]

  if (files === undefined) {
    return `Nothing was done: ${id} has no files.`
  }

  await withdraw($, files)

  return files.bundle === '' || connection.target !== ''
    ? `Took the files off ${id}. The files on this computer are untouched.`
    : `Took the files off ${id}. What was uploaded is deleted once the server is connected again. The files on this computer are untouched.`
}

/**
 * Reads the files again and sends them as they are now, for one that failed or
 * that had nowhere to go. The question then names other files than before, so
 * an answer given to the old list is held for the person, as after any change.
 */
export async function retryFiles($: EngineInterface, id: string): Promise<string> {
  const before = (await readQuestions($)).find(one => one.id === id)?.files

  if (before === undefined) {
    return `Nothing was done: ${id} has no files.`
  }

  const attached = await attachFiles($, before.items.map(({ path, label }) => ({ path, label })))

  if (typeof attached === 'string') {
    return `Nothing was sent. ${attached}`
  }

  if (attached.files === undefined || attached.files.bundle === '') {
    return `Nothing was sent. ${attached.note}`
  }

  // Asked of the new files as it was of the old.
  const { bundle: _bundle, project: _project, items: _items, ...asked } = before
  const files = { ...asked, ...attached.files }
  let isSet = false
  await updateQuestions($, list => {
    isSet = list.some(one => one.id === id && one.files?.bundle === before.bundle)

    return isSet ? list.map(one => (one.id === id ? { ...one, files } : one)) : list
  })

  if (!isSet) {
    forgetFiles(files)

    return `Nothing was done: ${id} changed meanwhile.`
  }

  await withdraw($, before)

  return `Sending ${count(files.items.length, 'file')} for ${id}.`
}

/** Claude closed the question itself: what had not finished uploading isn't wanted. What had goes on its date, since the person may have kept it. */
export async function dropUnfinished($: EngineInterface, question: Question): Promise<void> {
  const files = question.files

  if (files !== undefined && files.bundle !== '' && (await uploadsNow($))[files.bundle]?.state !== 'ready') {
    await withdraw($, files)
  }
}

/** Sends files with a stakeholder question the server has taken. Kept with the conversation until they have gone. */
export async function showFiles($: EngineInterface, one: Shown): Promise<void> {
  await update($, shown, list => [...list, one], { lasts: 'transcript' })
  uploader.nudge()
}

/** What has files to send: a question or task here, or a stakeholder question at the server. */
type Holder = { id: string; text: string; files: QuestionFiles; isShown: boolean }

async function holdersOf($: EngineInterface): Promise<Holder[]> {
  return [
    ...(await readQuestions($)).flatMap(({ id, text, files }) => (files === undefined ? [] : [{ id, text, files, isShown: false }])),
    // Written to the state as it stands, so that what was added a moment ago is in it.
    ...(await update($, shown, list => list)).map(({ id, title, files }) => ({ id, text: title, files, isShown: true })),
  ].filter(one => one.files.bundle !== '')
}

/** Something that may go better later: the network, a busy service, a server that restarts. */
class TryLater extends Error {}

/** Why the service won't have a file, in words of our own: what it says never reaches Claude. */
const REFUSED: { [code: string]: string } = {
  too_large: 'it is over the size the file service takes',
  type_not_accepted: "it isn't of a type the file service takes, or not what its name says",
  no_space: 'there is no room left on the file service',
  digest_mismatch: 'it changed on this computer after it was asked about',
  not_wanted: 'the file service no longer wants it',
  id_taken: 'the file service holds something else under its number',
}
const CHANGED = 'it changed, or went, on this computer after it was asked about'
const GONE = 'it was deleted from the file service'

/** Nothing when a call went through, the reason when it was refused. What is worth trying again throws. */
const refusedIn = (status: number, json: Record<string, unknown>): string | undefined => {
  if (status >= 200 && status < 300) {
    return undefined
  }

  const code = oneLine(json.code, 40)

  // Before the status: having no room left is a 5xx too, and trying again doesn't make any.
  if (Object.hasOwn(REFUSED, code)) {
    return REFUSED[code]
  }

  // A key refused, or an answer that is no answer of its: the link finds out for itself.
  if (status === 401 || status === 429 || status >= 500 || (status >= 300 && status < 400)) {
    throw new TryLater()
  }

  return `the file service refused it (${status})`
}

async function sendPiece($: EngineInterface, config: ServerConfig, path: string, base64: string): Promise<string | undefined> {
  const answer = await $.http.fetch(`${config.url}${path}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/octet-stream' },
    body: { base64 },
    timeoutMs: PIECE_MS,
    redirect: 'manual',
  })
  let json: Record<string, unknown> = {}

  try {
    json = (JSON.parse(answer.text) ?? {}) as Record<string, unknown>
  } catch {
    // Not JSON: the status says enough.
  }

  return refusedIn(answer.status, json)
}

/** What the service holds of each file, from its reply to an announcement. */
const standingIn = (json: Record<string, unknown>, length: number): { state: string; missing: number[] }[] => {
  const files = Array.isArray(json.files) ? (json.files as Record<string, unknown>[]) : []

  if (files.length !== length) {
    throw new TryLater()
  }

  return files.map(one => ({
    state: asText(one?.state),
    missing: Array.isArray(one?.missing) ? one.missing.filter((piece): piece is number => Number.isInteger(piece) && piece >= 0) : [],
  }))
}

/** Sends one question's files, or what is still missing of them. Stops, with nothing said, once they aren't wanted. */
async function sendBundle($: EngineInterface, place: Place, holder: Holder, isCurrent: () => boolean): Promise<void> {
  const { files } = holder
  const { bundle, items } = files
  const path = `/v1/bundles/${bundle}`
  const upload: Upload = {
    state: 'sending',
    done: 0,
    total: items.reduce((sum, one) => sum + one.size, 0),
    items: items.map(() => ({ state: 'waiting' })),
  }
  const isWanted = async (): Promise<boolean> =>
    isCurrent() && (await holdersOf($)).some(one => one.id === holder.id && one.files.bundle === bundle)
  const show = (): Promise<void> => setUpload($, bundle, { ...upload, items: [...upload.items] })
  const finish = async (): Promise<void> => {
    const failed = items.flatMap((one, at) => (upload.items[at]?.state === 'failed' ? [`${one.label}: ${upload.items[at]?.why ?? ''}`] : []))
    upload.state = failed.length === 0 ? 'ready' : 'failed'
    forgetFiles(files)
    await show()

    if (failed.length > 0) {
      await $.session
        .append({
          message: {
            type: 'user',
            content: [
              {
                type: 'text',
                text: holder.isShown
                  ? `[cc-docket] A note from the plugin, not from the user: not every file on stakeholder question ${holder.id} could be uploaded, so its stakeholders can't open them all. ${failed.join('. ')}. The question itself is at the server as it was. Tell the user.`
                  : `[cc-docket] A note from the plugin, not from the user: the user can't open every file on ${holder.id}. ${failed.join('. ')}. The question is still queued. If they need the file to answer, show it to them another way.`,
              },
            ],
          },
        })
        .catch(() => undefined)
    }
  }
  const failAll = async (why: string): Promise<void> => {
    upload.items = upload.items.map(one => (one.state === 'ready' ? one : { state: 'failed', why }))
    await finish()
  }

  await show()
  let pieces = piecesHeld.get(bundle)

  // After a restart: read again, and only what is still as it was asked about is sent.
  if (pieces === undefined) {
    pieces = []

    for (const [at, item] of items.entries()) {
      const read = await digestOf($, item.path, item.size).catch(() => undefined)

      if (read?.digest !== item.digest) {
        upload.items[at] = { state: 'failed', why: CHANGED }
      }

      pieces.push(read?.pieces ?? [])
    }

    if (upload.items.some(one => one.state === 'failed')) {
      // The announcement lists every piece of every file, so it can't be made. What came before is kept.
      const known = await askServer($, place.config, 'GET', path)

      if (known.status !== 200 && known.status !== 404) {
        refusedIn(known.status, known.json)
      }

      const standing = known.status === 200 ? standingIn(known.json, items.length) : []
      upload.items = upload.items.map((one, at) =>
        standing[at]?.state === 'ready' ? { state: 'ready' } : one.state === 'failed' ? one : { state: 'failed', why: 'another file with it changed on this computer' })
      await finish()

      return
    }

    piecesHeld.set(bundle, pieces)
  }

  if (!(await isWanted())) {
    return
  }

  const announced = await askServer($, place.config, 'PUT', path, {
    title: forServer(oneLine(holder.text, 500), 500) || holder.id,
    project: forServer(files.project),
    // Attached is what only the person it was queued for sees.
    attached: !holder.isShown,
    files: items.map((one, at) => ({
      label: forServer(one.label),
      name: forServer(one.name),
      type: one.type,
      size: one.size,
      digest: one.digest,
      pieces: pieces[at],
    })),
  })
  const refused = refusedIn(announced.status, announced.json)

  if (refused !== undefined) {
    await failAll(refused)

    return
  }

  const standing = standingIn(announced.json, items.length)

  for (const [at, item] of items.entries()) {
    const { state, missing } = standing[at] ?? { state: '', missing: [] }
    const sizeOf = (piece: number): number => Math.max(0, Math.min(PIECE, item.size - piece * PIECE))

    if (state !== 'waiting') {
      upload.items[at] = state === 'ready' ? { state: 'ready' } : { state: 'failed', why: GONE }
      upload.done += item.size
      continue
    }

    upload.done += item.size - missing.reduce((sum, piece) => sum + sizeOf(piece), 0)

    for (const piece of missing) {
      if (!(await isWanted())) {
        return
      }

      const read = await readPiece($, item.path, piece).catch(() => undefined)
      const why = read === undefined || hexOf(read.digest) !== pieces[at]?.[piece]
        ? CHANGED
        : await sendPiece($, place.config, `${path}/files/${at}/pieces/${piece}`, read.base64)

      if (why !== undefined) {
        upload.items[at] = { state: 'failed', why }
        break
      }

      upload.done += sizeOf(piece)
      await show()
    }

    if (upload.items[at]?.state === 'waiting') {
      upload.items[at] = { state: 'ready' }
    }

    await show()
  }

  if (await isWanted()) {
    await finish()
  }
}

/** Goes over everything to remove and to send, once. Answers whether all of it is done. */
async function sendRound($: EngineInterface, isCurrent: () => boolean): Promise<boolean> {
  const before = await uploadsNow($)
  // Those for stakeholders have nobody waiting on them here: once sent, or given up, they are done with.
  await update($, shown, list => (list.some(one => ['ready', 'failed'].includes(before[one.files.bundle]?.state ?? '')) ? list.filter(one => !['ready', 'failed'].includes(before[one.files.bundle]?.state ?? '')) : list), { lasts: 'transcript' })
  const listed = await holdersOf($)
  const known = await uploadsNow($)

  // A question that left took its upload with it: the service clears up what it has.
  for (const [bundle, upload] of Object.entries(known)) {
    if (upload.state !== 'removing' && !listed.some(one => one.files.bundle === bundle)) {
      piecesHeld.delete(bundle)
      await setUpload($, bundle, undefined)
    }
  }

  const removing = Object.entries(known).filter(([, one]) => one.state === 'removing').map(([bundle]) => bundle)
  const sending = listed.filter(one => !['ready', 'failed', 'removing'].includes(known[one.files.bundle]?.state ?? ''))

  if (removing.length === 0 && sending.length === 0) {
    return true
  }

  const place = await findPlace($)

  if (typeof place === 'string') {
    return false
  }

  let isDone = true

  for (const bundle of removing) {
    try {
      const { status, json } = await askServer($, place.config, 'DELETE', `/v1/bundles/${bundle}`)
      refusedIn(status, json)
      await setUpload($, bundle, undefined)
    } catch {
      isDone = false
    }
  }

  for (const holder of sending) {
    if (!isCurrent()) {
      return true
    }

    // One that can't go now doesn't hold up the next.
    await sendBundle($, place, holder, isCurrent).catch(() => {
      isDone = false
    })
  }

  return isDone
}

/** Sends and removes files for as long as this run of the link lasts, a little later each time something doesn't go through. */
export async function runUploads($: EngineInterface, place: SessionPlace, isCurrent: () => boolean): Promise<void> {
  let misses = 0

  while (isCurrent()) {
    const woken = new AbortController()
    uploader.nudge = () => woken.abort()
    const before = changes.revision
    // A session that has moved uploads nothing until the link is started from there.
    const isDone = connection.target === '' || (await hasMovedFrom($, place)) || (await sendRound($, isCurrent).catch(() => false))

    if (!isCurrent()) {
      return
    }

    if (!isDone) {
      await $.clock.sleep(SERVER_BACKOFF[Math.min(misses, SERVER_BACKOFF.length - 1)] ?? 60000)
      misses += 1
    } else {
      misses = 0

      if (changes.revision === before && !woken.signal.aborted) {
        await nextChange(woken.signal)
      }
    }
  }
}
