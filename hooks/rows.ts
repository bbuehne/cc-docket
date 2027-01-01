// The one line in the chat that stands for a call of one of the mod's tools.

import { changes } from './changes'
import { ADJUST, ASK, ASK_STAKEHOLDERS, ASSUME, FEEDBACK_REPLY, FOLLOW, HOLD, LOOK, RESOLVE, TASK } from './names'
import { oneLine } from './text'

const ROW_LENGTH = 90
export const ROW_TOOLS = [ASK, TASK, ASSUME, RESOLVE, ADJUST, HOLD, ASK_STAKEHOLDERS, LOOK, FOLLOW, FEEDBACK_REPLY] as const

/**
 * What a call of one of the mod's tools did, as one line for its row in the
 * chat, or nothing where the engine's own row should stand: a call that was
 * refused has no id in its answer, and says why in the engine's row.
 */
/**
 * The id a queueing call answered with, or nothing for one that was refused.
 * The desktop app hands a row the words the tool answered with ("Queued as
 * q5. Keep working…"); a terminal hands it the tool's short result, the id
 * alone. A refusal is neither.
 */
export const queuedIdOf = (output: unknown): string | undefined => {
  const answer = typeof output === 'string' ? output : JSON.stringify(output ?? '')

  return (/Queued as ([qt]\d+)/.exec(answer) ?? /^"?([qt]\d+)"?$/.exec(answer.trim()))?.[1]
}

export const rowOf = (tool: string, input: unknown, output: unknown, isRunning: boolean): string | undefined => {
  const given = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  const text = (key: string) => (typeof given[key] === 'string' ? oneLine(given[key], ROW_LENGTH) : '')
  const queuedAs = queuedIdOf(output)

  if (tool === ASK || tool === TASK) {
    const what = text(tool === ASK ? 'question' : 'task')

    if (isRunning) {
      return `queueing: ${what}`
    }

    if (queuedAs === undefined) {
      return undefined
    }

    return tool === ASK ? `queued ${queuedAs}: ${what}` : `${queuedAs} for you to do: ${what}`
  }

  if (tool === ASK_STAKEHOLDERS) {
    const answer = typeof output === 'string' ? output : JSON.stringify(output ?? '')
    const at = (/[Ss]takeholder question (s\d+)/.exec(answer) ?? /^"?(s\d+)"?$/.exec(answer.trim()))?.[1]

    return isRunning ? `for stakeholders: ${text('question')}` : at === undefined ? undefined : `${at} for stakeholders: ${text('question')}`
  }

  if (tool === LOOK || tool === FOLLOW) {
    const answer = typeof output === 'string' ? output : JSON.stringify(output ?? '')
    const did = /(Looked at|Following|No longer following) .+?(?=\.(?:\s|"|\\n|$))/.exec(answer)?.[0]

    return isRunning
      ? tool === LOOK ? 'looking at other dockets' : `following ${text('project')}`
      : did === undefined ? undefined : oneLine(did.charAt(0).toLowerCase() + did.slice(1), ROW_LENGTH)
  }

  const id = text('id')

  if (tool === ASSUME) {
    const went = text('assumption')

    if (id === '') {
      return `decided without asking: ${text('question')}${went === '' ? '' : ` → ${went}`}`
    }

    return `went ahead on ${id}${went === '' ? '' : `: ${went}`}`
  }

  if (id === '') {
    return undefined
  }

  if (tool === FEEDBACK_REPLY) {
    return `${{ done: 'done with', declined: 'declined', question: 'asked about' }[text('what')] ?? 'answered'} ${id}${text('text') === '' ? '' : `: ${text('text')}`}`
  }

  if (tool === RESOLVE) {
    return `settled ${id}`
  }

  if (tool === HOLD) {
    return `took over ${id} from a subagent`
  }

  if (tool === ADJUST) {
    const changes = [
      text('priority') === '' ? '' : `${text('priority')} priority`,
      { assume: 'may guess', wait: 'will not guess', blocked: 'has stopped Claude' }[text('ifUnanswered')] ?? '',
    ].filter(one => one !== '')

    return `changed ${id}${changes.length === 0 ? '' : `: ${changes.join(', ')}`}`
  }

  return undefined
}

/**
 * The line for a tool row as the engine hands it over, or nothing where the
 * engine's own row should stand: one shown in full, or one that failed.
 */
export const rowLine = (
  tool: string,
  props: {
    input: unknown
    output?: unknown
    isRunning: boolean
    isErrored: boolean
    isInterrupted: boolean
    isExpanded?: boolean
  },
): string | undefined =>
  props.isExpanded === true || props.isErrored || props.isInterrupted
    ? undefined
    : rowOf(tool, props.input, props.output, props.isRunning)
