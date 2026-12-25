// Files that stakeholders sent in and the person passed on: fetched to this
// computer for Claude to look at, and deleted once the server no longer keeps
// them. Other people made them, so nothing about them is taken on trust: not
// the name, not the type, not the size.

import type { EngineInterface } from 'claude-code'
import { sha256 } from '../vendor/p256'
import { asText, oneLine } from '../text'
import { addressProblemOf, askServer, changeStored, connection } from './connection'
import type { ServerConfig } from './connection'
import { PIECE, PIECE_MS, bytesOf, digestOf, hexOf } from './files'

/** One file as the server describes it. */
export type Passed = { id: number; person: string; name: string; type: string; size: number; digest: string }

/** Which files are kept here, for every session on this computer. */
const KEPT_KEY = 'server:passed-files'
type Kept = { [name: string]: { folder: string; path: string; project: string; at: number } }

/** The largest file fetched. The server's own limit is lower unless its owner raised it. */
const FILE_BYTES = 200 * 1024 * 1024
/** No server keeps one longer than this, so neither is one kept here, whatever becomes of the server. */
const KEPT_MS = 90 * 24 * 60 * 60 * 1000
/** How often a piece is tried, and how long is waited between. */
const TRIES_MS = [2000, 10000]

/**
 * The ending a file gets, by its type. Its own is not used: a name can say
 * anything, and an ending decides what opens, or runs, a file.
 */
const ENDINGS: { [type: string]: string } = {
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/flac': 'flac',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'text/plain': 'txt',
}

export const passedIn = (value: unknown): Passed[] =>
  (Array.isArray(value) ? value : []).slice(0, 50).flatMap(one => {
    const { id, person, name, type, size, digest } = (typeof one === 'object' && one !== null ? one : {}) as Partial<Record<keyof Passed, unknown>>

    return Number.isSafeInteger(id) && (id as number) > 0 && Number.isSafeInteger(size) && (size as number) > 0 && typeof digest === 'string' && /^[0-9a-f]{64}$/.test(digest)
      ? [{ id: id as number, person: oneLine(person, 40) || 'someone', name: oneLine(name, 200) || 'file', type: asText(type), size: size as number, digest }]
      : []
  })

/** A name that is only a name on every system: no folders, no ending of its own, nothing a shell or Windows reads otherwise. */
export const safeName = (name: string, type: string): string => {
  const stem = name.replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60)

  // The front keeps a name such as "con" or "aux" from being a device's.
  return `file-${stem || 'unnamed'}.${Object.hasOwn(ENDINGS, type) ? ENDINGS[type] : 'bin'}`
}

const keptIn = (value: unknown): Kept =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? { ...(value as Kept) } : {}

/** The server, as part of a folder's name: two servers may both have a file 7. */
const tagOf = (config: ServerConfig): string => hexOf(sha256(new TextEncoder().encode(config.url))).slice(0, 10)

async function folderFor($: EngineInterface, name: string): Promise<string | undefined> {
  const set = await $.env.get('CLAUDE_CONFIG_DIR')
  const home = (await $.env.get('USERPROFILE')) || (await $.env.get('HOME'))
  const base = set || (home ? `${home}/.claude` : undefined)

  return base === undefined ? undefined : `${base.replace(/[\\/]+$/, '')}/cc-docket/from-stakeholders/${name}`
}

/** A file that is not to be had, for a reason worth telling; anything else thrown may go better later. */
class NotToBeHad extends Error {}

/** Where to fetch a file now. The address works by itself, for a short while. */
async function addressOf($: EngineInterface, config: ServerConfig, target: string, id: number): Promise<string> {
  const { status, json } = await askServer($, config, 'GET', `/v1/targets/${target}/passed-files/${id}`)

  if (status === 404) {
    throw new NotToBeHad('the server no longer keeps it')
  }

  const address = asText(json.address)

  if (status !== 200) {
    throw new Error(`the server answered ${status}`)
  }

  if (addressProblemOf(address) !== undefined) {
    throw new NotToBeHad('the server gave no usable address for it')
  }

  return address
}

/** One piece of a file, asked for as a part, so that none is over what one call may bring. */
async function fetchPiece($: EngineInterface, address: string, from: number, length: number): Promise<Uint8Array> {
  // The address carries what lets us in. The server's key is not sent.
  const stream = $.http.stream(address, {
    headers: { Range: `bytes=${from}-${from + length - 1}` },
    timeoutMs: PIECE_MS,
    redirect: 'manual',
  }, { as: 'bytes' })
  const bytes = new Uint8Array(length)
  let at = 0

  for await (const { base64 } of stream) {
    const some = bytesOf(base64 ?? '')

    if (at + some.length > length) {
      throw new Error('more came than was asked for')
    }

    bytes.set(some, at)
    at += some.length
  }

  const { status } = await stream.result

  // All of a file may come as a plain 200.
  if (status !== 206 && !(status === 200 && from === 0)) {
    throw new Error(`the file service answered ${status}`)
  }

  if (at !== length) {
    throw new Error('it did not all come')
  }

  return bytes
}

const base64Of = (bytes: Uint8Array): string => {
  const quick = (bytes as { toBase64?: () => string }).toBase64?.()

  if (quick !== undefined) {
    return quick
  }

  let text = ''

  for (let at = 0; at < bytes.length; at += 8192) {
    text += String.fromCharCode(...bytes.subarray(at, at + 8192))
  }

  return btoa(text)
}

