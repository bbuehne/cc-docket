// The pane.

import { atom, read, update } from 'claude-code'
import type { Color, EngineInterface, RenderElement, RenderInput } from 'claude-code'
import { deferQuestion, discussQuestion, dismissQuestion, respondTo, settleGroup } from './answers'
import { inTurn } from './changes'
import { HEADING } from './names'
import {
  PRIORITIES,
  PRIORITY_NAME,
  askerOf,
  groupKey,
  higher,
  isBlocker,
  isTask,
  isTierKey,
  isWaiting,
  modeOf,
  readQuestions,
  slug,
  standing,
  stepAtOf,
  stepsOf,
  waitingWords,
} from './queue'
import { send, takeQuestions } from './sending'
import { drawServerBoxes } from './server/boxes'
import type { Link } from './server/link'
import { standingOf } from './sessions'
import { enlarged, sweep } from './settings'
import type { Step } from './settings'
import { drawSettings } from './settings-panel'
import { chosenLabel } from './settings-table'
import { START } from './start'
import { finishTask, refuseTask, stepTo, stuckOn, tickStep } from './tasks'
import { ago, clockOf, count, linksIn, oneLine, without } from './text'
import { wordsFor } from './words'
import type { Priority, Question } from '../types'

// The session's state read or written here. Each file has to name its own.
const expanded = atom({ plugin: 'cc-docket', key: 'expanded' } as const, START.expanded)
const lastFailure = atom({ plugin: 'cc-docket', key: 'lastFailure' } as const, START.lastFailure)
const counter = atom({ plugin: 'cc-docket', key: 'counter' } as const, START.counter)
const picked = atom({ plugin: 'cc-docket', key: 'picked' } as const, START.picked)
const seen = atom({ plugin: 'cc-docket', key: 'seen' } as const, START.seen)
const discussing = atom({ plugin: 'cc-docket', key: 'discussing' } as const, START.discussing)
const history = atom({ plugin: 'cc-docket', key: 'history' } as const, START.history)
const tick = atom({ plugin: 'cc-docket', key: 'tick' } as const, START.tick)
const elsewhere = atom({ plugin: 'cc-docket', key: 'elsewhere' } as const, START.elsewhere)
const walking = atom({ plugin: 'cc-docket', key: 'walking' } as const, START.walking)
const textSize = atom({ plugin: 'cc-docket', key: 'textSize' } as const, START.textSize)
const hasKeys = atom({ plugin: 'cc-docket', key: 'hasKeys' } as const, START.hasKeys)
const drafts = atom({ plugin: 'cc-docket', key: 'drafts' } as const, START.drafts)
const isOff = atom({ plugin: 'cc-docket', key: 'isOff' } as const, START.isOff)
const notes = atom({ plugin: 'cc-docket', key: 'notes' } as const, START.notes)
const confirming = atom({ plugin: 'cc-docket', key: 'confirming' } as const, START.confirming)
const openStep = atom({ plugin: 'cc-docket', key: 'openStep' } as const, START.openStep)
const isSettingsOpen = atom({ plugin: 'cc-docket', key: 'isSettingsOpen' } as const, START.isSettingsOpen)
const tiers = atom({ plugin: 'cc-docket', key: 'tiers' } as const, START.tiers)

/** Pane widths, in character columns, where the layout changes. */
const NARROW = 56
const WIDE = 110

export const PRIORITY_COLOR: Record<Priority, Color> = {
  high: 'error',
  medium: 'warning',
  low: 'suggestion',
}

/** A word beside a question saying what state it is in, in its colour. */
type Mark = { text: string; color: Color }

/** How long a question that takes the top from another is guarded against a press meant for the other. */
const LEAD_GUARD_MS = 1500
/** The question at the top of the pane, since when, and whether it took the place of one still waiting. */
let leadShown = { id: '', at: 0, hasDisplaced: false }

