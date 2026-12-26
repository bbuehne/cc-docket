// The mark that ties a signed answer to one session.
//
// The id a session has at the server is the server's to give, so it doesn't
// prove which session an answer was meant for. The mark is CC-Docket's own, and
// the device signs it with each answer.

import type { EngineInterface } from 'claude-code'
import { sha256 } from '../vendor/p256'
import { changeStored } from './connection'

/** Which session each id a server gave belongs to, for every session on this computer. */
export const SERVER_TARGETS_KEY = 'server:targets'

/** This computer's part of every mark. Random, so another computer's sessions have other marks, a copied one's too. */
const SEED_KEY = 'server:mark-seed'
const SEED = /^[0-9a-f]{64}$/

const hexOf = (bytes: Uint8Array): string => [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('')

async function seedOf($: EngineInterface): Promise<string> {
  const kept = await $.store.get(SEED_KEY)

  if (typeof kept === 'string' && SEED.test(kept)) {
    return kept
  }

  // Two sessions may come here at once: the first to write decides.
  let seed = ''
  await changeStored($, SEED_KEY, value => {
    seed = typeof value === 'string' && SEED.test(value) ? value : hexOf(crypto.getRandomValues(new Uint8Array(32)))

    return seed
  })

  return seed
}

/** A session's mark: the same each time it is resumed, and another for a session split off from it, which has an id of its own. */
export async function markOfSession($: EngineInterface, session: string): Promise<string> {
  return hexOf(sha256(new TextEncoder().encode(`${await seedOf($)}/${session}`)))
}

/** The mark of the session on this computer that the server knows as `target`, or nothing when none is known. */
export async function markOfTarget($: EngineInterface, target: string): Promise<string | undefined> {
  const targets = await $.store.get(SERVER_TARGETS_KEY)
  const session =
    typeof targets === 'object' && targets !== null && Object.hasOwn(targets, target) ? (targets as Record<string, unknown>)[target] : undefined

  return typeof session === 'string' ? markOfSession($, session) : undefined
}
