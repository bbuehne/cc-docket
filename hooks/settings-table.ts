// Every setting with choices: what the pane shows for it, and what `/docket` says.
//
// A new setting is a line in SETTINGS, and a case in `chosen` and in `choose`.
// The pane draws it and `/docket` answers for it without more.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { loadTextSize } from './follow'
import { publish } from './sessions'
import { saveKeys, saveMods, savePaneWidth, saveShrinks, saveTextSize, setLevel } from './settings'
import { START } from './start'
import { inSentence } from './text'
import type { Catching, Level, Notifying, PaneWidth, Sharing, TextSize, Walking } from '../types'

// The session's state read or written here. Each file has to name its own.
const sharing = atom({ plugin: 'cc-docket', key: 'sharing' } as const, START.sharing)
const walking = atom({ plugin: 'cc-docket', key: 'walking' } as const, START.walking)
const textSize = atom({ plugin: 'cc-docket', key: 'textSize' } as const, START.textSize)
const paneWidth = atom({ plugin: 'cc-docket', key: 'paneWidth' } as const, START.paneWidth)
const shrinksIdle = atom({ plugin: 'cc-docket', key: 'shrinksIdle' } as const, START.shrinksIdle)
const hasKeys = atom({ plugin: 'cc-docket', key: 'hasKeys' } as const, START.hasKeys)
const opensToMods = atom({ plugin: 'cc-docket', key: 'opensToMods' } as const, START.opensToMods)
const level = atom({ plugin: 'cc-docket', key: 'level' } as const, START.level)
const catching = atom({ plugin: 'cc-docket', key: 'catching' } as const, START.catching)
const notifying = atom({ plugin: 'cc-docket', key: 'notifying' } as const, START.notifying)

/** One value a setting can have. */
type Choice<Value extends string = string> = {
  value: Value
  /** On its button. */
  label: string
  /** Under the buttons while it is chosen, and after it is chosen by command. */
  help: string
  /** Other words `/docket` takes for it. */
  aliases?: readonly string[]
  /** In a sentence, where that is not simply its label. */
  said?: string
}

export type Setting = {
  /** The first part of its buttons' keys. */
  key: string
  /** Above its buttons. */
  title: string
  /** The word after `/docket`. */
  verb: string
  choices: readonly Choice[]
  /** What `/docket` says before the value: as it is, and once changed. */
  is: string
  now: string
  /** How to change it by command. */
  change: string
  /** Where the help goes when `/docket` only says how the setting stands. */
  helpWhenAsked?: 'before change' | 'after change'
  /** Kept for every session on this computer, not for this conversation. */
  isForAll?: true
  /** Drawn and used in a terminal alone. */
  isForTerminal?: true
}

/** Choices given as one record, so that leaving out a value is a type error. */
const choicesOf = <Value extends string>(
  choices: Record<Value, Omit<Choice, 'value'>>,
): readonly Choice<Value>[] =>
  (Object.keys(choices) as Value[]).map(value => ({ value, ...choices[value] }))

const WIDTH_HELP =
  'How wide the pane is beside the chat in a terminal, for every session on this computer. The terminal gives it at least 24 columns and at most 45% of the window, and a width you set by dragging wins. The desktop app is not affected: size the pane there as you do any other.'
const TEXT_HELP =
  'For every session on this computer. Buttons and the box you type in keep the size the app gives them, and a terminal has one size of its own.'

