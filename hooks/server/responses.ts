// What the server hands over, read with suspicion.

import { ANSWER_LENGTH, inOneLine } from '../sending'
import { capped, oneLine } from '../text'
import type { Response as ServerMessage } from '../../types/docket-server'

/**
 * What a response said, in a line, for Claude when it can't be applied. A
 * task's outcome or a deferral carries no words of its own, only what was
 * pressed, so that is said instead.
 */
export const saidIn = (response: ServerResponse): string => {
  const { choices, text, isDone, isDeferred } = response.body
  const pressed =
    isDone === true ? 'Done'
    : isDone === false ? "Can't do this"
    : isDeferred === true ? 'Answer later'
    : isDeferred === false ? 'Bring it back'
    : ''

  return capped(inOneLine([pressed, ...(choices ?? []), text ?? ''].filter(Boolean).join('; ')), ANSWER_LENGTH)
}

export type ServerResponse = {
  id: string
  item: string
  action: string
  client: string
  asCorrection: boolean
  /** `isDone` and `isDeferred` are absent unless the person pressed one of them. */
  body: { choices?: string[]; text?: string; isDone?: boolean; isDeferred?: boolean; group?: string }
  /**
   * A signed answer's parts, each present when the server sent one, whatever
   * its shape: a part that is there but malformed must refuse the answer, not
   * pass it as unsigned.
   */
  signed?: string
  signature?: { key: string; value: string }
  signerKey?: string
  /** Who answered, as the server names them, on a shared project; absent when it names no one. */
  person?: string
  /** For a signed answer: whether its device is the person's own, as settled when they trusted it. */
  isOwnDevice?: boolean
}

/** An id the server gave, fit to put in a path or a prompt: letters, digits, `-` and `_`. */
export const SERVER_ID = /^[A-Za-z0-9_-]{1,100}$/

/**
 * The item a response names, as Claude may be told it. Only what can be an id:
 * the name stands outside the quotation marks that hold what was said, so a
 * server could otherwise write its own words there.
 */
export const itemNamed = (item: string): string =>
  /^[A-Za-z0-9_-]{1,40}$/.test(item) ? item : 'an item with no proper id'

export const asServerResponse = (value: unknown): ServerResponse | undefined => {
  if (typeof value !== 'object' || value === null) {
    return undefined
  }

  // Read field by field, as the server describes them, but trusting none.
  const { id, item, action, client, asCorrection, body, signed, signature, signerKey, person } = value as Partial<Record<keyof ServerMessage, unknown>>

  if (typeof id !== 'string' || !SERVER_ID.test(id) || typeof item !== 'string' || typeof action !== 'string') {
    return undefined
  }

  const given = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}

  return {
    id,
    item: itemNamed(item),
    action,
    client: typeof client === 'string' ? client : 'the server',
    asCorrection: asCorrection === true,
    body: {
      choices: Array.isArray(given.choices) ? given.choices.filter((one): one is string => typeof one === 'string') : [],
      text: typeof given.text === 'string' ? given.text : '',
      ...(typeof given.isDone === 'boolean' ? { isDone: given.isDone } : {}),
      ...(typeof given.isDeferred === 'boolean' ? { isDeferred: given.isDeferred } : {}),
      group: typeof given.group === 'string' ? given.group : '',
    },
    ...(signed === undefined || signed === null ? {} : { signed: typeof signed === 'string' ? signed : '' }),
    ...(signature === undefined || signature === null ? {} : { signature: signatureOf(signature) }),
    ...(signerKey === undefined || signerKey === null ? {} : { signerKey: typeof signerKey === 'string' ? signerKey : '' }),
    ...(typeof person === 'string' && oneLine(person, 40) !== '' ? { person: oneLine(person, 40) } : {}),
  }
}

const signatureOf = (value: unknown): { key: string; value: string } => {
  const given = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}

  return {
    key: typeof given.key === 'string' ? given.key : '',
    value: typeof given.value === 'string' ? given.value : '',
  }
}
