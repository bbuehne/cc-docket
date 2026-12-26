// The pane: its frame, and where each part goes. What it shows is worked out
// in `pane-view`; the questions are drawn in `pane-lists` and `pane-cards`.

import { atom, update } from 'claude-code'
import type { Color, EngineInterface, RenderElement, RenderInput } from 'claude-code'
import { HEADING } from './names'
import { drawMain, drawMovedOn, drawRecent, drawSetAside } from './pane-lists'
import { readView } from './pane-view'
import type { View } from './pane-view'
import { isBlocker, slug, waitingWords } from './queue'
import { drawServerBoxes } from './server/boxes'
import { standingOf } from './sessions'
import { sweep } from './settings'
import { drawSettings } from './settings-panel'
import { START } from './start'
import { count } from './text'

// The session's state written here. Each file has to name its own.
const isSettingsOpen = atom({ plugin: 'cc-docket', key: 'isSettingsOpen' } as const, START.isSettingsOpen)

/** The one line that says how the queue stands, and its colour as a widget. */
const headlineOf = (v: View): { headline: string; color: Color; isReviewDue: boolean } => {
  const { assumed, blocking, pending, unanswered } = v
  const headline =
    blocking > 0
      ? `${count(blocking, 'thing')} blocking work`
      : pending > 0
        ? waitingWords(unanswered.filter(one => !isBlocker(one)))
        : assumed.length > 0
          ? `${assumed.length} decided without you`
          : 'Nothing needs you'
  // Nothing waits, yet Claude went ahead on guesses: that is worth a look,
  // and is said at full strength where "nothing needs you" is said quietly.
  const isReviewDue = blocking === 0 && pending === 0 && assumed.length > 0
  const headlineColor: Color =
    blocking > 0 ? 'error' : pending > 0 || isReviewDue ? 'text' : 'success'

  return { headline, color: headlineColor, isReviewDue }
}

/** The top of the pane, the same whatever the queue holds. */
function drawHeader($: EngineInterface, v: View) {
  const { Box, Button, Text } = v.ui
  const { blocking, isOpenSettings, off, others, z } = v
  const { headline, isReviewDue } = headlineOf(v)

  return (
    <Box
      key="header"
      flexDirection="row"
      justifyContent="space-between"
      alignItems="center"
    >
      <Box flexDirection="column">
        <Text size={z('title')} weight="semibold">
          {HEADING}
        </Text>
        {blocking > 0 ? (
          <Text size={z()} color="error">
            {headline}
            {off && ' · switched off'}
          </Text>
        ) : isReviewDue ? (
          <Text size={z()}>
            {headline}
            {off && ' · switched off'}
          </Text>
        ) : (
          <Text size={z()} dimColor>
            {headline}
            {off && ' · switched off'}
          </Text>
        )}
        {others.length > 0 && (
          <Text
            key="elsewhere"
            size={z('footnote')}
            color={others.some(one => one.blocking > 0) ? 'error' : 'inactive'}
          >
            Other sessions:{' '}
            {others.map(one => `${one.folder} ${standingOf(one)}`).join(' · ')}
          </Text>
        )}
      </Box>
      <Button
        key="settings-toggle"
        plain
        dimColor
        label={isOpenSettings ? 'Hide settings' : 'Settings'}
        onPress={() => update($, isSettingsOpen, isOpen => !isOpen)}
      >
        ⚙ {isOpenSettings ? '▾' : '▸'}
      </Button>
    </Box>
  )
}

/** The three counts, always there, at nought too: tiles where there is room for them, one line where there is not. */
const drawCounters = (v: View) => {
  const { Box, Text } = v.ui
  const { assumed, blocking, pending, width, z } = v
  const tile = (label: string, value: number, tint: Color) => (
    <Box
      key={`tile-${slug(label)}`}
      flexDirection="column"
      flexGrow={1}
      borderStyle="round"
      borderColor="inactive"
      paddingX={1}
    >
      <Text
        size={z('title')}
        weight="semibold"
        tabular
        color={value === 0 ? 'inactive' : tint}
      >
        {String(value)}
      </Text>
      <Text dimColor size={z('footnote')}>
        {label}
      </Text>
    </Box>
  )

  return width === 'narrow' ? (
    <Text key="counters" dimColor size={z('footnote')}>
      {blocking} blocking · {pending} waiting · {assumed.length} moved on
    </Text>
  ) : (
    <Box key="counters" flexDirection="row" gap={1}>
      {tile('Blocking', blocking, 'error')}
      {tile('Waiting', pending, 'text')}
      {tile('Moved on', assumed.length, 'text')}
    </Box>
  )
}

/** How readily Claude asks, and with nothing queued, a way to have it look for questions. */
function drawFooter($: EngineInterface, v: View) {
  const { Box, Button, Text } = v.ui
  const { all, readiness, z } = v

  return (
    <Box
      key="footer"
      flexDirection="row"
      flexWrap="wrap"
      justifyContent="space-between"
      alignItems="center"
      gap={1}
    >
      <Text dimColor size={z('footnote')}>
        Asks {readiness.toLowerCase()}
      </Text>
      {all.length === 0 && (
        <Button key="sweep" label="Check for open questions" onPress={() => sweep($)} />
      )}
    </Box>
  )
}

/** Draws the pane, or the widget where that is what was asked for. */
export async function drawPane($: EngineInterface, e: RenderInput<'Pane'>): Promise<RenderElement> {
  const v = await readView($, e)
  const { Box, Text } = v.ui
  const { all, assumed, blocking, columns, failure, isOpenSettings, pending, unanswered, width, z } = v

  // As a widget: the headline and the counts, and nothing to press.
  if (e.props.placement === 'widget') {
    const { headline, color } = headlineOf(v)

    return (
      <Box flexDirection="column" paddingX={1}>
        <Text size={z()} color={color} weight="semibold">
          {headline}
        </Text>
        <Text dimColor size={z('footnote')}>
          {HEADING}: {blocking} blocking · {pending} waiting ·{' '}
          {assumed.length} moved on
        </Text>
      </Box>
    )
  }

  const header = drawHeader($, v)
  const serverBoxes = await drawServerBoxes($, e)
  const settings = isOpenSettings && (await drawSettings($, e, `${columns} columns (${width} layout)`))
  const counters = drawCounters(v)
  const main = drawMain($, v)
  const movedOn = drawMovedOn($, v)
  const setAside = drawSetAside($, v)
  const recent = drawRecent($, v)
  const footer = drawFooter($, v)
  const undelivered = failure !== '' && (
    <Text key="undelivered" color="error" size={z('footnote')}>
      Not delivered, and put back: {failure}
    </Text>
  )

  // Wide: the questions on the left, the record on the right.
  if (width === 'wide' && unanswered.length > 0) {
    return (
      <Box flexDirection="column" gap={1} paddingX={1}>
        {header}
        {undelivered}
        {serverBoxes}
        {settings}
        <Box flexDirection="row" gap={3}>
          <Box flexDirection="column" gap={1} width="60%">
            {main}
          </Box>
          <Box flexDirection="column" gap={1} flexGrow={1}>
            {counters}
            {movedOn}
            {setAside}
            {recent}
          </Box>
        </Box>
        {footer}
      </Box>
    )
  }

  return (
    <Box flexDirection="column" gap={1} paddingX={1}>
      {header}
      {undelivered}
      {serverBoxes}
      {settings}
      {counters}
      {unanswered.length > 0 && main}
      {movedOn}
      {setAside}
      {recent}
      {footer}
    </Box>
  )
}
