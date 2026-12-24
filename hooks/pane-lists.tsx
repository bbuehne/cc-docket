// The pane's lists: what waits, what there is to do, what Claude moved on
// from, what was set aside and what was decided.

import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { settleGroup } from './answers'
import { clearAssumed } from './pane-actions'
import { card, row } from './pane-cards'
import { PRIORITY_COLOR } from './pane-view'
import type { View } from './pane-view'
import { PRIORITIES, PRIORITY_NAME, askerOf, groupKey, isBlocker, isTierKey } from './queue'
import { START } from './start'
import { ago, clockOf, count } from './text'
import type { Priority, Question } from '../types'

// The session's state read or written here. Each file has to name its own.
const tiers = atom({ plugin: 'cc-docket', key: 'tiers' } as const, START.tiers)

/**
 * A group: one line that says what it is and how far along, opened to
 * its questions by a press. The group that leads its list starts open.
 */
function container($: EngineInterface, v: View, title: string) {
  const { Box, Button, Text } = v.ui
  const { z, all, byHand, held, membersOf, pinned, queued, tintOf, isUnread } = v

  const members = membersOf(title)
  const one = members[0]

  if (one === undefined) {
    return null
  }

  const done = members.filter(each => held[each.id] !== undefined).length
  // One set aside after it was answered isn't listed here, but its answer goes with the rest.
  const aside = all.filter(each => each.group === title && each.status === 'open' && each.isDeferred === true && held[each.id] !== undefined).length
  const ready = done + aside
  const isLeading = pinned[0]?.group === title || queued[0]?.group === title
  const key = groupKey(title)
  const isShown = byHand[`group:${key}`] ?? isLeading
  const isFresh = members.some(isUnread)

  return (
    <Box key={`group-${key}`} flexDirection="column">
      <Button
        key={`group-toggle-${key}`}
        plain
        label={`${isShown ? 'Collapse' : 'Expand'} ${title}`}
        onPress={() =>
          update(
            $,
            tiers,
            map => ({ ...map, [`group:${key}`]: !isShown }),
            { lasts: 'transcript' },
          )
        }
      >
        <Text size={z()} color={tintOf(one)}>●</Text>{' '}
        <Text size={z()} weight={isFresh ? 'semibold' : 'regular'}>{title}</Text>{' '}
        <Text size={z()} dimColor>
          · {count(members.length, 'question')} · {done} answered{' '}
          {isShown ? '▾' : '▸'}
        </Text>
      </Button>
      {isShown && (
        <Box flexDirection="column" paddingLeft={2}>
          <Text dimColor size={z('footnote')}>
            Answered together, sent as one message.
          </Text>
          {members.map(one => row($, v, one))}
          {ready > 0 && (
            <Button
              key={`group-send-${key}`}
              label={done < members.length ? `Send what I have (${ready} of ${members.length + aside})` : `Send ${count(ready, 'answer')}`}
              onPress={() => settleGroup($, title, true, 'press')}
            />
          )}
        </Box>
      )}
    </Box>
  )
}

/** A list's rows, each group drawn once, where its first question falls. */
function laidOut($: EngineInterface, v: View, list: readonly Question[]) {
  const drawn = new Set<string>()

  return list.flatMap(one => {
    if (one.group === undefined) {
      return [row($, v, one)]
    }

    if (drawn.has(one.group)) {
      return []
    }

    drawn.add(one.group)

    return [container($, v, one.group)]
  })
}

