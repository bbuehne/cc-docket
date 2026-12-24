// How each setting is kept, and telling Claude of the ones it must know.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { wakeDocket } from './changes'
import { fit } from './placement'
import { START } from './start'
import type { Level, PaneWidth, TextSize } from '../types'

// The session's state read or written here. Each file has to name its own.
const textSize = atom({ plugin: 'cc-docket', key: 'textSize' } as const, START.textSize)
const paneWidth = atom({ plugin: 'cc-docket', key: 'paneWidth' } as const, START.paneWidth)
const shrinksIdle = atom({ plugin: 'cc-docket', key: 'shrinksIdle' } as const, START.shrinksIdle)
const hasKeys = atom({ plugin: 'cc-docket', key: 'hasKeys' } as const, START.hasKeys)
const opensToMods = atom({ plugin: 'cc-docket', key: 'opensToMods' } as const, START.opensToMods)
const level = atom({ plugin: 'cc-docket', key: 'level' } as const, START.level)
const isOff = atom({ plugin: 'cc-docket', key: 'isOff' } as const, START.isOff)
const announced = atom({ plugin: 'cc-docket', key: 'announced' } as const, START.announced)

export const TEXT_SIZES: readonly TextSize[] = ['normal', 'large', 'largest']
export const TEXT_SIZE_KEY = 'setting:textSize'
export const KEYS_KEY = 'setting:keys'
export const MODS_KEY = 'setting:mods'
export const SERVER_KEY = 'setting:server'
export const PANE_WIDTH_KEY = 'setting:paneWidth'
export const SHRINKS_KEY = 'setting:shrinksIdle'

const SCALE = ['caption', 'footnote', 'body', 'heading', 'title'] as const
export type Step = (typeof SCALE)[number]

/** A step on the text scale, moved up for a larger setting and held at the top. */
export const enlarged = (step: Step, by: TextSize): Step =>
  SCALE[Math.min(SCALE.indexOf(step) + TEXT_SIZES.indexOf(by), SCALE.length - 1)] ?? step

/** Settings the person changed here that the store would not take yet, by key. */
export const unsaved = new Map<string, string | boolean>()

/** Keeps a setting for every session; one the store won't take now is tried again each minute. */
export async function saveSetting($: EngineInterface, key: string, value: string | boolean): Promise<void> {
  try {
    await $.store.set(key, value)
    unsaved.delete(key)
  } catch {
    unsaved.set(key, value)
  }
}

export async function savePaneWidth($: EngineInterface, width: PaneWidth): Promise<void> {
  await update($, paneWidth, () => width, { lasts: 'transcript' })
  await saveSetting($, PANE_WIDTH_KEY, width)
  await fit($)
}

export async function saveShrinks($: EngineInterface, isOn: boolean): Promise<void> {
  await update($, shrinksIdle, () => isOn, { lasts: 'transcript' })
  await saveSetting($, SHRINKS_KEY, isOn)
  await fit($)
}

export async function saveMods($: EngineInterface, isOn: boolean): Promise<void> {
  await update($, opensToMods, () => isOn, { lasts: 'transcript' })
  await saveSetting($, MODS_KEY, isOn)
  wakeDocket()
}

export async function saveKeys($: EngineInterface, isOn: boolean): Promise<void> {
  await update($, hasKeys, () => isOn, { lasts: 'transcript' })
  await saveSetting($, KEYS_KEY, isOn)
}

export async function saveTextSize($: EngineInterface, size: TextSize): Promise<void> {
  await update($, textSize, () => size, { lasts: 'transcript' })
  await saveSetting($, TEXT_SIZE_KEY, size)
}

const LEVEL_RULE: Record<Level, string> = {
  sparingly:
    'queue a question only when a wrong guess would cost real rework or cannot be undone. Decide everything else yourself, and record a decision the user might have wanted a say in with assume({ question, assumption }).',
  moderately:
    'queue a question at a real fork in approach: where reasonable people would choose differently and the choice changes what gets built. Decide small things (naming, formatting, obvious defaults) yourself.',
  freely:
    'queue a question wherever you would otherwise guess at what the user wants, preferences of style and naming included. Still decide by yourself what has one sensible answer.',
}

/** What Claude is told when a setting changes, and once after each start. */
export const levelNote = (now: Level, off = false): string =>
  off
    ? '[cc-docket] The user has switched CC-Docket off. Ask what you need in your reply, not with the ask tool, until they switch it back on. Questions already queued can still be answered.'
    : `[cc-docket] The user's queueing level is "${now}": ${LEVEL_RULE[now]}`

/** The settings as one word, to tell whether Claude has been told of them. */
export const stamp = (now: Level, off: boolean): string => (off ? `${now}|off` : now)

/**
 * Tells Claude of the settings at once: the note joins its next request, in
 * the middle of a turn too. Answers false when it could not be left; the
 * settings then stay unannounced, and the next prompt carries them.
 */
async function tellSettings($: EngineInterface, now: Level, off: boolean): Promise<boolean> {
  const before = await read($, announced)
  await update($, announced, () => stamp(now, off))

  // Another mod's refusal is an answer with `deny`; a failure is thrown.
  const isTold = await $.session
    .append({
      message: {
        type: 'user',
        content: [{ type: 'text', text: levelNote(now, off) }],
      },
    })
    .then(said => !('deny' in said), () => false)

  if (!isTold) {
    await update($, announced, () => before)
  }

  return isTold
}

/** Sets how readily Claude asks, and answers whether it has been told already. */
export async function setLevel($: EngineInterface, next: Level): Promise<boolean> {
  await update($, level, () => next, { lasts: 'transcript' })

  return tellSettings($, next, await read($, isOff))
}

/** What Claude is asked when the person wants its guesses looked over; `how` says where they asked. */
export const checkText = (how: string): string =>
  `I ${how}. Look over what you are working on and queue, with the ask tool, any decision you have been guessing at or are about to guess at, at my queueing level. If there is none, say so in a line.`

/** Has Claude look over its work for decisions it has been guessing at. */
export async function sweep($: EngineInterface): Promise<void> {
  if (await read($, isOff)) {
    $.ui.toast('Nothing was asked: CC-Docket is switched off here. "/docket on" switches it back.')

    return
  }

  void $.prompt
    .submit({
      text: checkText('pressed "Check for open questions" in the CC-Docket pane'),
      wait: false,
    })
    .catch(() =>
      $.ui.toast('That did not reach Claude. Try again in a moment.'),
    )
  $.ui.toast('Asked Claude to check for open questions.')
}

/** Switches the queue off or on, and tells Claude at once. */
export async function setOff($: EngineInterface, off: boolean): Promise<void> {
  const now = await read($, level)
  await update($, isOff, () => off, { lasts: 'transcript' })
  await tellSettings($, now, off)
}
