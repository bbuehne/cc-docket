// How files are said in words, for the pane, the commands and whoever else reads the queue.

import type { QuestionFiles, Upload } from '../types'

/** The digest a file goes by: SHA-256 over the raw SHA-256 of each of its 4 MiB pieces, in order. */
export const DIGEST = 'sha256-4mib'

/** A size in the fewest characters: `850 KB`, `1.6 MB`. */
export const sizeText = (bytes: number): string =>
  bytes < 1024
    ? `${bytes} bytes`
    : bytes < 1024 * 1024
      ? `${Math.round(bytes / 1024)} KB`
      : `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MB`

/** What the files are, in words, for every reader that can't show them. */
export const filesLine = (files: QuestionFiles): string =>
  `${files.bundle === '' ? 'Files on the computer the session runs on' : 'Files'}: ${files.items
    .map(one => `${one.label}${one.label === one.name ? '' : ` (${one.name})`}, ${sizeText(one.size)}`)
    .join('; ')}`

/** What the person is asked of the files, as words that go on: "choose one and comment on each". Nothing when only to be looked at. */
export const askedOf = ({ vote, hasComments }: Pick<QuestionFiles, 'vote' | 'hasComments'>): string =>
  [vote === 'one' ? 'choose one' : vote === 'each' ? 'say yes or no to each' : '', hasComments === true ? 'comment on each' : '']
    .filter(Boolean)
    .join(' and ')

/** How one file stands, in a word or two. */
export const standingText = (files: QuestionFiles, upload: Upload | undefined, at: number): string => {
  const one = upload?.items[at]

  return files.bundle === ''
    ? 'on this computer only'
    : one?.state === 'failed'
      ? `not uploaded: ${one.why ?? ''}`
      : one?.state === 'ready'
        ? 'uploaded'
        : upload?.state === 'sending' && upload.total > 0
          ? `uploading, ${Math.floor((upload.done / upload.total) * 100)}% of all`
          : 'waiting to upload'
}
