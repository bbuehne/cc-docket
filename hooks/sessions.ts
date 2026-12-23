// How the queue stands in the other sessions, and telling them of this one.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { inQueueOrder, isBlocker, isWaiting, readQuestions } from './queue'
import { START } from './start'
import { oneLine } from './text'
import type { Elsewhere } from '../types'

// The session's state read or written here. Each file has to name its own.
const elsewhere = atom({ plugin: 'cc-docket', key: 'elsewhere' } as const, START.elsewhere)
const sharing = atom({ plugin: 'cc-docket', key: 'sharing' } as const, START.sharing)
const hidesOthers = atom({ plugin: 'cc-docket', key: 'hidesOthers' } as const, START.hidesOthers)

/** What a session's entry in the store is keyed by, before its id. */
export const ENTRY = 'session:'
/** How much of a shared question another session is shown. */
const TOP_LENGTH = 80
/** An entry older than this was not renewed: its session has gone. */
const STALE_MS = 3 * 60 * 1000

export const folderOf = (cwd: string): string =>
  cwd.split(/[\\/]/).filter(part => part !== '').pop() ?? cwd

/** An entry as read back from the store, or nothing if it is not one. */
const asElsewhere = (value: unknown): Elsewhere | undefined => {
  if (typeof value !== 'object' || value === null) {
    return undefined
  }

  const { folder, blocking, waiting, at, top } = value as Record<string, unknown>

  if (
    typeof folder !== 'string' ||
    typeof blocking !== 'number' ||
    typeof waiting !== 'number' ||
    typeof at !== 'number'
  ) {
    return undefined
  }

  // A model in another session wrote the question: it is cut and cleaned here
  // as a question of this session's is, before anyone is shown it.
  const first = oneLine(top, TOP_LENGTH)

  return {
    folder: oneLine(folder, 60),
    blocking,
    waiting,
    at,
    ...(first === '' ? {} : { top: first }),
  }
}

/**
 * Writes how this session's queue stands, or removes its entry when nothing
 * waits. The store is a file with a lock: a write that cannot get it is left
 * for the next minute.
 */
export async function publish($: EngineInterface): Promise<void> {
  try {
    const key = `${ENTRY}${await $.session.id()}`
    const all = await readQuestions($)
    const waiting = all.filter(isWaiting)
    const blocking = waiting.filter(isBlocker).length

    if (waiting.length === 0) {
      await $.store.delete(key)

      return
    }

    const entry: Elsewhere = {
      folder: folderOf(await $.session.cwd()),
      blocking,
      waiting: waiting.length - blocking,
      at: await $.clock.now(),
      ...((await read($, sharing)) === 'text'
        ? { top: oneLine(inQueueOrder(all)[0]?.text, TOP_LENGTH) }
        : {}),
    }
    await $.store.set(key, entry)
  } catch {
    // Renewed again within the minute.
  }
}

/** Reads the other sessions' entries into this session's state, dropping stale ones. */
export async function survey($: EngineInterface): Promise<Elsewhere[]> {
  const found: Elsewhere[] = []

  // Hidden for this conversation, as when its screen is shared or recorded:
  // nothing of the other sessions is read, so nothing of them can be drawn.
  if (await read($, hidesOthers)) {
    await update($, elsewhere, () => found)

    return found
  }

  try {
    const mine = `${ENTRY}${await $.session.id()}`
    const here = folderOf(await $.session.cwd())
    const now = await $.clock.now()

    for (const key of await $.store.keys()) {
      if (!key.startsWith(ENTRY) || key === mine) {
        continue
      }

      const entry = asElsewhere(await $.store.get(key))

      if (entry === undefined || now - entry.at > STALE_MS) {
        await $.store.delete(key).catch(() => undefined)
        continue
      }

      // A second session in this folder would read as this one by its name.
      found.push(
        entry.folder === here
          ? { ...entry, folder: `${entry.folder} (another session)` }
          : entry,
      )
    }
  } catch {
    // The store could not be read: say nothing of other sessions this time.
  }

  // Blocked sessions first, then the fullest.
  found.sort((a, b) => b.blocking - a.blocking || b.waiting - a.waiting)
  await update($, elsewhere, () => found)

  return found
}

export const standingOf = (one: Elsewhere): string =>
  [one.blocking > 0 && `${one.blocking} blocking`, one.waiting > 0 && `${one.waiting} waiting`]
    .filter(Boolean)
    .join(', ') + (one.top === undefined ? '' : ` (${one.top})`)

/** The other sessions in a line, or nothing when none has anything waiting. */
export const elsewhereText = (others: readonly Elsewhere[]): string =>
  others.length === 0
    ? ''
    : `Other sessions: ${others.map(one => `**${one.folder}** ${standingOf(one)}`).join(' · ')}. \`/docket\` in each shows its questions.`