/** The questions of one priority under "Up next": a heading that folds them away. */
function section($: EngineInterface, v: View, priority: Priority) {
  const { Box, Button, Text } = v.ui
  const { z, isUnread, priorityOf, waiting, highest, isByHand, isTierOpen } = v

  const inTier = waiting.filter(one => priorityOf(one) === priority)

  if (inTier.length === 0) {
    return null
  }

  const isShown = isTierOpen(priority)
  const fresh = inTier.filter(isUnread).length

  return (
    <Box key={`tier-${priority}`} flexDirection="column">
      <Button
        key={`tier-toggle-${priority}`}
        plain
        label={`${isShown ? 'Collapse' : 'Expand'} ${PRIORITY_NAME[priority]} tier`}
        onPress={() =>
          update(
            $,
            tiers,
            map => ({
              // What was set under another highest tier is dropped here.
              ...Object.fromEntries(
                Object.entries(map).filter(
                  ([key]) => !isTierKey(key) || isByHand,
                ),
              ),
              [priority]: !isShown,
              [`at:${highest}`]: true,
            }),
            { lasts: 'transcript' },
          )
        }
      >
        <Text size={z()} dimColor>{isShown ? '▾' : '▸'}</Text>{' '}
        <Text size={z()} color={PRIORITY_COLOR[priority]} weight="semibold">
          {PRIORITY_NAME[priority]}
        </Text>{' '}
        <Text size={z()} dimColor>
          {count(inTier.length, 'question')}
          {fresh > 0 && ` · ${fresh} new`}
        </Text>
      </Button>
      {isShown && laidOut($, v, inTier)}
    </Box>
  )
}

/** One line per subagent for what it decided alone, closed until asked for. */
function roll($: EngineInterface, v: View, agentId: string) {
  const { Box, Button } = v.ui
  const { byHand, assumed } = v

  const theirs = assumed.filter(one => one.agentId === agentId)
  const one = theirs[0]
  const isShown = byHand[`agent:${agentId}`] ?? false

  if (one === undefined) {
    return null
  }

  return (
    <Box key={`agent-${agentId}`} flexDirection="column">
      <Button
        key={`agent-toggle-${agentId}`}
        plain
        dimColor
        label={`${isShown ? 'Collapse' : 'Expand'} ${askerOf(one)}`}
        onPress={() =>
          update(
            $,
            tiers,
            map => ({ ...map, [`agent:${agentId}`]: !isShown }),
            { lasts: 'transcript' },
          )
        }
      >
        {isShown ? '▾' : '▸'} {askerOf(one)} made{' '}
        {count(theirs.length, 'assumption')}
      </Button>
      {isShown && (
        <Box flexDirection="column" paddingLeft={2}>
          {theirs.map(one => row($, v, one))}
        </Box>
      )}
    </Box>
  )
}

/** The questions that wait, and the things to do. */
export function drawMain($: EngineInterface, v: View) {
  const { Box, Button, Text } = v.ui
  const { z, byHand, sectionGap, hero, blockers, waiting, todo } = v

  const isTodoShown = byHand.todo ?? true

  return (
    <Box key="main" flexDirection="column" gap={1}>
      {hero !== undefined && card($, v, hero, true)}
      {blockers.length > 0 && (
        <Box key="blockers" flexDirection="column" paddingTop={sectionGap}>
          <Text size={z()} weight="semibold">
            {hero !== undefined && isBlocker(hero) ? 'Also blocking work' : 'Blocking work'}
          </Text>
          {laidOut($, v, blockers)}
        </Box>
      )}
      {waiting.length > 0 && (
        <Box key="next" flexDirection="column" paddingTop={sectionGap}>
          <Text size={z()} weight="semibold">Up next</Text>
          {PRIORITIES.map(one => section($, v, one))}
        </Box>
      )}
      {todo.length > 0 && (
        <Box key="todo" flexDirection="column" paddingTop={sectionGap}>
          <Button
            key="todo-toggle"
            plain
            label={`${isTodoShown ? 'Collapse' : 'Expand'} for you to do`}
            onPress={() =>
              update($, tiers, map => ({ ...map, todo: !isTodoShown }), {
                lasts: 'transcript',
              })
            }
          >
            <Text size={z()} weight="semibold">For you to do</Text>{' '}
            <Text size={z()} dimColor>
              · {count(todo.length, 'task')} {isTodoShown ? '▾' : '▸'}
            </Text>
          </Button>
          {isTodoShown && todo.map(one => row($, v, one))}
        </Box>
      )}
    </Box>
  )
}

