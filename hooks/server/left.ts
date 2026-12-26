// Votes left for an earlier session: the person voted on files, but the
// session that asked had ended. The server hands such a vote to a later
// session of the same project on this computer.
//
// The question comes from the server with it, and this session never asked it.
// So every session notes, for the others on this computer, the words of each
// question of this kind as it sends it: only a vote on words noted here counts.

import { update, atom } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { EXTERNAL } from '../mods'
import { markOf, post } from '../sending'
import { START } from '../start'
import { asText, capped, cut, oneLine } from '../text'
import { askServer, changeStored, connection, forServer } from './connection'
import type { ServerConfig } from './connection'
import { SERVER_ID, asServerResponse, saidIn } from './responses'
import type { ServerResponse } from './responses'
import { markOfTarget } from './session-mark'
import { checkSigned, keepNonce, noncesInFlight, originOf } from './signed'
import { wordsDigest } from './words'
import type { ItemIn, LeftSeenIn, OutcomeIn } from '../../types/docket-server'
import type { Question } from '../../types'

// The session's state read or written here. Each file has to name its own.
const serverWarning = atom({ plugin: 'cc-docket', key: 'serverWarning' } as const, START.serverWarning)

/** What was asked, for every session on this computer: by the server's id of the session, then by item. */
const ASKED_KEY = 'server:asked'
type Asked = { digests: string[]; files: { label: string; path: string }[] }
type AskedBy = { [target: string]: { [item: string]: Asked } }
/** How many sessions, questions of each, and versions of a question's words are kept. */
const SESSIONS = 100
const ITEMS = 20
const VERSIONS = 3

/** Which votes have been told, or are being told, by any session on this computer. */
const TOLD_KEY = 'server:left'
type Told = { [response: string]: { by: string; at: number; isTold: boolean } }
const TOLD = 500
/** How long another session is given to tell Claude: it may be in a long tool call, or gone. */
const CLAIM_MS = 60 * 60 * 1000

/** The most the server offers, or takes, in one call. */
const AT_ONCE = 50
const CONTEXT = 1000

const recordOf = <T,>(value: unknown): { [key: string]: T } =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? { ...(value as { [key: string]: T }) } : {}

const own = <T,>(record: { [key: string]: T }, key: string): T | undefined => (Object.hasOwn(record, key) ? record[key] : undefined)

/** What this session has noted already, so that the store is only written for news. */
const noted = new Set<string>()

/** Notes the questions with a vote or comments among those about to be sent. */
export async function noteAsked($: EngineInterface, target: string, items: readonly ItemIn[], questions: readonly Question[]): Promise<void> {
  const news = items.flatMap(item => {
    const files = questions.find(one => one.id === item.id)?.files

    if (files === undefined || (files.vote === undefined && files.hasComments !== true)) {
      return []
    }

    const digest = wordsDigest(item)

    return noted.has(`${target}/${item.id}/${digest}`) ? [] : [{ id: item.id, digest, files: files.items.map(({ label, path }) => ({ label, path })) }]
  })

  if (news.length === 0) {
    return
  }

  await changeStored($, ASKED_KEY, value => {
    const all = recordOf<AskedBy[string]>(value)
    const mine = recordOf<Asked>(own(all, target))

    for (const { id, digest, files } of news) {
      const digests = [...(own(mine, id)?.digests ?? []).filter(one => one !== digest), digest].slice(-VERSIONS)
      delete mine[id]
      mine[id] = { digests, files }
    }

    delete all[target]

    return Object.fromEntries([...Object.entries(all), [target, Object.fromEntries(Object.entries(mine).slice(-ITEMS))]].slice(-SESSIONS))
  })
  news.forEach(({ id, digest }) => noted.add(`${target}/${id}/${digest}`))
}

/** A vote left for the session `target`, on `item` as the server has it. */
export type Left = { target: string; item: { kind: ItemIn['kind']; title: string; content: ItemIn['content'] }; response: ServerResponse }

/** What the server offers, read with suspicion. What is no vote for another session is passed over. */
export const leftIn = (value: unknown, mine: string): Left[] =>
  (Array.isArray(value) ? value : []).slice(0, AT_ONCE).flatMap(one => {
    const { item, response: raw } = recordOf<unknown>(one)
    const response = asServerResponse(raw)
    const target = asText(recordOf<unknown>(raw).target)
    const { id, kind, title, content } = recordOf<unknown>(item)

    return response === undefined || !SERVER_ID.test(target) || target === mine || id !== response.item || typeof title !== 'string'
      ? []
      : [{ target, item: { kind: kind as ItemIn['kind'], title, content: recordOf(content) as ItemIn['content'] }, response }]
  })

/** Takes a vote for this session to tell, unless another has it. */
async function claim($: EngineInterface, id: string): Promise<'mine' | 'told' | 'elsewhere'> {
  const by = await $.session.id()
  const at = await $.clock.now()
  let became: 'mine' | 'told' | 'elsewhere' = 'mine'
  await changeStored($, TOLD_KEY, value => {
    const { [id]: was, ...rest } = recordOf<Told[string]>(value)
    became = was?.isTold === true ? 'told' : was !== undefined && was.by !== by && at - was.at < CLAIM_MS ? 'elsewhere' : 'mine'

    return became === 'mine' ? keptTold(rest, id, { by, at, isTold: false }) : value
  })

  return became
}

