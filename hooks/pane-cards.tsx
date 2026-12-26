// One question or task: its line in a list, its card, and what answers it.

import { atom, update } from 'claude-code'
import type { EngineInterface, RenderElement } from 'claude-code'
import { deferQuestion, discussQuestion, dismissQuestion, takeBack } from './answers'
import { expand, isTooSoon, keepAnswering, respond, respondByButton, sendCorrection, toggle } from './pane-actions'
import type { View } from './pane-view'
import { askedOf, sizeText, standingText } from './files-words'
import { OPTIONS_CAP, isTask, ownPickOf, stepAtOf, stepsOf } from './queue'
import { connection, pageOf } from './server/connection'
import { removeFiles, retryFiles } from './server/files'
import { START } from './start'
import { finishTask, refuseTask, stepTo, stuckOn, tickStep } from './tasks'
import { sayGone } from './sending'
import { count, linksIn, without } from './text'
import type { Question } from '../types'

// The session's state read or written here. Each file has to name its own.
const expanded = atom({ plugin: 'cc-docket', key: 'expanded' } as const, START.expanded)
const seen = atom({ plugin: 'cc-docket', key: 'seen' } as const, START.seen)
const notes = atom({ plugin: 'cc-docket', key: 'notes' } as const, START.notes)
const openStep = atom({ plugin: 'cc-docket', key: 'openStep' } as const, START.openStep)
const tiers = atom({ plugin: 'cc-docket', key: 'tiers' } as const, START.tiers)

/**
 * A task laid open: why, its steps in the way the person chose, and the
 * ways out. Nothing is answered: it is done, or it cannot be.
 */
