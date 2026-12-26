// The pane's lists: what waits, what there is to do, what Claude moved on
// from, what was set aside and what was decided.

import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { settleGroup } from './answers'
import { clearAssumed, listPicks, openChange, sendChange, sendPicks, toggle } from './pane-actions'
import { card, row } from './pane-cards'
import { PRIORITY_COLOR } from './pane-view'
import type { View } from './pane-view'
import { PRIORITIES, PRIORITY_NAME, askerOf, groupKey, isBlocker, isChangeable, isTierKey, pickable } from './queue'
import { START } from './start'
import { ago, clockOf, count } from './text'
import type { Past, Priority, Question } from '../types'

// The session's state read or written here. Each file has to name its own.
const notes = atom({ plugin: 'cc-docket', key: 'notes' } as const, START.notes)
const tiers = atom({ plugin: 'cc-docket', key: 'tiers' } as const, START.tiers)

/**
 * A group: one line that says what it is and how far along, opened to
 * its questions by a press. The group that leads its list starts open.
 */
function container($: EngineInterface, v: View, title: string) {
  const { Box, Button, Text } = v.ui
  const { z, all, asking, byHand, held, ticks, typed, membersOf, pinned, queued, tintOf, isUnread } = v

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
  const rest = pickable(members, held, typed, ticks)
  const confirmKey = `picks:${key}`
  const ids = (asking[confirmKey] ?? '').split(' ')
  const listed = rest.filter(each => ids.includes(each.id))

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
          {listed.length > 0 && (
            <Box key={`picks-box-${key}`} flexDirection="column" gap={1}>
              <Text size={z()} weight="semibold">Claude's picks, as your answers:</Text>
              {listed.map(each => (
                <Text key={`picks-${each.id}`} size={z()} wrap="wrap">
                  {each.id} · {each.text} <Text weight="semibold">{each.pick}</Text>
                </Text>
              ))}
              <Box flexDirection="row" flexWrap="wrap" gap={1}>
                <Button
                  key={`picks-send-${key}`}
                  label={`Answer ${listed.length === 1 ? 'it' : `these ${listed.length}`} so`}
                  variant="primary"
                  onPress={() => sendPicks($, confirmKey, listed)}
                />
                <Button key={`picks-not-${key}`} label="Not yet" onPress={() => listPicks($, confirmKey, [])} />
              </Box>
            </Box>
          )}
          {listed.length === 0 && rest.length > 1 && (
            <Button
              key={`picks-list-${key}`}
              label={`Go with Claude's picks for ${rest.length === members.length ? 'all' : 'the other'} ${rest.length}`}
              onPress={() => listPicks($, confirmKey, rest)}
            />
          )}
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

/** What the person decided, open to be answered differently. */
function changeBox($: EngineInterface, v: View, one: Past) {
  const { Box, Button, Input, Text } = v.ui
  const { z, ticks, typed } = v
  const options = one.options ?? []
  const ticked = options.filter(option => (ticks[one.id] ?? []).includes(option))
  const words = (typed[one.id] ?? '').trim()
  const answer = (choice: readonly string[], own: string) => [...choice, own.trim()].filter(Boolean).join('; ')

  return (
    <Box key={`change-box-${one.id}`} flexDirection="column" gap={1} borderStyle="round" borderColor="warning" paddingX={1}>
      <Text size={z()} color="warning" wrap="wrap">
        {one.kind === 'dismissed'
          ? 'You dismissed this. Claude may have gone on without it, and is told to take it up again.'
          : `You answered: ${one.outcome}. Claude may have built on that, and is told to rework what depended on it.`}
      </Text>
      {options.length > 0 && (
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {options.map((option, index) => (
            <Button
              key={`change-option-${one.id}-${index}`}
              label={one.isMulti === true ? `${ticked.includes(option) ? '☑' : '☐'} ${option}` : option}
              variant={ticked.includes(option) ? 'primary' : 'secondary'}
              onPress={() => (one.isMulti === true ? toggle($, one.id, option) : sendChange($, one.id, answer([option], words)))}
            />
          ))}
        </Box>
      )}
      <Input
        key={`change-answer-${one.id}`}
        placeholder={options.length > 0 ? 'Add a note to an option, or type your new answer' : 'Type your new answer'}
        value={typed[one.id] ?? ''}
        onInput={value => update($, notes, map => ({ ...map, [one.id]: value }))}
        submitLabel="send"
        onSubmit={value => {
          void sendChange($, one.id, answer(ticked, value))
        }}
      />
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {one.isMulti === true && (
          <Button
            key={`change-send-${one.id}`}
            label={ticked.length === 0 && words === '' ? 'Pick at least one' : 'Send the new answer'}
            variant="primary"
            dimColor={ticked.length === 0 && words === ''}
            onPress={() => sendChange($, one.id, answer(ticked, words))}
          />
        )}
        <Button
          key={`change-keep-${one.id}`}
          label={one.kind === 'dismissed' ? 'Leave it dismissed' : 'Keep it as it is'}
          onPress={() => openChange($, '', one.id)}
        />
      </Box>
    </Box>
  )
}

/**
 * What was decided, newest first: what the pane holds when the queue is
 * short, so that it is a record and never an empty box.
 */
export function drawRecent($: EngineInterface, v: View) {
  const { Box, Button, Text } = v.ui
  const { z, all, beingChanged, past, asked, clock, sectionGap, width } = v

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
      {shown.map(one => {
        const line = (
        <Text size={z('footnote')}>
          <Text color={one.kind === 'answered' && one.isRefused !== true ? 'success' : 'inactive'}>
            {one.kind === 'answered' && one.isRefused !== true ? '✓' : one.kind === 'assumed' ? '→' : '·'}
          </Text>{' '}
          <Text dimColor>{one.id} ·</Text> {one.text} <Text dimColor>{one.outcome}</Text>{' '}
          <Text dimColor>· {ago(clock - one.at)} · {clockOf(one.at, clock)}</Text>
        </Text>
        )

        if (!isChangeable(one, all)) {
          return line
        }

        return (
          <Box key={`past-${one.id}`} flexDirection="column">
            <Box flexDirection="row" justifyContent="space-between" gap={1}>
              <Box flexGrow={1} flexShrink={1} minWidth={0}>{line}</Box>
              {beingChanged !== one.id && (
                <Button
                  key={`change-${one.id}`}
                  plain
                  dimColor
                  label={one.kind === 'dismissed' ? `Answer ${one.id} after all` : `Change your answer to ${one.id}`}
                  onPress={() => openChange($, one.id, beingChanged)}
                >
                  {one.kind === 'dismissed' ? 'Answer' : 'Change'}
                </Button>
              )}
            </Box>
            {beingChanged === one.id && changeBox($, v, one)}
          </Box>
        )
      })}
    </Box>
  )
}
