// Where the session works, as the server is told it and as leaving a project out goes by.

import type { EngineInterface } from 'claude-code'
import { holdsBeads, projectRootFrom, topLevelFrom } from '../projects'

/**
 * The project a folder is in by the shared rule, or null when it is in none.
 * The session's own repository is that of the folder it is in now, which a
 * shell `cd` changes: any other folder's is asked for by its path.
 */
export async function projectAt($: EngineInterface, folder: string): Promise<string | null> {
  let mainRoot: string | null

  if (folder === (await $.session.cwd())) {
    mainRoot = (await $.session.repo())?.root ?? null
  } else {
    const copy = await $.vcs.detect({ path: folder })
    mainRoot = copy?.mainRoot ?? copy?.root ?? null
  }

  return projectRootFrom(mainRoot, folder, one => holdsBeads(one, path => $.fs.exists(path)))
}

/** Where a session belongs: its own root, and the folder it goes by. */
export type SessionPlace = { root: string; folder: string }

/**
 * The place the session goes by now. That is its root, which a shell `cd`
 * doesn't move. Where the root is in no project, as a folder that holds
 * several, it is the project the session works in, and stays that one while
 * the shell is in none. `known` is where it was before.
 */
export async function placeNow($: EngineInterface, known: SessionPlace | undefined): Promise<SessionPlace> {
  const root = await $.session.root()
  const before = known?.root === root ? known : undefined

  try {
    const cwd = await $.session.cwd()

    if ((await projectAt($, root)) !== null) {
      return { root, folder: root }
    }

    const project = cwd === root ? null : await projectAt($, cwd)

    // The working copy's own folder: a linked worktree goes by its own name.
    return project === null
      ? (before ?? { root, folder: root })
      : { root, folder: (await topLevelFrom(async () => $.vcs.detect({ path: cwd }), null)) ?? project }
  } catch (error) {
    // Can't be told: still where it was, unless its root has moved.
    if (before !== undefined) {
      return before
    }

    throw error
  }
}

/**
 * Whether the session now belongs elsewhere than the place given. The app can
 * start a session in an empty folder and move it to the project it is opened
 * for, with no event to say so.
 */
export async function hasMovedFrom($: EngineInterface, known: SessionPlace): Promise<boolean> {
  return !isSamePlace(await placeNow($, known), known)
}

/**
 * Whether the session is one the app keeps ready, still waiting for a project:
 * those sit in folders of their own under `.claude/spares`. Any other folder
 * that is no project is one the person chose.
 */
export const isSpare = ({ folder }: SessionPlace): boolean => /(^|[\\/])\.claude[\\/]spares[\\/]spare-[^\\/]/i.test(folder)

export const isSamePlace = (one: SessionPlace | undefined, other: SessionPlace | undefined): boolean =>
  one?.root === other?.root && one?.folder === other?.folder