function taskBody($: EngineInterface, v: View, task: Question) {
  const { Box, Button, Input, Link, Text } = v.ui
  const { z, linked, copies, written, talking, wholeStep, typed, walk } = v

  const steps = stepsOf(task)
  const at = stepAtOf(task)
  const ticked = task.ticked ?? []
  const isLast = at >= steps.length - 1
  const isListed = walk === 'all' || (walk === 'summary' && task.stepAt !== undefined)
  const isWalked = walk === 'steps' && steps.length > 0

  return (
    <Box key={`body-${task.id}`} flexDirection="column" gap={1}>
      {task.context !== '' && written(task.context, task.id)}
      {filesBlock($, v, task)}
      {isWalked && (
        <Box key={`walk-${task.id}`} flexDirection="column">
          <Text size={z()} weight="semibold">
            Step {at + 1} of {steps.length}
          </Text>
          <Text size={z()}>{linked(steps[at] ?? '')}</Text>
          {copies(steps[at] ?? '', `${task.id}-step-${at}`)}
        </Box>
      )}
      {steps.length > 0 && isListed && (
        <Box key={`steps-${task.id}`} flexDirection="column">
          {steps.map((step, index) => (
            // Two buttons to a step: the box ticks it, and its words open
            // it. A button's words are cut to one line, so the step the
            // person pressed is also drawn as text beneath, where it wraps.
            <Box key={`step-${task.id}-${index}`} flexDirection="column">
              <Box flexDirection="row" gap={1}>
                <Button
                  key={`tick-${task.id}-${index}`}
                  plain
                  label={`${ticked.includes(index) ? 'Untick' : 'Tick'} step ${index + 1}`}
                  onPress={() => tickStep($, task, index)}
                >
                  {ticked.includes(index) ? '☑' : '☐'} {index + 1}.
                </Button>
                {/* Without a width of its own to give up, the button is as
                    wide as its words and runs out of the card. */}
                <Box flexGrow={1} flexShrink={1} minWidth={0}>
                  <Button
                    key={`read-${task.id}-${index}`}
                    plain
                    label={`${wholeStep === `${task.id}:${index}` ? 'Fold' : 'Read all of'} step ${index + 1}`}
                    onPress={() =>
                      update($, openStep, was =>
                        was === `${task.id}:${index}` ? '' : `${task.id}:${index}`,
                      )
                    }
                  >
                    {wholeStep === `${task.id}:${index}` ? '▾' : '▸'} {step}
                  </Button>
                </Box>
              </Box>
              {wholeStep === `${task.id}:${index}` && (
                <Box paddingLeft={2}>
                  <Text size={z()} wrap="wrap">
                    {linked(step)}
                  </Text>
                </Box>
              )}
              {wholeStep !== `${task.id}:${index}` &&
                linksIn([step]).map(href => (
                  <Box key={`step-link-${task.id}-${index}-${href}`} paddingLeft={2}>
                    <Text size={z('footnote')}><Link href={href}>{href}</Link></Text>
                  </Box>
                ))}
              {copies(step, `${task.id}-step-${index}`)}
            </Box>
          ))}
        </Box>
      )}
      {steps.length > 0 && walk === 'summary' && task.stepAt === undefined && (
        <Button
          key={`steps-show-${task.id}`}
          label={`Show the ${count(steps.length, 'step')}`}
          onPress={() => stepTo($, task, 0)}
        />
      )}
      {task.check !== undefined && (
        <Text dimColor size={z('footnote')}>
          Claude will check: {linked(task.check)}
        </Text>
      )}
      {isWalked && (
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {!isLast && (
            <Button
              key={`step-next-${task.id}`}
              label="Done, next step"
              variant="primary"
              onPress={() => stepTo($, task, at + 1)}
            />
          )}
          {at > 0 && (
            <Button
              key={`step-back-${task.id}`}
              label="Back"
              onPress={() => stepTo($, task, at - 1)}
            />
          )}
          <Button
            key={`stuck-${task.id}`}
            label="I'm stuck on this step"
            onPress={() => stuckOn($, task, 'press')}
          />
        </Box>
      )}
      <Input
        key={`answer-${task.id}`}
        placeholder="A note for Claude, if you like. Never a password or key"
        value={typed[task.id] ?? ''}
        onInput={value => update($, notes, map => ({ ...map, [task.id]: value }))}
        submitLabel={isWalked && !isLast ? 'keep note' : 'done'}
        onSubmit={async value => {
          // Before the last step the task isn't done, and the note may be
          // about a step that went wrong: it waits for the button that
          // says which.
          if (isWalked && !isLast) {
            await update($, notes, map => ({ ...map, [task.id]: value }))
            $.ui.toast(`Note kept. It goes with ${task.id} when you press Done on the last step, or "Can't do this".`)

            return
          }

          await update($, notes, map => without(map, task.id))
          await finishTask($, task, value, 'press')
        }}
      />
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {(!isWalked || isLast) && (
          <Button
            key={`done-${task.id}`}
            label="Done"
            variant="primary"
            onPress={async () => {
              if (await isTooSoon($, task.id)) {
                return
              }

              // What is in the note box goes with the button, as it
              // does with Enter in the box.
              const note = typed[task.id] ?? ''
              await update($, notes, map => without(map, task.id))
              await finishTask($, task, note, 'press')
            }}
          />
        )}
        <Button
          key={`cant-${task.id}`}
          label="Can't do this"
          onPress={async () => {
            if (await isTooSoon($, task.id)) {
              return
            }

            const reason = typed[task.id] ?? ''
            await update($, notes, map => without(map, task.id))
            await refuseTask($, task, reason, 'press')
          }}
        />
        <Button
          key={`discuss-${task.id}`}
          label={talking.includes(task.id) ? 'Discuss again' : "Let's discuss"}
          onPress={() => discussQuestion($, task, 'press')}
        />
        {task.status === 'open' && (
          <Button
            key={`defer-${task.id}`}
            label={task.isDeferred === true ? 'Bring back' : 'Defer'}
            dimColor={task.isDeferred !== true}
            onPress={() => deferQuestion($, task, task.isDeferred !== true, 'press')}
          />
        )}
      </Box>
    </Box>
  )
}

/**
 * The files to open with a question. The pane can't play or show them itself:
 * once uploaded, a file's label leads to the question on the page that can;
 * until then, or without a server, its path says where it is.
 */
