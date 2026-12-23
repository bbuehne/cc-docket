// Which project a session works in, by the rule CC-Docket shares with its clients.



/**
 * A folder's path written the shared way: absolute, `.` and `..` resolved, no
 * trailing separator but a drive's own, and on Windows an upper-case drive
 * letter and backslashes, a network path kept as one. Symlinks are left as
 * they are. Paths are compared without case on Windows and macOS; that is the
 * comparer's business, not this.
 */
export const normalizeRoot = (given: string): string => {
  // Windows' long-path forms name the same folders: `\\?\C:\x` is `C:\x`,
  // `\\?\UNC\server\share` is `\\server\share`.
  const path = given.replace(/^[\\/]{2}[?.][\\/]UNC[\\/]/i, '\\\\').replace(/^[\\/]{2}[?.][\\/](?=[A-Za-z]:)/, '')
  const isNetwork = /^[\\/]{2}[^\\/]/.test(path)
  const isWindows = /^[A-Za-z]:/.test(path) || isNetwork
  // What `..` can't climb above: a drive, or a network path's server and share.
  const floor = isNetwork ? 2 : isWindows ? 1 : 0
  const parts: string[] = []
  // A drive-relative `C:x` is read as `C:\x`: the drive's own current folder isn't known here.
  const split = isWindows ? path.replace(/^([A-Za-z]:)(?![\\/])/, '$1\\').split(/[\\/]+/) : path.split(/\/+/)

  for (const part of split) {
    if (part === '' || part === '.') {
      continue
    }

    if (part === '..') {
      if (parts.length > floor) {
        parts.pop()
      }
      continue
    }

    parts.push(part)
  }

  if (!isWindows) {
    return `/${parts.join('/')}`
  }

  if (isNetwork) {
    return `\\\\${parts.join('\\')}`
  }

  const [drive = '', ...rest] = parts

  return `${drive.toUpperCase()}\\${rest.join('\\')}`
}

/** The folder above, or the same folder at the top. */
const parentOf = (folder: string): string => {
  const cut = folder.replace(/[\\/][^\\/]*$/, '')

  if (cut === '' && /^\/[^/]/.test(folder)) {
    // On Unix the walk goes on to `/` itself.
    return '/'
  }

  return cut === folder || cut === '' || /^[A-Za-z]:$/.test(cut) || /^[\\/]{2}[^\\/]+$/.test(cut)
    ? (/^[A-Za-z]:/.test(cut) ? `${cut.slice(0, 2)}\\` : folder)
    : cut
}

/**
 * The literal git top level the session works in: for a linked worktree, the
 * worktree's own folder, where the project is the main repository. Asked of
 * the engine's version control; where that can't say, the repository's root
 * it gave instead.
 */
export const topLevelFrom = async (
  detect: () => Promise<{ root: string } | null>,
  fallback: string | null,
): Promise<string | null> => {
  try {
    return (await detect())?.root ?? null
  } catch {
    return fallback
  }
}

/**
 * The session's project root by the shared rule, from what the engine says:
 * its repository's main root, or the folder it works in, walked up to the
 * first that holds `.beads`. Null when neither applies.
 */
export const projectRootFrom = async (
  repoRoot: string | null,
  cwd: string,
  hasBeads: (folder: string) => Promise<boolean>,
): Promise<string | null> => {
  if (repoRoot !== null) {
    return normalizeRoot(repoRoot)
  }

  let folder = normalizeRoot(cwd)

  for (let depth = 0; depth < 64; depth += 1) {
    if (await hasBeads(folder).catch(() => false)) {
      return folder
    }

    const above = parentOf(folder)

    if (above === folder) {
      return null
    }

    folder = above
  }

  return null
}

/**
 * A `.beads` folder counts only when it holds a tracker: one of these files.
 * The per-user `~/.beads` would otherwise make a whole home folder a project.
 */
const BEADS_MARKS = ['metadata.json', 'config.yaml', 'issues.jsonl', 'beads.db']

/** The paths whose existence says a folder holds a beads tracker. */
const beadsMarksIn = (folder: string): string[] => {
  const sep = folder.includes('\\') ? '\\' : '/'
  const base = `${folder.replace(/[\\/]$/, '')}${sep}.beads${sep}`

  return BEADS_MARKS.map(mark => `${base}${mark}`)
}

/** Whether any of a folder's tracker files exists, by the check given. */
export const holdsBeads = async (folder: string, exists: (path: string) => Promise<boolean>): Promise<boolean> => {
  for (const path of beadsMarksIn(folder)) {
    if (await exists(path).catch(() => false)) {
      return true
    }
  }

  return false
}
