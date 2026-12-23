// Where the pane is placed, and how wide.

import { atom, read } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { PANE, TITLE } from './names'
import { isWaiting, readQuestions } from './queue'
import { START } from './start'
import type { PaneWidth } from '../types'

// The session's state read or written here. Each file has to name its own.
const paneWidth = atom({ plugin: 'cc-docket', key: 'paneWidth' } as const, START.paneWidth)
const shrinksIdle = atom({ plugin: 'cc-docket', key: 'shrinksIdle' } as const, START.shrinksIdle)

/**
 * The pane as it was last placed: whether the person has shut it, and the
 * columns last asked for, to ask again only when they change (`null` until it
 * has been opened from here).
 */
export const placing: { isShut: boolean; columns: number | undefined | null } = { isShut: false, columns: null }

export const PANE_WIDTHS: readonly PaneWidth[] = ['auto', 'min', 'narrow', 'medium', 'wide']
// Columns of text asked of the terminal. It gives a pane at least 24 and at
// most 45% of the window, whatever is asked.
const PANE_COLUMNS: Record<Exclude<PaneWidth, 'auto'>, number> = {
  min: 24,
  narrow: 36,
  medium: 48,
  wide: 64,
}

/**
 * The width to ask of a terminal, or nothing where the surface decides: the
 * desktop app, a terminal left on automatic, a client that draws no pane.
 */
async function columnsWanted($: EngineInterface): Promise<number | undefined> {
  try {
    if ((await $.session.surface()) !== 'terminal') {
      return undefined
    }

    const isIdle = !(await readQuestions($)).some(isWaiting)

    if (isIdle && (await read($, shrinksIdle))) {
      return PANE_COLUMNS.min
    }

    const width = await read($, paneWidth)

    return width === 'auto' ? undefined : PANE_COLUMNS[width]
  } catch {
    return undefined
  }
}

/** Opens the pane, or retitles an open one, at the width the settings ask for. */
export async function openPane($: EngineInterface, extra: { focus?: true } = {}) {
  const columns = await columnsWanted($)
  placing.columns = columns
  placing.isShut = false

  // With no surface attached, as for a moment during a reload or while only a
  // phone that draws no panes is connected, there is nowhere to place it: that
  // is the pane not placed, not a failure, and `/docket pane` says so. Any
  // other refusal is a real one and is passed on.
  try {
    return await $.ui.open({ id: PANE, title: TITLE, ...(columns === undefined ? {} : { columns }), ...extra })
  } catch (error) {
    if (/no-surface/.test(error instanceof Error ? error.message : String(error))) {
      return { isPlaced: false }
    }

    throw error
  }
}

/** Asks for a new width when the settings or the queue have changed what it should be. */
export async function fit($: EngineInterface): Promise<void> {
  if (placing.isShut || placing.columns === null) {
    return
  }

  if ((await columnsWanted($)) !== placing.columns) {
    await openPane($).catch(() => undefined)
  }
}
