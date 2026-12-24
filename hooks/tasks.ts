// What only the person can do: its steps, and saying that it is done or can't be.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { deliverAnswer } from './answers'
import type { Delivery } from './answers'
import { updateQuestions } from './changes'
import { STEP_LENGTH, stepAtOf, stepsOf } from './queue'
import { NOTE_LENGTH, post, withOrigin } from './sending'
import type { Origin, Via } from './sending'
import { START } from './start'
import { oneLine, withId } from './text'
import type { Question } from '../types'

// The session's state read or written here. Each file has to name its own.
const seen = atom({ plugin: 'cc-docket', key: 'seen' } as const, START.seen)
const discussing = atom({ plugin: 'cc-docket', key: 'discussing' } as const, START.discussing)
const walking = atom({ plugin: 'cc-docket', key: 'walking' } as const, START.walking)

/** What Claude needs beside a task's outcome: the work it held up, and who asked. */
const taskNotes = (task: Question): string => {
  const stops = task.blocks === undefined ? '' : ` It held up: ${task.blocks}.`
  const asker =
    task.agentId === undefined
      ? ''
      : task.orphan === undefined
        ? ` A subagent (${task.agentId}) asked for it: tell that agent.`
        : ` The subagent that asked (${task.agentId}) has finished: restart or redo that work now.`

  return `${stops}${asker}`
}

/**
 * The steps the person left unticked, for Claude: what may be outstanding or
 * in doubt. Each goes with its words, since the call that listed them may be
 * long gone from the conversation, and with what to make of it. Nothing when
 * none is ticked, since a person who does not use the boxes has said nothing
 * by leaving them empty, and nothing when all are.
 */
const tickNotes = (task: Question, outcome: 'done' | 'cant'): string => {
  const steps = stepsOf(task)
  const ticked = (task.ticked ?? []).filter(at => at < steps.length)
  const left = steps.map((_, at) => at).filter(at => !ticked.includes(at))

  if (ticked.length === 0 || left.length === 0) {
    return ''
  }

  const named = left.map(at => `step ${at + 1} ("${oneLine(steps[at] ?? '', 100)}")`).join(', ')
  const then =
    outcome === 'done'
      ? 'Treat those as possibly not done: check them if you can, and ask if you cannot.'
      : 'Those are likely where it stopped.'

  return ` Of its ${steps.length} steps they ticked the others and left unticked: ${named}. ${then}`
}

/**
 * The person has done it. Claude is told, and told to check where it said it
 * could. False when the task had already left the queue, and nothing was sent.
 */
export async function finishTask(
  $: EngineInterface,
  task: Question,
  note: string,
  via: Via,
  origin?: Origin,
): Promise<Delivery> {
  const said = withOrigin(oneLine(note, Infinity), NOTE_LENGTH, 'in', origin)
  const check =
    task.check === undefined
      ? ''
      : ` You said you would check it: ${task.check.replace(/[.\s]+$/, '')}. Check now, and if it is not done say so and queue the task again.`

  return deliverAnswer(
    $,
    { id: task.id, reply: said === '' ? 'Done' : `Done: ${said}`, ...(origin === undefined ? { typed: note } : {}) },
    now => `The user says task ${now.id} is done${said === '' ? '' : `, with this note: ${said}`}. (The task was: "${now.text}")${tickNotes(now, 'done')}${taskNotes(now)}${check}`,
    via,
  )
}

/**
 * The person cannot do it. Claude is told to find another way, or to say the
 * work is not done.
 */
export async function refuseTask(
  $: EngineInterface,
  task: Question,
  reason: string,
  via: Via,
  origin?: Origin,
): Promise<Delivery> {
  const said = withOrigin(oneLine(reason, Infinity), NOTE_LENGTH, 'in', origin)
  const steps = stepsOf(task)
  // Shown a step at a time there are no boxes to tick: where the person had
  // got to is what says how much of it is done.
  const reached =
    (await read($, walking)) === 'steps' && steps.length > 0
      ? ` They were on step ${stepAtOf(task) + 1} of ${steps.length} ("${oneLine(steps[stepAtOf(task)] ?? '', 100)}"): that one is likely where it stopped.`
      : ''

  return deliverAnswer(
    $,
    { id: task.id, reply: said === '' ? "Can't do this" : `Can't do this: ${said}`, isRefused: true, ...(origin === undefined ? { typed: reason } : {}) },
    now => `The user cannot do task ${now.id}${said === '' ? '' : `: ${said}`}. (The task was: "${now.text}")${reached}${tickNotes(now, 'cant')}${taskNotes(now)} Find a way that does not need it, or leave that work and say plainly that it is not done. Do not queue the same task again unless something has changed.`,
    via,
  )
}

/** Asks Claude about the one step the person is on. The task stays queued. */
export async function stuckOn(
  $: EngineInterface,
  task: Question,
  via: Via,
): Promise<void> {
  const steps = stepsOf(task)
  const at = stepAtOf(task)
  const where =
    steps.length === 0
      ? `task ${task.id} ("${task.text}")`
      : `step ${at + 1} of ${steps.length} of task ${task.id} ("${task.text}"): "${oneLine(steps[at] ?? '', STEP_LENGTH)}"`

  await update($, discussing, ids => withId(ids, task.id), { lasts: 'transcript' })
  await update($, seen, ids => withId(ids, task.id), { lasts: 'transcript' })
  await post(
    $,
    {
      text: `I'm stuck on ${where}. Help me through it here in chat: what exactly to open, press or type, and what I should see. The task stays in the queue, and I will say there when it is done.`,
      back: [],
      kept: {},
      unmark: task.id,
    },
    via,
  )
}

/** Moves the person to a step of a task, kept inside its steps. */
export function stepTo($: EngineInterface, task: Question, at: number): Promise<void> {
  return updateQuestions($, list =>
    list.map(one =>
      one.id === task.id
        ? { ...one, stepAt: Math.max(0, Math.min(at, stepsOf(one).length - 1)) }
        : one,
    ),
  )
}

/** Ticks a step of a task, or unticks it. */
export function tickStep($: EngineInterface, task: Question, index: number): Promise<void> {
  return updateQuestions($, list =>
    list.map(one => {
      if (one.id !== task.id) {
        return one
      }

      const ticked = one.ticked ?? []

      return {
        ...one,
        ticked: ticked.includes(index)
          ? ticked.filter(at => at !== index)
          : [...ticked, index].sort((a, b) => a - b),
      }
    }),
  )
}

/** Ticks steps of a task, or unticks them; ones already so stay as they are. */
export function markSteps($: EngineInterface, task: Question, indexes: readonly number[], isTicked: boolean): Promise<void> {
  return updateQuestions($, list =>
    list.map(one => {
      if (one.id !== task.id) {
        return one
      }

      const others = (one.ticked ?? []).filter(at => !indexes.includes(at))

      return { ...one, ticked: isTicked ? [...others, ...indexes].sort((a, b) => a - b) : others }
    }),
  )
}