function filesBlock($: EngineInterface, v: View, question: Question) {
  const { Box, Button, Link, Text } = v.ui
  const { z, copies, sending } = v
  const files = question.files

  if (files === undefined) {
    return null
  }

  const upload = sending[files.bundle]
  const page = pageOf(question.id)
  const asked = askedOf(files)
  const isUp = files.items.some((_, at) => upload?.items[at]?.state === 'ready')

  return (
    <Box key={`files-${question.id}`} flexDirection="column">
      {files.items.map((file, at) => {
        const link = upload?.items[at]?.state === 'ready' ? page : undefined

        return (
          <Box key={`file-${question.id}-${at}`} flexDirection="column">
            <Text size={z()}>
              {link === undefined ? <Text weight="semibold">{file.label}</Text> : <Link href={link}>{file.label}</Link>}
              <Text dimColor>
                {file.label === file.name ? '' : ` · ${file.name}`} · {sizeText(file.size)} ·{' '}
              </Text>
              <Text color={upload?.items[at]?.state === 'failed' ? 'warning' : 'inactive'}>{standingText(files, upload, at)}</Text>
            </Text>
            {link === undefined && copies(`\`${file.path}\``, `file-${question.id}-${at}`)}
          </Box>
        )
      })}
      {asked !== '' && isUp && page !== undefined && (
        <Text key={`files-vote-${question.id}`} size={z()}>
          <Link href={page}>{`${asked.charAt(0).toUpperCase()}${asked.slice(1)} on your docket page`}</Link>
          {question.options.length > 0 && files.hasComments === true && <Text dimColor> · a choice made here goes at once, without comments</Text>}
        </Text>
      )}
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {(upload?.state === 'failed' || (files.bundle === '' && connection.target !== '')) && (
          <Button
            key={`files-retry-${question.id}`}
            label={files.bundle === '' ? 'Upload them' : 'Upload them again'}
            onPress={async () => $.ui.toast(await retryFiles($, question.id))}
          />
        )}
        <Button
          key={`files-remove-${question.id}`}
          label={files.items.length === 1 ? 'Remove the file' : 'Remove the files'}
          dimColor
          onPress={async () => $.ui.toast(await removeFiles($, question.id))}
        />
      </Box>
    </Box>
  )
}

/** An answer held for its group, and the way to take it back. */
function heldAnswer($: EngineInterface, v: View, id: string, answer: string) {
  const { Box, Button, Text } = v.ui

  return (
    <Box key={`held-${id}`} flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
      <Text color="success" size={v.z('footnote')}>
        Your answer, held until the group is sent: {answer}
      </Text>
      <Button
        key={`takeback-${id}`}
        label="Take back"
        dimColor
        onPress={async () => {
          if (!(await takeBack($, id))) {
            sayGone($, id, 'press')
          }
        }}
      />
    </Box>
  )
}

/**
 * What answers a question: its context, its options, a field for words of
 * the person's own, and the ways out. The same under the question that leads
 * the pane and under an opened row.
 */