const keptTold = (rest: Told, id: string, one: Told[string]): Told => Object.fromEntries([...Object.entries(rest), [id, one]].slice(-TOLD))

/** Marks a vote as told, or gives it up for another try. */
async function settleClaim($: EngineInterface, id: string, isTold: boolean): Promise<void> {
  const by = await $.session.id()
  const at = await $.clock.now()
  await changeStored($, TOLD_KEY, value => {
    const { [id]: _was, ...rest } = recordOf<Told[string]>(value)

    return isTold ? keptTold(rest, id, { by, at, isTold }) : rest
  })
}

/** What Claude is told: the question, which it may never have seen, and the vote. */
const textOf = (left: Left, response: ServerResponse, isSigned: boolean, files: Asked['files']): string => {
  const origin = originOf(response, isSigned)
  const context = capped(oneLine(asText((left.item.content as { context?: unknown } | undefined)?.context), Infinity), CONTEXT)

  return [
    `[CC-Docket] ${markOf(origin)}The user answered a question that an earlier session of this project asked. That session has ended, so the answer comes to you.`,
    `The question: "${oneLine(left.item.title, 500)}" (${response.item} in that session, not an id of yours).`,
    context === '' ? '' : `Its context: "${context}".`,
    `The answer: "${saidIn(response)}" (from ${origin.name}).`,
    files.length === 0 ? '' : `The files it was about, on this computer: ${files.map(({ label, path }) => `"${oneLine(label, 80)}" at ${oneLine(path, 1024)}`).join('; ')}.`,
    'If your work depends on it, act on it. Otherwise tell the user in a line that it arrived, and what was chosen.',
  ].filter(Boolean).join(' ')
}

/**
 * Checks one vote as if this were the session it was signed for, tells Claude,
 * and says so to the server. `later`: another session is telling it, or it
 * could not be sent; the server offers it again.
 */
export async function applyLeft(
  $: EngineInterface,
  config: ServerConfig,
  target: string,
  left: Left,
  refusing?: string,
): Promise<'applied' | 'refused' | 'later' | { hold: string }> {
  const { id, item } = left.response
  const refuse = async (reason: string): Promise<'refused'> => {
    await askServer($, config, 'POST', `/v1/targets/${left.target}/responses/${id}/outcome`, {
      accepted: false,
      reason: forServer(oneLine(reason, 2000)),
    } satisfies OutcomeIn).catch(() => undefined)

    return 'refused'
  }

  if (refusing !== undefined) {
    return refuse(refusing)
  }

  const claimed = await claim($, id)

  if (claimed === 'elsewhere') {
    return 'later'
  }

  let isTold = claimed === 'told'
  let nonce: string | undefined

  try {
    if (!isTold) {
      const asked = own(recordOf<Asked>(own(recordOf<AskedBy[string]>(await $.store.get(ASKED_KEY)), left.target)), item)
      const digest = wordsDigest(left.item)

      if (asked === undefined) {
        return await refuse('CC-Docket has no record on this computer of the question it answers, so it was not applied. Tell Claude your choice in the chat.')
      }

      if (!asked.digests.includes(digest)) {
        await warn($, item)

        return await refuse(`The question it came with is not the one CC-Docket sent as ${item}, so it was not applied.`)
      }

      const checked = await checkSigned($, left.response, left.target, await markOfTarget($, left.target), {
        shown: async one => (one === digest ? 'same' : asked.digests.includes(one) ? 'changed' : 'other'),
        isHere: async () => true,
      })

      if ('hold' in checked) {
        return checked
      }

      if ('refuse' in checked) {
        return await refuse(checked.refuse)
      }

      nonce = checked.nonce

      if (checked.response.action !== 'answer') {
        return await refuse('It is not an answer, and the session it was for has ended.')
      }

      if (!(await post($, { text: textOf(left, checked.response, checked.isSigned, asked.files), back: [], kept: {} }, EXTERNAL))) {
        return 'later'
      }

      isTold = true
      await settleClaim($, id, true)
      await keepNonce($, nonce)
      nonce = undefined
      $.ui.toast(`Your answer to an earlier session's question reached this one: ${cut(oneLine(left.item.title, 200), 70)}`)
    }
  } finally {
    if (nonce !== undefined) {
      noncesInFlight.delete(nonce)
    }

    if (!isTold) {
      await settleClaim($, id, false).catch(() => undefined)
    }
  }

  await askServer($, config, 'POST', `/v1/targets/${target}/left/seen`, { ids: [id] } satisfies LeftSeenIn).catch(() => undefined)

  return 'applied'
}

/** Said here, and not only to the server: the server may be what's wrong. */
async function warn($: EngineInterface, item: string): Promise<void> {
  const news = `Your server passed on an answer to ${item} of an earlier session with a question CC-Docket never sent. It was not applied. Check the server before you answer there again${connection.config === undefined ? '' : `: ${connection.config.url}`}.`
  await update($, serverWarning, said => (said === '' || said === news ? news : `${said} ${news}`), { lasts: 'transcript' })
  $.ui.toast('An answer to an earlier session\'s question was not applied: the question is not one Claude asked. See the CC-Docket pane, or /docket server.')
}