/** The settings, in the order the pane shows them. */
export const SETTINGS = [
  {
    key: 'notifying',
    title: 'Notify me',
    verb: 'notify',
    choices: choicesOf<Notifying>({
      blockers: {
        label: 'When Claude is stopped',
        help: 'A question that has stopped Claude asks Claude Code\'s own notifier to tell you, once, if you have been quiet for two minutes. Whether it arrives is up to Claude Code: try it with /docket notify test.',
        aliases: ['blocked', 'on'],
      },
      never: {
        label: 'Never',
        help: 'No notifications. You see a question when you look.',
        aliases: ['off'],
      },
    }),
    is: 'Notifications: ',
    now: 'Notifications: ',
    change: 'Change it with `/docket notify blocked` or `/docket notify never`; try one with `/docket notify test`.',
  },
  {
    key: 'text',
    title: 'Text size',
    verb: 'text',
    choices: choicesOf<TextSize>({
      normal: { label: 'Normal', help: TEXT_HELP },
      large: { label: 'Large', help: TEXT_HELP },
      largest: { label: 'Largest', help: TEXT_HELP },
    }),
    is: "The pane's text is: ",
    now: "The pane's text is now: ",
    change: 'Change it with `/docket text normal`, `/docket text large` or `/docket text largest`.',
    helpWhenAsked: 'after change',
    isForAll: true,
  },
  {
    key: 'width',
    title: 'Pane width',
    verb: 'width',
    choices: choicesOf<PaneWidth>({
      auto: { label: 'Automatic', help: WIDTH_HELP, aliases: ['automatic'] },
      min: { label: 'Minimum', help: WIDTH_HELP, aliases: ['minimum'] },
      narrow: { label: 'Narrow', help: WIDTH_HELP },
      medium: { label: 'Medium', help: WIDTH_HELP },
      wide: { label: 'Wide', help: WIDTH_HELP },
    }),
    is: "The pane's width in a terminal is: ",
    now: "The pane's width in a terminal is now: ",
    change: 'Change it with `/docket width auto`, `min`, `narrow`, `medium` or `wide`.',
    helpWhenAsked: 'after change',
    isForAll: true,
    isForTerminal: true,
  },
  {
    key: 'idle',
    title: 'When nothing is waiting',
    verb: 'idle',
    choices: choicesOf<'keep' | 'shrink'>({
      keep: {
        label: 'Keep the width',
        help: 'Keeps its width whether or not anything is waiting.',
        said: 'keeps its width',
      },
      shrink: {
        label: 'Shrink to the minimum',
        help: 'Shrinks to the minimum while nothing is waiting, and returns to its width when something is.',
        said: 'shrinks',
      },
    }),
    is: 'With nothing waiting, the pane in a terminal: ',
    now: 'With nothing waiting, the pane in a terminal now: ',
    change: 'Change it with `/docket idle shrink` or `/docket idle keep`.',
    helpWhenAsked: 'after change',
    isForAll: true,
    isForTerminal: true,
  },
  {
    key: 'keys',
    title: 'Number keys answer the top question',
    verb: 'keys',
    choices: choicesOf<'off' | 'on'>({
      off: {
        label: 'Off',
        help: 'Off: no key answers a question. Turn it on to press the options of the question at the top with 1 to 6 while the pane has the keyboard.',
      },
      on: {
        label: 'On',
        help: 'On: while the pane has the keyboard, 1 to 6 press the options of the question at the top. The pane has the keyboard after you click in it, or after /docket pane, until you click back in the prompt or press Esc. A number typed then answers the question, so look where you are typing.',
      },
    }),
    is: 'Number keys for the question at the top are: ',
    now: 'Number keys for the question at the top are now: ',
    change: 'Change it with `/docket keys on` or `/docket keys off`.',
    helpWhenAsked: 'after change',
    isForAll: true,
  },
  {
    key: 'mods',
    title: 'Let other mods read and answer the queue',
    verb: 'mods',
    choices: choicesOf<'off' | 'on'>({
      off: {
        label: 'Off',
        help: 'Off: CC-Docket offers the queue to no other mod, and none can answer it. A mod you install can still read what CC-Docket keeps while it runs, as mods can read each other\'s, so install only mods you trust. Turn this on only for a mod you trust with your questions, such as a bridge to another app you use.',
      },
      on: {
        label: 'On',
        help: 'On: other mods you have installed, such as a bridge to another app, can read every question and task here, in full, and answer them. Each answer says where it was given. Nothing else changes, and CC-Docket itself still sends nothing anywhere.',
      },
    }),
    is: 'Other mods reading and answering the queue: ',
    now: 'Other mods reading and answering the queue: now ',
    change: 'Change it with `/docket mods on` or `/docket mods off`.',
    helpWhenAsked: 'after change',
    isForAll: true,
  },
  {
    key: 'walking',
    title: 'Take me through a task',
    verb: 'tasks',
    choices: choicesOf<Walking>({
      all: {
        label: 'All at once',
        help: 'A task shows all its steps as a list you can tick, with one Done button.',
      },
      steps: {
        label: 'Step by step',
        help: 'A task shows one step at a time. "Done, next step" moves on, and "I\'m stuck on this step" asks Claude about that one.',
      },
      summary: {
        label: 'Summary',
        help: 'A task shows what is needed and why. Its steps stay folded away until you ask for them.',
      },
    }),
    is: "A task's steps are shown: ",
    now: "A task's steps are now shown: ",
    change: 'Change it with `/docket tasks all`, `/docket tasks steps` or `/docket tasks summary`.',
  },
  {
    key: 'sharing',
    title: 'Tell my other sessions',
    verb: 'share',
    choices: choicesOf<Sharing>({
      counts: {
        label: 'Counts only',
        help: 'Your other sessions are told this folder\'s name and how many questions wait here. No question\'s text leaves this session.',
      },
      text: {
        label: 'The first question too',
        help: 'Your other sessions are also shown the first question waiting here, so you can tell whether to come over. Its text is kept in Claude Code\'s plugin store while it waits.',
      },
    }),
    is: 'Other sessions are told: ',
    now: 'Other sessions are now told: ',
    change: 'Change it with `/docket share counts` or `/docket share text`.',
  },
  {
    key: 'catching',
    title: "Catch Claude's blocking dialog",
    verb: 'dialog',
    choices: choicesOf<Catching>({
      quiet: {
        label: "When I've been quiet",
        help: 'If you have typed or pressed something in the last two minutes, Claude\'s blocking dialog is shown as usual. Otherwise its questions are queued here and Claude carries on.',
      },
      always: {
        label: 'Always',
        help: 'Claude\'s blocking dialog is never shown: its questions are queued here.',
      },
      never: { label: 'Never', help: 'Claude\'s blocking dialog is shown as usual.' },
    }),
    is: "Claude's blocking dialog is caught: ",
    now: "Claude's blocking dialog is now caught: ",
    change: 'Change it with `/docket dialog quiet`, `always` or `never`.',
  },
  {
    key: 'level',
    title: 'How readily Claude asks',
    verb: 'asks',
    choices: choicesOf<Level>({
      sparingly: {
        label: 'Sparingly',
        help: 'Only when a wrong guess would cost real rework. Claude decides the rest and notes it under "moved on".',
      },
      moderately: {
        label: 'Moderately',
        help: 'At real forks in approach. Claude decides small things itself.',
      },
      freely: { label: 'Freely', help: 'Whenever Claude would otherwise guess at what you want.' },
    }),
    is: 'Claude asks: ',
    now: 'Claude now asks: ',
    change: 'Change it with `/docket asks sparingly`, `moderately` or `freely`.',
    helpWhenAsked: 'before change',
  },
] as const satisfies readonly Setting[]