/**
 * What Claude went ahead on: one line until it is opened. Closed while
 * questions wait above it; open when it is all there is.
 */
export function drawMovedOn($: EngineInterface, v: View) {
  const { Box, Button, Text } = v.ui
  const { z, byHand, sectionGap, unanswered, assumed, mine, agents } = v

  const isMovedShown = byHand.moved ?? unanswered.length === 0

  return assumed.length > 0 && (
    <Box key="moved" flexDirection="column" paddingTop={sectionGap}>
      <Box
        flexDirection="row"
        justifyContent="space-between"
        alignItems="center"
      >
        <Button
          key="moved-toggle"
          plain
          label={`${isMovedShown ? 'Collapse' : 'Expand'} moved on`}
          onPress={() =>
            update($, tiers, map => ({ ...map, moved: !isMovedShown }), {
              lasts: 'transcript',
            })
          }
        >
          <Text size={z()} weight="semibold">{assumed.length} moved on</Text>{' '}
          <Text size={z()} dimColor>· still answerable {isMovedShown ? '▾' : '▸'}</Text>
        </Button>
        {isMovedShown && (
          <Button
            key="clear-assumed"
            label={`Clear ${assumed.length}`}
            dimColor
            onPress={() => clearAssumed($, v)}
          />
        )}
      </Box>
      {isMovedShown && mine.map(one => row($, v, one))}
      {isMovedShown && agents.map(one => roll($, v, one))}
    </Box>
  )
}

/** What the person set aside: one line until it is opened. */
export function drawSetAside($: EngineInterface, v: View) {
  const { Box, Button, Text } = v.ui
  const { z, byHand, sectionGap, deferred } = v

  const isDeferredShown = byHand.deferred ?? false

  return deferred.length > 0 && (
    <Box key="deferred" flexDirection="column" paddingTop={sectionGap}>
      <Button
        key="deferred-toggle"
        plain
        label={`${isDeferredShown ? 'Collapse' : 'Expand'} deferred`}
        onPress={() =>
          update($, tiers, map => ({ ...map, deferred: !isDeferredShown }), {
            lasts: 'transcript',
          })
        }
      >
        <Text size={z()} weight="semibold">{deferred.length} deferred</Text>{' '}
        <Text size={z()} dimColor>· answer when you like {isDeferredShown ? '▾' : '▸'}</Text>
      </Button>
      {isDeferredShown && deferred.map(one => row($, v, one))}
    </Box>
  )
}

/**
 * What was decided, newest first: what the pane holds when the queue is
 * short, so that it is a record and never an empty box.
 */
export const drawRecent = (v: View) => {
  const { Box, Text } = v.ui
  const { z, past, asked, clock, sectionGap, width } = v

  const shown = past.slice(0, width === 'narrow' ? 3 : width === 'medium' ? 5 : 8)

  return (
    <Box key="history" flexDirection="column" paddingTop={sectionGap}>
      <Box flexDirection="row" justifyContent="space-between">
        <Text size={z()} weight="semibold">Recent decisions</Text>
        <Text dimColor size={z('caption')}>
          {count(asked, 'question')} asked
        </Text>
      </Box>
      {shown.length === 0 && (
        <Text dimColor size={z('footnote')}>
          None yet. Questions Claude can keep working past collect here, and
          what you decide is listed below them.
        </Text>
      )}
      {shown.map(one => (
        <Text size={z('footnote')}>
          <Text color={one.kind === 'answered' && one.isRefused !== true ? 'success' : 'inactive'}>
            {one.kind === 'answered' && one.isRefused !== true ? '✓' : one.kind === 'assumed' ? '→' : '·'}
          </Text>{' '}
          {one.text} <Text dimColor>{one.outcome}</Text>{' '}
          <Text dimColor>· {ago(clock - one.at)} · {clockOf(one.at, clock)}</Text>
        </Text>
      ))}
    </Box>
  )
}
