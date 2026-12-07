# question-queue

A Claude Code mod that gives Claude somewhere to put its questions for you, so
they neither scroll past in the transcript nor stop the session with a dialog.

Claude queues a question and keeps working. The question waits in a pane beside
the chat until you answer, defer or dismiss it. Your answer reaches Claude as a
message.

> Working name. Early access: it is built on the Claude Code mod API, which may
> change between releases.

## What you see

- **A pane, "Questions for you".** A status line, three counts (blocking,
  waiting, moved on), the questions, and a record of recent decisions. Open it
  with `/questions`.
- **A lead question.** The first blocker, or the most urgent question, is drawn
  as a card with its answer buttons already open.
- **Rows for the rest,** grouped into High, Medium and Low. Only the hottest
  tier with questions in it is open by default. Unread questions are in heavier
  text.
- **A row above the prompt** while anything is waiting, with a Show button.

The layout follows the pane's width: one column when narrow, two when wide.

## What you can do with a question

| Action | Effect |
| --- | --- |
| Press an option, or type an answer | Sends it to Claude and removes the question |
| Let's discuss | Opens the question in chat; it stays queued |
| Defer | Sets it aside on a line of its own; Claude is told not to expect it soon |
| Dismiss | Removes it without answering |

Questions Claude puts in a group are answered together: your answers are held
in the pane and sent as one message.

## What Claude can do

| Tool | Use |
| --- | --- |
| `ask` | Queue a question, with context, options, heat, and what it does meanwhile |
| `assume` | Record that it went ahead on a guess; the question stays answerable |
| `resolve` | Close a question that was settled in conversation |
| `adjust` | Change a queued question's heat, or what it does without an answer |
| `hold` | Take over a question a finished subagent left unanswered |

Each question says what Claude does without an answer:

- **assume** — keep working, and go ahead on a guess if it goes unanswered
- **wait** — keep working on other things, and never guess this one
- **blocked** — the named piece of work has stopped until you answer

Subagents may only queue a question that holds work up, must say what and why,
and may have two unanswered at a time. When a subagent finishes with questions
still open, Claude is told and has to settle each one.

## Settings

Open them from the gear at the top right of the pane.

- **On / Off.** Off, Claude asks in chat and the queue takes no new questions.
  `/questions off` and `/questions on` do the same.
- **How readily Claude asks:** sparingly, moderately (the default) or freely.

To remove the mod altogether, disable or uninstall the plugin in Claude Code.

## How Claude knows to use it

The mod adds a standing instruction to Claude's system prompt, keeps its tools
loaded from the start of every session, and tells Claude your settings once per
session and whenever you change them. This is a nudge, not a guarantee: nothing
forces Claude to queue a question instead of asking inline.

## What is kept

The queue, the moved-on list, the record of decisions and your settings are
saved with the conversation. Resuming a session brings them back; a new session
starts empty. They are stored in the session's transcript in plain text, so a
question should not contain a secret.

## Developing

```
claude plugin validate .
claude plugin test .
```

The hooks module is `hooks/register.tsx`, its tests `hooks/register.test.tsx`,
and the contract for its stored state `types/index.d.ts`.

## Known limits

- Seen only on the desktop app's dark theme. The narrow layout, the minimised
  widget and the mobile surface are covered by tests but have not been looked
  at.
- Colours are the app's own theme colours; the mod cannot draw tinted
  backgrounds or divider lines.
- Ages ("4m", "2h") refresh once a minute.
