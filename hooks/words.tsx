// Text Claude wrote, drawn with its links and with Copy buttons for what is to be pasted.

import type { EngineInterface, RenderInput } from 'claude-code'
import { enlarged } from './settings'
import type { Step } from './settings'
import { blocksOf, copiesIn, partsOf } from './text'
import type { TextSize } from '../types'

export function wordsFor($: EngineInterface, e: RenderInput<'Pane'>, big: TextSize) {
  const { Box, Button, Code, Link, Text } = $.ui.resolve(e)
  const z = (step: Step = 'body') => enlarged(step, big)
  // Text with its web addresses as links. Only for text drawn as text: words
  // on a button can't hold a link, so those are listed beneath it.
  const linked = (text: string) =>
    partsOf(text).map(part => (typeof part === 'string' ? part : <Link href={part.href}>{part.href}</Link>))
  const copyIt = async (text: string, surface: typeof e.surface) => {
    const done = await $.ui.copy({ text, surface }).catch(() => undefined)

    $.ui.toast(done?.isCopied === true ? 'Copied.' : "That couldn't be copied here. Select the text and copy it yourself.")
  }
  // Exactly what is copied stands beside its button, so nothing is pasted unseen.
  const copies = (text: string, id: string) =>
    copiesIn(text).map((piece, index) => (
      <Box key={`copy-row-${id}-${index}`} flexDirection="row" gap={1} paddingLeft={2}>
        <Button key={`copy-${id}-${index}`} label="Copy" onPress={press => copyIt(piece, press.surface)} />
        <Box flexGrow={1} flexShrink={1} minWidth={0}>
          <Text size={z('footnote')} wrap="wrap">{piece}</Text>
        </Box>
      </Box>
    ))
  // Several lines Claude wrote: words with their links, and what is to be copied.
  const written = (text: string, id: string) => (
    <Box key={`written-${id}`} flexDirection="column" gap={1}>
      {blocksOf(text).map((part, index) =>
        typeof part === 'string' ? (
          <Box key={`words-${id}-${index}`} flexDirection="column">
            <Text size={z()}>{linked(part)}</Text>
            {copies(part, `${id}-${index}`)}
          </Box>
        ) : (
          <Box key={`block-${id}-${index}`} flexDirection="column">
            <Code source={part.code} />
            <Box flexDirection="row">
              <Button key={`copy-${id}-block-${index}`} label="Copy" onPress={press => copyIt(part.code, press.surface)} />
            </Box>
          </Box>
        ),
      )}
    </Box>
  )

  return { linked, copies, written }
}
