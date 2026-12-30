// Where the session works, as the server is told it and as leaving a project out goes by.

import type { EngineInterface } from 'claude-code'
import { holdsBeads, projectRootFrom } from '../projects'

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

/**
 * Whether the session has been moved from the root given. The app can start a
 * session in an empty folder and move it to the project it is opened for, with
 * no event to say so. A shell `cd` moves the folder but not the root, so it
 * doesn't count.
 */
export async function hasMovedFrom($: EngineInterface, root: string): Promise<boolean> {
  return (await $.session.root()) !== root
}
