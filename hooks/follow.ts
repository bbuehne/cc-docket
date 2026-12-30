// Following settings changed in another session.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { wakeDocket } from './changes'
import { PANE_WIDTHS, fit } from './placement'
import { pruneDevices } from './server/apply'
import { connection, setServerStatus } from './server/connection'
import { followLeftOut, followMove, startServer, stopServer } from './server/leaving-out'
import {
  KEYS_KEY,
  MODS_KEY,
  PANE_WIDTH_KEY,
  SERVER_KEY,
  SHRINKS_KEY,
  TEXT_SIZES,
  TEXT_SIZE_KEY,
  saveSetting,
  unsaved,
} from './settings'
import { START } from './start'

// The session's state read or written here. Each file has to name its own.
const textSize = atom({ plugin: 'cc-docket', key: 'textSize' } as const, START.textSize)
const paneWidth = atom({ plugin: 'cc-docket', key: 'paneWidth' } as const, START.paneWidth)
const shrinksIdle = atom({ plugin: 'cc-docket', key: 'shrinksIdle' } as const, START.shrinksIdle)
const hasKeys = atom({ plugin: 'cc-docket', key: 'hasKeys' } as const, START.hasKeys)
const opensToMods = atom({ plugin: 'cc-docket', key: 'opensToMods' } as const, START.opensToMods)
const usesServer = atom({ plugin: 'cc-docket', key: 'usesServer' } as const, START.usesServer)
const serverStatus = atom({ plugin: 'cc-docket', key: 'serverStatus' } as const, START.serverStatus)

/**
 * The text size is the person's, not a conversation's: it is kept in the
 * store, and each session copies it into its own state to draw from.
 */
export async function loadTextSize($: EngineInterface): Promise<void> {
  try {
    // What could not be saved is tried again first: read back over, the
    // person's change would be undone by the value it replaced.
    for (const [key, value] of [...unsaved]) {
      await saveSetting($, key, value)
    }

    // One still not saved is left as the person set it here.
    const storedSetting = async (key: string): Promise<unknown> =>
      unsaved.has(key) ? undefined : $.store.get(key)
    const kept = await storedSetting(TEXT_SIZE_KEY)
    const size = TEXT_SIZES.find(one => one === kept)

    if (size !== undefined && size !== (await read($, textSize))) {
      await update($, textSize, () => size, { lasts: 'transcript' })
    }

    const keys = await storedSetting(KEYS_KEY)

    if (typeof keys === 'boolean' && keys !== (await read($, hasKeys))) {
      await update($, hasKeys, () => keys, { lasts: 'transcript' })
    }

    const server = await storedSetting(SERVER_KEY)

    if (typeof server === 'boolean' && server !== (await read($, usesServer))) {
      await update($, usesServer, () => server, { lasts: 'transcript' })
      // Turned on or off in another session: this one follows.
      void (server ? startServer($) : stopServer($, true)).catch(() => undefined)
    }

    // Moved to another project, or its project left out or brought back in
    // another session: this one follows.
    if (connection.config !== undefined) {
      await followMove($).catch(() => undefined)
      // If it can't be told whether this project is left out, nothing is sent.
      await followLeftOut($).catch(async () => {
        const state = (await read($, serverStatus)).state

        if (connection.target !== '' || state === 'on' || state === 'connecting') {
          await stopServer($, true)
          await setServerStatus($, 'error', "CC-Docket couldn't tell whether this project is left out, so it sends nothing.")
          connection.leftOut = undefined
        }
      })
    }

    await pruneDevices($)

    const mods = await storedSetting(MODS_KEY)

    if (typeof mods === 'boolean' && mods !== (await read($, opensToMods))) {
      await update($, opensToMods, () => mods, { lasts: 'transcript' })
      wakeDocket()
    }

    const keptWide = keptWidth(await storedSetting(PANE_WIDTH_KEY))
    const wide = PANE_WIDTHS.find(one => one === keptWide)

    if (wide !== undefined && wide !== (await read($, paneWidth))) {
      await update($, paneWidth, () => wide, { lasts: 'transcript' })
    }

    const shrinks = await storedSetting(SHRINKS_KEY)

    if (typeof shrinks === 'boolean' && shrinks !== (await read($, shrinksIdle))) {
      await update($, shrinksIdle, () => shrinks, { lasts: 'transcript' })
    }

    await fit($)
  } catch {
    // Without the store the session keeps what it has.
  }
}

const keptWidth = (value: unknown): string => (typeof value === 'string' ? value : '')