export type SettingKey = (typeof SETTINGS)[number]['key']

/** The value a setting has now. */
export async function chosen($: EngineInterface, key: SettingKey): Promise<string> {
  switch (key) {
    case 'notifying': return read($, notifying)
    case 'text': return read($, textSize)
    case 'width': return read($, paneWidth)
    case 'idle': return (await read($, shrinksIdle)) ? 'shrink' : 'keep'
    case 'keys': return (await read($, hasKeys)) ? 'on' : 'off'
    case 'mods': return (await read($, opensToMods)) ? 'on' : 'off'
    case 'walking': return read($, walking)
    case 'sharing': return read($, sharing)
    case 'catching': return read($, catching)
    case 'level': return read($, level)
  }
}

/**
 * Changes a setting to one of its choices. Answers false when Claude has to
 * hear of it and will only with the next prompt. `value` comes from the
 * table, never from outside.
 */
export async function choose($: EngineInterface, key: SettingKey, value: string): Promise<boolean> {
  switch (key) {
    case 'notifying':
      await update($, notifying, () => value as Notifying, { lasts: 'transcript' })
      break
    case 'text':
      await saveTextSize($, value as TextSize)
      break
    case 'width':
      await savePaneWidth($, value as PaneWidth)
      break
    case 'idle':
      await saveShrinks($, value === 'shrink')
      break
    case 'keys':
      await saveKeys($, value === 'on')
      break
    case 'mods':
      await saveMods($, value === 'on')
      break
    case 'walking':
      await update($, walking, () => value as Walking, { lasts: 'transcript' })
      break
    case 'sharing':
      await update($, sharing, () => value as Sharing, { lasts: 'transcript' })
      void publish($)
      break
    case 'catching':
      await update($, catching, () => value as Catching, { lasts: 'transcript' })
      break
    case 'level':
      return setLevel($, value as Level)
  }

  return true
}

/** What a setting's present choice is called. */
export async function chosenLabel($: EngineInterface, key: SettingKey): Promise<string> {
  const present = await chosen($, key)
  const choices: readonly Choice[] = SETTINGS.find(one => one.key === key)?.choices ?? []

  return choices.find(one => one.value === present)?.label ?? ''
}

const saidOf = (choice: Choice | undefined): string => choice?.said ?? inSentence(choice?.label ?? '')

/** `/docket <verb> [value]`: changes the setting, or says how it stands. Nothing for a verb that is no setting's. */
export async function runSetting(
  $: EngineInterface,
  verb: string,
  value: string,
): Promise<{ text: string; hasChanged: boolean } | undefined> {
  const setting = SETTINGS.find(one => one.verb === verb)

  if (setting === undefined) {
    return undefined
  }

  const { key, is, now, change, helpWhenAsked, isForAll }: Setting & { key: SettingKey } = setting
  const choices: readonly Choice[] = setting.choices
  const wanted = choices.find(one => one.value === value || one.aliases?.includes(value) === true)

  if (wanted !== undefined) {
    const isTold = await choose($, key, wanted.value)
    const later = isTold ? '' : ' It reaches Claude with your next prompt.'

    return { text: `${now}**${saidOf(wanted)}**. ${wanted.help}${later}`, hasChanged: true }
  }

  // Another session may have changed one that is kept for them all.
  if (isForAll === true) {
    await loadTextSize($)
  }

  const present = await chosen($, key)
  const choice = choices.find(one => one.value === present)
  const help = choice?.help ?? ''
  const rest =
    helpWhenAsked === 'before change' ? `${help} ${change}` : helpWhenAsked === 'after change' ? `${change} ${help}` : change

  return { text: `${is}**${saidOf(choice)}**. ${rest}`, hasChanged: false }
}