function body($: EngineInterface, v: View, question: Question, isLead = false) {
  const { Box, Button, Input, Link, Text } = v.ui
  const { z, linked, written, talking, held, typed, asking, keyed, withNote, chosen } = v

  if (isTask(question)) {
    return taskBody($, v, question)
  }

  const isAssumed = question.status === 'assumed'
  const selection = chosen(question)
  const draft = isAssumed ? undefined : held[question.id]
  // The person's own words are an answer too, with nothing ticked.
  const hasWords = (typed[question.id] ?? '').trim() !== ''
  const hasAnswer = selection.length > 0 || hasWords
  const ownPick = ownPickOf(question)

  return (
    <Box key={`body-${question.id}`} flexDirection="column" gap={1}>
      {question.context !== '' && written(question.context, question.id)}
      {filesBlock($, v, question)}
      {!isAssumed && question.pick !== undefined && (
        <Text size={z()}>
          <Text weight="semibold">Claude would pick:</Text> {linked(question.pick)}
          {question.why !== undefined && (
            <Text dimColor> · {linked(question.why)}</Text>
          )}
        </Text>
      )}
      {/* One of the options is its own button. In Claude's own words it is
          drawn above, in full, and this answers with it. */}
      {ownPick !== undefined && (
        <Button
          key={`pick-${question.id}`}
          label="Go with Claude's pick"
          variant={draft === ownPick ? 'primary' : 'secondary'}
          onPress={() => respondByButton($, question, withNote(question, [ownPick]))}
        />
      )}
      {isAssumed && (
        <Text size={z()} dimColor>
          {question.agentId === undefined ? 'Claude' : 'It'} went with:{' '}
          {linked(question.assumption ?? '')}
        </Text>
      )}
      {isAssumed && asking[question.id] !== undefined && (
        <Box key={`correct-box-${question.id}`} flexDirection="column" gap={1}>
          <Text size={z()} color="warning">
            {question.agentId === undefined ? 'Claude' : 'It'} already went ahead with{' '}
            {question.assumption} and may have built on it. Your answer,{' '}
            {asking[question.id]}, would reach {question.agentId === undefined ? 'Claude' : 'it'} as
            a correction, to check what depended on the guess.
          </Text>
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            <Button
              key={`correct-${question.id}`}
              label="Send as a correction"
              variant="primary"
              onPress={() => sendCorrection($, v, question)}
            />
            <Button
              key={`uncorrect-${question.id}`}
              label="Not yet"
              onPress={() => keepAnswering($, question)}
            />
          </Box>
        </Box>
      )}
      {draft !== undefined && heldAnswer($, v, question.id, draft)}
      {question.isMulti && (
        <Text dimColor size={z('footnote')}>
          Pick any that apply, then send.
        </Text>
      )}
      {question.options.length > 0 && (
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {question.options.map((option, index) => {
            const isTicked = selection.includes(option)

            return question.isMulti ? (
              <Button
                key={`option-${question.id}-${index}`}
                label={`${isTicked ? '☑' : '☐'} ${option}`}
                hotkey={keyed && isLead && index < OPTIONS_CAP ? String(index + 1) : undefined}
                variant={isTicked ? 'primary' : 'secondary'}
                onPress={() => toggle($, question.id, option)}
              />
            ) : (
              <Button
                key={`option-${question.id}-${index}`}
                label={option === question.pick ? `${option} · Claude's pick` : option}
                hotkey={keyed && isLead && index < OPTIONS_CAP ? String(index + 1) : undefined}
                variant={draft === option ? 'primary' : 'secondary'}
                onPress={() => respondByButton($, question, withNote(question, [option]))}
              />
            )
          })}
        </Box>
      )}
      {linksIn(question.options).map(href => (
        <Text key={`option-link-${question.id}-${href}`} size={z('footnote')}><Link href={href}>{href}</Link></Text>
      ))}
      <Input
        key={`answer-${question.id}`}
        placeholder={
          question.isMulti
            ? 'Add a note to your picks, or type your own answer'
            : question.options.length > 0
              ? 'Add a note to an option, or type your own answer'
              : 'Type your answer'
        }
        value={typed[question.id] ?? ''}
        onInput={value => update($, notes, map => ({ ...map, [question.id]: value }))}
        submitLabel="send"
        onSubmit={value => {
          void respond(
            $,
            question,
            [...selection, value.trim()].filter(Boolean).join('; '),
          )
        }}
      />
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {question.isMulti && (
          <Button
            key={`send-${question.id}`}
            label={
              selection.length === 0
                ? hasWords ? 'Send your answer' : 'Pick at least one'
                : `Send ${count(selection.length, 'pick')}`
            }
            variant={hasAnswer ? 'primary' : 'secondary'}
            dimColor={!hasAnswer}
            onPress={() => respondByButton($, question, withNote(question, selection))}
          />
        )}
        <Button
          key={`discuss-${question.id}`}
          label={
            talking.includes(question.id) ? 'Discuss again' : "Let's discuss"
          }
          onPress={() => discussQuestion($, question, 'press')}
        />
        {question.status === 'open' && (
          <Button
            key={`defer-${question.id}`}
            label={question.isDeferred === true ? 'Bring back' : 'Defer'}
            dimColor={question.isDeferred !== true}
            onPress={() => deferQuestion($, question, question.isDeferred !== true, 'press')}
          />
        )}
        <Button
          key={`dismiss-${question.id}`}
          label="Dismiss"
          dimColor
          onPress={async () => {
            if (!(await isTooSoon($, question.id))) {
              await dismissQuestion($, question, 'press')
            }
          }}
        />
      </Box>
    </Box>
  )
}

/**
 * A question laid open: one bordered card that holds its state, its text
 * in full and what answers it. The question that leads the pane is one,
 * open until the person closes it and its text the largest on the pane;
 * any other row becomes one while it is open, in place of its line.
 */