export async function drawPane($: EngineInterface, e: RenderInput<'Pane'>): Promise<RenderElement> {
  const { Box, Button, Code, Input, Link, Text } = $.ui.resolve(e)
  const big = await read($, textSize)
  const z = (step: Step = 'body') => enlarged(step, big)
  const { linked, copies, written } = wordsFor($, e, big)
  const all = await readQuestions($)
  const open = await read($, expanded)
  const ticks = await read($, picked)
  const looked = await read($, seen)
  const byHand = await read($, tiers)
  const talking = await read($, discussing)
  const held = await read($, drafts)
  const past = await read($, history)
  const readiness = await chosenLabel($, 'level')
  const isOpenSettings = await read($, isSettingsOpen)
  const wholeStep = await read($, openStep)
  const typed = await read($, notes)
  const asking = await read($, confirming)
  const keyed = await read($, hasKeys)
  const walk = await read($, walking)
  const failure = await read($, lastFailure)
  const asked = await read($, counter)
  const clock = await $.clock.now()
  // Read so that the minute's write redraws this.
  await read($, tick)

  // The pane says how wide it is in character columns, and the layout
  // follows: one column when narrow, tiles when there is room for them, two
  // columns when wide. As a widget it is a glance and nothing else.
  const columns = e.props.bodyColumns
  // Space above a section, beyond the row between any two parts. A terminal's
  // row is a whole line of text, so one is enough there.
  const sectionGap = e.surface === 'terminal' ? 0 : 1
  const width: 'narrow' | 'medium' | 'wide' =
    columns < NARROW ? 'narrow' : columns < WIDE ? 'medium' : 'wide'

  const off = await read($, isOff)
  const others = await read($, elsewhere)
  const unanswered = all.filter(isWaiting)
  const deferred = all.filter(
    one => one.status === 'open' && one.isDeferred === true,
  )
  // A group sits where its highest question would, and is pinned with the
  // blockers when any question in it blocks work.
  const membersOf = (title: string): Question[] =>
    unanswered.filter(one => one.group === title)
  const priorityOf = (question: Question): Priority =>
    question.group === undefined
      ? question.priority
      : membersOf(question.group).reduce(
          (most, one) => higher(most, one.priority),
          question.priority,
        )
  const isPinned = (question: Question): boolean =>
    question.group === undefined
      ? isBlocker(question)
      : membersOf(question.group).some(isBlocker)
  // Within a tier, what Claude will not guess is listed first.
  const isHeld = (question: Question): boolean =>
    question.group === undefined
      ? modeOf(question) === 'wait'
      : membersOf(question.group).some(one => modeOf(one) === 'wait')
  const inOrder = (list: readonly Question[]): Question[] =>
    [...list].sort(
      (a, b) =>
        standing(priorityOf(a), isHeld(a)) - standing(priorityOf(b), isHeld(b)),
    )
  // Questions come before things to do, everywhere: a question is answered
  // in a moment, and a task takes the person away for a while.
  const posed = unanswered.filter(one => !isTask(one))
  const pinned = inOrder(posed.filter(isPinned))
  const queued = inOrder(posed.filter(one => !isPinned(one)))
  // Among the things to do, those Claude has stopped on come first.
  const tasks = [
    ...inOrder(unanswered.filter(one => isTask(one) && isPinned(one))),
    ...inOrder(unanswered.filter(one => isTask(one) && !isPinned(one))),
  ]
  // The one drawn large and already open: the first blocking question, or
  // with none the highest question waiting. A task leads only when no
  // question waits. A group is never the hero; it leads its own section.
  const first = pinned[0] ?? queued[0] ?? tasks[0]
  const hero = first?.group === undefined ? first : undefined

  if ((hero?.id ?? '') !== leadShown.id) {
    leadShown = { id: hero?.id ?? '', at: clock, hasDisplaced: unanswered.some(one => one.id === leadShown.id) }
  }

  const blockers = pinned.filter(one => one !== hero)
  const waiting = queued.filter(one => one !== hero)
  const todo = tasks.filter(one => one !== hero)
  const isTodoShown = byHand.todo ?? true
  const assumed = all.filter(one => one.status === 'assumed')
  const mine = assumed.filter(one => one.agentId === undefined)
  const agents = [...new Set(assumed.flatMap(one => one.agentId ?? []))]
  const blocking = unanswered.filter(isBlocker).length
  const pending = unanswered.length - blocking
  // Only the highest tier with questions in its list is open. What the
  // person opens or closes by hand holds while that tier stays the highest,
  // and until a new question arrives: after either, the default again.
  const lead = waiting[0]
  const highest = lead === undefined ? undefined : priorityOf(lead)
  const isByHand = byHand[`at:${highest}`] === true
  const isTierOpen = (priority: Priority): boolean =>
    (isByHand ? byHand[priority] : undefined) ?? priority === highest


  // Expanding a question is what marks it seen: its "new" mark goes, and the
  // row above the prompt stops counting it as new.
  const expand = async (id: string, isOpen: boolean) => {
    await update($, expanded, () => (isOpen ? null : id))
    await update($, seen, ids => (ids.includes(id) ? ids : [...ids, id]), {
      lasts: 'transcript',
    })
  }

  // Only the ones on show when it was pressed: its label counted them.
  const clearAssumed = async () => {
    await inTurn(() => takeQuestions($, assumed.map(one => one.id), one => one.status === 'assumed'))
  }

  const toggle = (id: string, option: string) =>
    update(
      $,
      picked,
      map => {
        const ticked = map[id] ?? []

        return {
          ...map,
          [id]: ticked.includes(option)
            ? ticked.filter(one => one !== option)
            : [...ticked, option],
        }
      },
      { lasts: 'transcript' },
    )

  const settle = (title: string, isForced: boolean) =>
    settleGroup($, title, isForced, 'press')
  // What is in a question's box when an option or "Send picks" is pressed
  // goes with it, as a note after the choice: "Yes; only for staging".
  // An answer to a question Claude moved on from waits here for a second
  // press: Claude may have built more on its guess, so the person sees what
  // it went with before the answer goes as a correction.
  const respondByButton = async (question: Question, answer: string) => {
    // A blocker that arrives takes the top, and its buttons and number keys
    // with it, from under a hand already on its way to the one before.
    if (
      leadShown.id === question.id &&
      leadShown.hasDisplaced &&
      (await $.clock.now()) - leadShown.at < LEAD_GUARD_MS
    ) {
      $.ui.toast(`${question.id} has only just come to the top, so that press was not sent. Press again if you meant it.`)

      return { isBlank: false, isHeld: false, isGone: false, sent: 0 }
    }

    return respond(question, answer)
  }
  const respond = async (question: Question, answer: string) => {
    if (question.status === 'assumed' && answer.trim() !== '') {
      await update($, confirming, map => ({ ...map, [question.id]: answer }))

      return { isBlank: false, isHeld: true, isGone: false, sent: 0 }
    }

    await update($, notes, map => without(map, question.id))

    return respondTo($, question, answer, 'press')
  }
  const sendCorrection = async (question: Question) => {
    const answer = asking[question.id]

    if (answer === undefined) {
      return
    }

    await update($, confirming, map => without(map, question.id))
    await update($, notes, map => without(map, question.id))
    await respondTo($, question, answer, 'press')
  }
  const keepAnswering = (question: Question) =>
    update($, confirming, map => without(map, question.id))
  const withNote = (question: Question, choice: string[]) =>
    [...choice, (typed[question.id] ?? '').trim()].filter(Boolean).join('; ')
  const dismiss = (question: Question) => dismissQuestion($, question, 'press')
  const discuss = (question: Question) => discussQuestion($, question, 'press')

  // A multi-select answer is the ticked options in the order Claude listed
  // them, with anything typed added last.
  const chosen = (question: Question): string[] =>
    question.options.filter(option =>
      (ticks[question.id] ?? []).includes(option),
    )

  const defer = (question: Question, isDeferred: boolean) =>
    deferQuestion($, question, isDeferred, 'press')

  // What one question is, in a few plain words: its colour and the marks
  // that go beside it. Colour is in the text, never behind it.
  const tintOf = (question: Question): Color =>
    question.status === 'assumed' || question.isDeferred === true
      ? 'inactive'
      : isBlocker(question)
        ? 'error'
        : PRIORITY_COLOR[priorityOf(question)]
  // A row is one line, so it leaves out the mark a card has room for.
  const marksOf = (question: Question, isCard = true): Mark[] => {
    const isAssumed = question.status === 'assumed'
    const mode = modeOf(question)

    const marks: (Mark | false)[] = [
      isAssumed && { text: 'Moved on', color: 'inactive' },
      !isAssumed && isTask(question) && { text: 'For you to do', color: 'permission' },
      !isAssumed && mode === 'blocked' && { text: 'Blocked', color: 'error' },
      !isAssumed &&
        mode === 'wait' && { text: 'Waiting on you', color: 'warning' },
      !isAssumed &&
        isCard &&
        !isTask(question) &&
        mode === 'assume' && { text: 'Claude may guess', color: 'inactive' },
      !isAssumed &&
        held[question.id] !== undefined && { text: 'Answered', color: 'success' },
      talking.includes(question.id) && { text: 'Discussing', color: 'permission' },
    ]

    return marks.filter((mark): mark is Mark => mark !== false)
  }
  const isUnread = (question: Question): boolean =>
    question.status === 'open' &&
    held[question.id] === undefined &&
    !looked.includes(question.id)
  const factsOf = (question: Question): string[] =>
    [
      question.status === 'open' &&
        question.blocks !== undefined &&
        `Holds up: ${question.blocks}`,
      question.agentId !== undefined && `Asked by ${askerOf(question)}`,
      question.orphan === 'held' && 'Asker finished · Claude holds this',
      question.orphan === 'unsettled' &&
        'Asker finished · Claude is settling it',
    ].filter((fact): fact is string => typeof fact === 'string')
  // What a screen reader says of a row: its id, what the colours show, and its words.
  const spokenOf = (question: Question): string =>
    `${question.id}, ${question.status === 'assumed' ? 'moved on' : isBlocker(question) ? 'blocking work' : `${PRIORITY_NAME[question.priority]} priority`}: ${oneLine(question.text, 120)}`

  const ageOf = (question: Question): string =>
    question.askedAt === undefined
      ? ''
      : `${ago(clock - question.askedAt)} · ${clockOf(question.askedAt, clock)}`

  // What answers a question: its context, its options, a field for words of
  // the person's own, and the two ways out. The same under the hero and
  // under an opened row.
  // A task laid open: why, its steps in the way the person chose, and the
  // ways out. Nothing is answered: it is done, or it cannot be.
  const taskBody = (task: Question) => {
    const steps = stepsOf(task)
    const at = stepAtOf(task)
    const ticked = task.ticked ?? []
    const isLast = at >= steps.length - 1
    const isListed = walk === 'all' || (walk === 'summary' && task.stepAt !== undefined)
    const isWalked = walk === 'steps' && steps.length > 0

    return (
      <Box key={`body-${task.id}`} flexDirection="column" gap={1}>
        {task.context !== '' && written(task.context, task.id)}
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
              const reason = typed[task.id] ?? ''
              await update($, notes, map => without(map, task.id))
              await refuseTask($, task, reason, 'press')
            }}
          />
          <Button
            key={`discuss-${task.id}`}
            label={talking.includes(task.id) ? 'Discuss again' : "Let's discuss"}
            onPress={() => discuss(task)}
          />
          {task.status === 'open' && (
            <Button
              key={`defer-${task.id}`}
              label={task.isDeferred === true ? 'Bring back' : 'Defer'}
              dimColor={task.isDeferred !== true}
              onPress={() => defer(task, task.isDeferred !== true)}
            />
          )}
        </Box>
      </Box>
    )
  }

  const body = (question: Question, isLead = false) => {
    if (isTask(question)) {
      return taskBody(question)
    }

    const isAssumed = question.status === 'assumed'
    const selection = chosen(question)
    const draft = isAssumed ? undefined : held[question.id]

    return (
      <Box key={`body-${question.id}`} flexDirection="column" gap={1}>
        {question.context !== '' && written(question.context, question.id)}
        {!isAssumed && question.pick !== undefined && (
          <Text size={z()}>
            <Text weight="semibold">Claude would pick:</Text> {linked(question.pick)}
            {question.why !== undefined && (
              <Text dimColor> · {linked(question.why)}</Text>
            )}
          </Text>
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
                onPress={() => sendCorrection(question)}
              />
              <Button
                key={`uncorrect-${question.id}`}
                label="Not yet"
                onPress={() => keepAnswering(question)}
              />
            </Box>
          </Box>
        )}
        {draft !== undefined && (
          <Text color="success" size={z('footnote')}>
            Your answer, held until the group is sent: {draft}
          </Text>
        )}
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
                  hotkey={keyed && isLead ? String(index + 1) : undefined}
                  variant={isTicked ? 'primary' : 'secondary'}
                  onPress={() => toggle(question.id, option)}
                />
              ) : (
                <Button
                  key={`option-${question.id}-${index}`}
                  label={option === question.pick ? `${option} · Claude's pick` : option}
                  hotkey={keyed && isLead ? String(index + 1) : undefined}
                  variant={draft === option ? 'primary' : 'secondary'}
                  onPress={() => respondByButton(question, withNote(question, [option]))}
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
                  ? 'Pick at least one'
                  : `Send ${count(selection.length, 'pick')}`
              }
              variant={selection.length === 0 ? 'secondary' : 'primary'}
              dimColor={selection.length === 0}
              onPress={() => respond(question, withNote(question, selection))}
            />
          )}
          <Button
            key={`discuss-${question.id}`}
            label={
              talking.includes(question.id) ? 'Discuss again' : "Let's discuss"
            }
            onPress={() => discuss(question)}
          />
          {question.status === 'open' && (
            <Button
              key={`defer-${question.id}`}
              label={question.isDeferred === true ? 'Bring back' : 'Defer'}
              dimColor={question.isDeferred !== true}
              onPress={() => defer(question, question.isDeferred !== true)}
            />
          )}
          <Button
            key={`dismiss-${question.id}`}
            label="Dismiss"
            dimColor
            onPress={() => dismiss(question)}
          />
        </Box>
      </Box>
    )
  }

  // A question laid open: one bordered card that holds its state, its text
  // in full and what answers it. The question that leads the pane is one,
  // open until the person closes it and its text the largest on the pane;
  // any other row becomes one while it is open, in place of its line.
  const card = (question: Question, isLead: boolean) => {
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
        {isOpen && body(question, isLead)}
      </Box>
    )
  }

  // Every other question: one line, on the list's one left edge. Its text
  // is heavy until the person has opened it, as unread mail is. Opened, it
  // is a card.
  const row = (question: Question) => {
    const isAssumed = question.status === 'assumed'

    if (open === question.id) {
      return card(question, false)
    }

    return (
      <Box key={`row-${question.id}`} flexDirection="column">
        <Button
          key={`toggle-${question.id}`}
          plain
          label={`Expand ${spokenOf(question)}`}
          onPress={() => expand(question.id, false)}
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
          <Box paddingLeft={2}>
            <Text color="success" size={z('footnote')}>
              Your answer, held until the group is sent: {held[question.id]}
            </Text>
          </Box>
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

  // A group: one line that says what it is and how far along, opened to
  // its questions by a press. The group that leads its list starts open.
  const container = (title: string) => {
    const members = membersOf(title)
    const one = members[0]

    if (one === undefined) {
      return null
    }

    const done = members.filter(each => held[each.id] !== undefined).length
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
            {members.map(row)}
            {done > 0 && (
              <Button
                key={`group-send-${key}`}
                label={done < members.length ? `Send what I have (${done} of ${members.length})` : `Send ${count(done, 'answer')}`}
                onPress={() => settle(title, true)}
              />
            )}
          </Box>
        )}
      </Box>
    )
  }

  // A list's rows, each group drawn once, where its first question falls.
  const laidOut = (list: readonly Question[]) => {
    const drawn = new Set<string>()

    return list.flatMap(one => {
      if (one.group === undefined) {
        return [row(one)]
      }

      if (drawn.has(one.group)) {
        return []
      }

      drawn.add(one.group)

      return [container(one.group)]
    })
  }

  const section = (priority: Priority) => {
    const inTier = waiting.filter(one => priorityOf(one) === priority)

    if (inTier.length === 0) {
      return null
    }

    const isShown = isTierOpen(priority)
    const fresh = inTier.filter(one => !looked.includes(one.id)).length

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
        {isShown && laidOut(inTier)}
      </Box>
    )
  }

  // One line per subagent for what it decided alone, closed until asked for.
  const roll = (agentId: string) => {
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
            {theirs.map(row)}
          </Box>
        )}
      </Box>
    )
  }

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

  // As a widget: the headline and the counts, and nothing to press.
  if (e.props.placement === 'widget') {
    return (
      <Box flexDirection="column" paddingX={1}>
        <Text size={z()} color={headlineColor} weight="semibold">
          {headline}
        </Text>
        <Text dimColor size={z('footnote')}>
          {HEADING}: {blocking} blocking · {pending} waiting ·{' '}
          {assumed.length} moved on
        </Text>
      </Box>
    )
  }

  // The top of the pane, the same whatever the queue holds.
  const header = (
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
  const serverBoxes = await drawServerBoxes($, e)
  const settings = isOpenSettings && (await drawSettings($, e, `${columns} columns (${width} layout)`))

  // The three counts, always there, at nought too: tiles where there is
  // room for them, one line where there is not.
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
  const counters =
    width === 'narrow' ? (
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

  const heading = (text: string) => <Text size={z()} weight="semibold">{text}</Text>

  const main = (
    <Box key="main" flexDirection="column" gap={1}>
      {hero !== undefined && card(hero, true)}
      {blockers.length > 0 && (
        <Box key="blockers" flexDirection="column" paddingTop={sectionGap}>
          {heading(hero !== undefined && isBlocker(hero) ? 'Also blocking work' : 'Blocking work')}
          {laidOut(blockers)}
        </Box>
      )}
      {waiting.length > 0 && (
        <Box key="next" flexDirection="column" paddingTop={sectionGap}>
          {heading('Up next')}
          {PRIORITIES.map(section)}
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
          {isTodoShown && todo.map(row)}
        </Box>
      )}
    </Box>
  )

  // What Claude went ahead on: one line until it is opened.
  // Closed while questions wait above it; open when it is all there is.
  const isMovedShown = byHand.moved ?? unanswered.length === 0
  const movedOn = assumed.length > 0 && (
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
            onPress={clearAssumed}
          />
        )}
      </Box>
      {isMovedShown && mine.map(row)}
      {isMovedShown && agents.map(roll)}
    </Box>
  )

  // What the person set aside: one line until it is opened.
  const isDeferredShown = byHand.deferred ?? false
  const setAside = deferred.length > 0 && (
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
      {isDeferredShown && deferred.map(row)}
    </Box>
  )

  // What was decided, newest first: what the pane holds when the queue is
  // short, so that it is a record and never an empty box.
  const shown = past.slice(0, width === 'narrow' ? 3 : width === 'medium' ? 5 : 8)
  const recent = (
    <Box key="history" flexDirection="column" paddingTop={sectionGap}>
      <Box flexDirection="row" justifyContent="space-between">
        {heading('Recent decisions')}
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
          <Text color={one.kind === 'answered' ? 'success' : 'inactive'}>
            {one.kind === 'answered' ? '✓' : one.kind === 'assumed' ? '→' : '·'}
          </Text>{' '}
          {one.text} <Text dimColor>{one.outcome}</Text>{' '}
          <Text dimColor>· {ago(clock - one.at)} · {clockOf(one.at, clock)}</Text>
        </Text>
      ))}
    </Box>
  )

  const footer = (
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

  const undelivered = failure !== '' && (
    <Text key="undelivered" color="error" size={z('footnote')}>
      Not delivered, and put back: {failure}
    </Text>
  )

  // Wide: the questions on the left, the record on the right.
  if (width === 'wide' && all.length > 0) {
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
      {all.length > 0 && main}
      {movedOn}
      {setAside}
      {recent}
      {footer}
    </Box>
  )
}