/**
 * Puts pieces together. The engine writes at most 4 MiB at a time and can't
 * add to a file, so the system does it. Every name here is one of ours: hex
 * digits and a dash, in a folder given apart.
 */
async function join($: EngineInterface, folder: string, pieces: readonly string[], whole: string): Promise<void> {
  const isWindows = await $.session.machine().then(one => one.sysname === 'Windows_NT', () => false)
  const argv = isWindows
    ? ['cmd', '/d', '/c', 'copy', '/b', '/y', pieces.join('+'), whole]
    : ['sh', '-c', 'out=$1; shift; cat "$@" > "$out"', 'sh', whole, ...pieces]
  const { exitCode } = await $.process.run(argv, { cwd: folder, timeoutMs: PIECE_MS })

  if (exitCode !== 0) {
    throw new NotToBeHad('its pieces could not be put together on this computer')
  }
}

/** Fetches one file, or finds it here already. Answers where it is, or why it isn't. */
export async function fetchPassed($: EngineInterface, config: ServerConfig, target: string, file: Passed): Promise<{ path: string } | { problem: string }> {
  if (file.size > FILE_BYTES) {
    return { problem: 'it is too large' }
  }

  const name = `${tagOf(config)}-${file.id}`
  const folder = await folderFor($, name)

  if (folder === undefined) {
    return { problem: 'there is no home folder to keep it in' }
  }

  const path = `${folder}/${safeName(file.name, file.type)}`
  const isWhole = async (at: string): Promise<boolean> => {
    const stat = await $.fs.stat(at).catch(() => undefined)

    return stat?.kind === 'file' && stat.size === file.size && (await digestOf($, at, file.size)).digest === file.digest
  }

  // Another session of the project may have fetched it.
  if (await isWhole(path).catch(() => false)) {
    return { path }
  }

  // Of this attempt alone: two sessions may fetch the same file at once.
  const mark = hexOf(crypto.getRandomValues(new Uint8Array(6)))
  const made: string[] = []

  try {
    // Noted first: whatever stops this halfway, what it left is found and deleted.
    const at = await $.clock.now()
    await changeStored($, KEPT_KEY, value => ({ ...keptIn(value), [name]: { folder, path, project: connection.project, at } }))
    let address = await addressOf($, config, target, file.id)

    for (let piece = 0; piece * PIECE < file.size; piece += 1) {
      const from = piece * PIECE
      const length = Math.min(PIECE, file.size - from)

      for (let tries = 0; ; tries += 1) {
        try {
          const bytes = await fetchPiece($, address, from, length)
          made.push(`${mark}-${piece}`)
          await $.fs.write(`${folder}/${mark}-${piece}`, { base64: base64Of(bytes) })
          break
        } catch (error) {
          const wait = TRIES_MS[tries]

          if (wait === undefined || error instanceof NotToBeHad) {
            throw error
          }

          await $.clock.sleep(wait)
          // The one before may have run out.
          address = await addressOf($, config, target, file.id)
        }
      }
    }

    const pieces = [...made]
    let whole = pieces[0] ?? ''

    if (pieces.length > 1) {
      whole = `${mark}-whole`
      made.push(whole)
      await join($, folder, pieces, whole)
    }

    if (!(await isWhole(`${folder}/${whole}`))) {
      return { problem: 'what came is not the file that was sent in' }
    }

    await $.fs.rename(`${folder}/${whole}`, path)

    return { path }
  } catch (error) {
    return { problem: error instanceof NotToBeHad ? error.message : 'it could not be fetched' }
  } finally {
    for (const one of made) {
      await $.fs.remove(`${folder}/${one}`).catch(() => undefined)
    }
  }
}

/** Deletes one folder of ours with all in it. Answers whether nothing is left. */
async function removeFolder($: EngineInterface, folder: string): Promise<boolean> {
  if (!(await $.fs.exists(folder))) {
    return true
  }

  for (const one of await $.fs.list(folder)) {
    await $.fs.remove(`${folder}/${one.name}`)
  }

  await $.fs.remove(folder)

  return true
}

/**
 * Deletes the files the server no longer keeps. It says so only of this
 * session's project; those of other projects wait for a session there, or
 * until they are too old for any server to keep.
 */
export async function sweepPassed($: EngineInterface, config: ServerConfig, target: string): Promise<void> {
  const now = await $.clock.now()
  const tag = `${tagOf(config)}-`

  for (const [name, one] of Object.entries(keptIn(await $.store.get(KEPT_KEY)))) {
    let isOver = now - one.at > KEPT_MS

    if (!isOver && name.startsWith(tag) && one.project === connection.project) {
      const { status, json } = await askServer($, config, 'GET', `/v1/targets/${target}/passed-files/${name.slice(tag.length)}`)
      // A 404 also comes from a server that lost this session, or is older
      // than this: neither says anything of the file.
      isOver = status === 404 && json.detail === 'no such file'
    }

    // One that can't be deleted now, as while it is open, stays noted for the next time.
    if (isOver && (await removeFolder($, one.folder).catch(() => false))) {
      await changeStored($, KEPT_KEY, value => {
        const { [name]: _gone, ...rest } = keptIn(value)

        return rest
      })
    }
  }
}