export function card($: EngineInterface, v: View, question: Question, isLead: boolean): RenderElement {
  const { Box, Button, Text } = v.ui
  const { z, linked, byHand, tintOf, marksOf, factsOf, spokenOf, ageOf } = v

  const isOpen = isLead ? byHand[`closed:${question.id}`] !== true : true

  return (
    <Box
      key={`card-${question.id}`}
      flexDirection="column"
      gap={1}
      borderStyle="round"
      borderColor={tintOf(question)}
      borderDimColor={question.status === 'assumed'}
      paddingX={1}
    >
      <Button
        key={`toggle-${question.id}`}
        plain
        label={`${isOpen ? 'Collapse' : 'Expand'} ${spokenOf(question)}`}
        onPress={async () => {
          if (isLead) {
            // Kept apart from which row is open, so that opening another
            // doesn't open this one again.
            await update($, tiers, ({ [`closed:${question.id}`]: _was, ...map }) =>
              isOpen ? { ...map, [`closed:${question.id}`]: true } : map,
              { lasts: 'transcript' },
            )
          } else {
            await update($, expanded, () => null)
          }

          await update(
            $,
            seen,
            ids => (ids.includes(question.id) ? ids : [...ids, question.id]),
            { lasts: 'transcript' },
          )
        }}
      >
        {/* A button's words are cut to one line. The id goes first, where
            the cut cannot reach it, and only short things follow it. */}
        <Text size={z()} color={tintOf(question)}>●</Text>{' '}
        <Text weight="semibold" size={z('footnote')}>{question.id}</Text>
        <Text dimColor size={z('footnote')}> · </Text>
        {marksOf(question).map(mark => (
          <Text color={mark.color} weight="semibold" size={z('footnote')}>
            {mark.text}{' '}
          </Text>
        ))}
        <Text dimColor size={z('footnote')}>
          {ageOf(question)} {isOpen ? '▾' : '▸'}
        </Text>
      </Button>
      {/* What may run long sits beneath as text, where it wraps. */}
      {factsOf(question).length > 0 && (
        <Text key={`facts-${question.id}`} dimColor size={z('footnote')}>
          {factsOf(question).join(' · ')}
        </Text>
      )}
      <Text size={z(isLead ? 'heading' : 'body')} weight="semibold">
        {linked(question.text)}
      </Text>
      {isOpen && body($, v, question, isLead)}
    </Box>
  )
}

/**
 * Every other question: one line, on the list's one left edge. Its text
 * is heavy until the person has opened it, as unread mail is. Opened, it
 * is a card.
 */
export function row($: EngineInterface, v: View, question: Question): RenderElement {
  const { Box, Button, Text } = v.ui
  const { z, open, held, tintOf, marksOf, isUnread, spokenOf } = v

  const isAssumed = question.status === 'assumed'

  if (open === question.id) {
    return card($, v, question, false)
  }

  return (
    <Box key={`row-${question.id}`} flexDirection="column">
      <Button
        key={`toggle-${question.id}`}
        plain
        label={`Expand ${spokenOf(question)}`}
        onPress={() => expand($, question.id, false)}
      >
        <Text size={z()} color={tintOf(question)}>●</Text>{' '}
        <Text size={z('footnote')} dimColor>{question.id} · </Text>
        {marksOf(question, false).map(mark => (
          <Text color={mark.color} size={z('footnote')}>
            {mark.text}{' '}
          </Text>
        ))}
        <Text size={z()}
          dimColor={isAssumed}
          weight={isUnread(question) ? 'semibold' : 'regular'}
        >
          {question.text}
        </Text>{' '}
        <Text size={z()} dimColor>▸</Text>
      </Button>
      {!isAssumed && held[question.id] !== undefined && (
        <Box paddingLeft={2}>{heldAnswer($, v, question.id, held[question.id] ?? '')}</Box>
      )}
      {isAssumed && (
        <Box paddingLeft={2}>
          <Text dimColor size={z('footnote')}>
            {question.agentId === undefined ? 'Claude' : 'It'} went with:{' '}
            {question.assumption}
          </Text>
        </Box>
      )}
    </Box>
  )
}
