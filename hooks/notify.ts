// Notifications to a person who is away.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { NOTIFIER } from './names'
import { START } from './start'
import { cut, oneLine } from './text'

// The session's state read or written here. Each file has to name its own.
const isOff = atom({ plugin: 'cc-docket', key: 'isOff' } as const, START.isOff)
const lastActAt = atom({ plugin: 'cc-docket', key: 'lastActAt' } as const, START.lastActAt)
const notifying = atom({ plugin: 'cc-docket', key: 'notifying' } as const, START.notifying)
const lastNotifiedAt = atom({ plugin: 'cc-docket', key: 'lastNotifiedAt' } as const, START.lastNotifiedAt)
const lastNotice = atom({ plugin: 'cc-docket', key: 'lastNotice' } as const, START.lastNotice)

/**
 * How long the person may have done nothing before they count as away: the
 * blocking dialog is shown to someone who is there, and queued for someone
 * who is not.
 */
export const QUIET_MS = 2 * 60 * 1000

/** No more than one notification in this long, however many questions arrive. */
const NOTIFY_GAP_MS = 60 * 1000
/** How long a test notification waits, so the person can look away first. */
export const TEST_DELAY_MS = 20 * 1000

/**
 * Tells a person who is away that Claude has stopped. Only for what stops
 * Claude, only when they have been quiet, and at most once a minute: a
 * notification they did not need costs more than one they missed.
 *
 * It goes through Claude Code's own notifier, which decides for itself
 * whether the person is at the terminal and where a notification can go. No
 * such tool, or a refusal, does not stop the question being queued; what
 * became of the call is kept, and `/docket notify` shows it.
 */
export async function pushNotice($: EngineInterface, message: string): Promise<string> {
  let outcome: string

  try {
    const reply: unknown = await $.tool.call({
      tool: NOTIFIER,
      message: cut(message, 190),
      status: 'proactive',
    })
    outcome = `the notifier replied: ${oneLine(typeof reply === 'string' ? reply : JSON.stringify(reply) ?? 'nothing', 300)}`
  } catch (error) {
    outcome = `the call failed: ${oneLine(error instanceof Error ? error.message : String(error), 300)}`
  }

  await update($, lastNotice, () => outcome)

  return outcome
}

export async function notifyAway($: EngineInterface, message: string): Promise<void> {
  const now = await $.clock.now()

  if (
    (await read($, isOff)) ||
    (await read($, notifying)) === 'never' ||
    now - (await read($, lastActAt)) < QUIET_MS ||
    now - (await read($, lastNotifiedAt)) < NOTIFY_GAP_MS
  ) {
    return
  }

  await update($, lastNotifiedAt, () => now)
  // Called a moment later and not awaited: this runs inside Claude's own tool
  // call, which should not wait on another.
  $.clock.after(50, () => {
    void pushNotice($, message)
  })
}
