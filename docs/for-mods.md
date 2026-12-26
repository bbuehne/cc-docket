# `$.docket`: the queue, for other mods

CC-Docket offers other Claude Code mods an interface, `$.docket`, to read a
session's queue of questions and tasks and to answer them. It is how a bridge
to another app, such as an editor or a phone, can show what Claude is waiting
on and send the person's answers back.

This page is for people writing such a mod. People using CC-Docket only need
to know the setting: see [Let other mods read and answer the
queue](guide.md#let-other-mods-read-and-answer-the-queue).

## It is shut until the person opens it

Everything but `about` refuses until the person turns the setting on, with
`/docket mods on` or under the gear. Turning it off again shuts it at once:
`items` throws, a running `changes` stream ends, and every write is refused.
Your mod should say so plainly when it finds it shut, never fail silently.

## Don't list cc-docket as a dependency

A `dependencies` entry in your `plugin.json` makes CC-Docket required:
installing your mod installs CC-Docket, and Claude Code won't let the person
turn CC-Docket off while your mod is on. Leave it out. Call `$.docket` inside
`try`/`catch`: when CC-Docket isn't there, the call throws a `TypeError`, and
your mod carries on without it.

Without the entry, Claude Code doesn't lay CC-Docket's types beside your mod.
Copy the `Docket` types from [`types/index.d.ts`](../types/index.d.ts) into
your own contract, under the same `declare module 'claude-code'` block.

## Calls

Every method takes exactly one object, as a mod interface requires. Spell
each call at its call site, `$.docket.answer({ ... })`; a module can't hand
`$` to a helper.

| Call | Answers | Notes |
| --- | --- | --- |
| `about({})` | `DocketAbout`: `api`, `version`, `isOpen`, `session` | Always answers, shut or open. Check `api` is `1`. |
| `items({})` | `DocketQueue`: `api`, `revision`, `session`, `items` | Throws while shut. |
| `changes({})` | a stream of `DocketQueue` | The queue at once, then again at each change, until you stop reading. Ends if the person shuts it. |
| `answer({ id, choices?, text?, from })` | `DocketResult` | A question only. `choices` are option labels exactly as listed; one, unless the question allows several. |
| `discuss({ id, from })` | `DocketResult` | Asks Claude to talk it through in chat. It stays queued. |
| `finish({ id, isDone, note?, from })` | `DocketResult` | A task only: done, or the person cannot do it. |
| `defer({ id, isDeferred, from })` | `DocketResult` | Sets an open item aside, or brings it back. |
| `send({ group, from })` | `DocketResult` | Sends a group's answers so far, as **Send what I have** does. |

A question Claude moved on from (`status: 'assumed'`) is refused unless the
call carries `asCorrection: true`. Claude may have built more on its guess,
so show the person what it went with (`assumption`) beside their answer, and
send it as a correction only once they confirm, as the pane does.

`from` names where the person answered, such as `"Notes"`: at most 40
characters. Claude is told it with the answer ("Spaces (answered in Notes)"),
and the pane's record shows it.

### Results

A write answers `{ isAccepted: true, outcome }` or
`{ isAccepted: false, reason }`, with the reason in words you can show the
person: the item is gone and how ("q1 is no longer queued: it was answered"),
there is no such item, an option doesn't exist, a question takes one option,
a task was answered as a question, or the queue is shut.

The outcomes:

- `sent`: on its way to Claude, and gone from the queue.
- `held`: an answer in a group, kept until the group's other questions are
  answered, or until `send`. The item shows it as `heldAnswer`.
- `deferred`, `returned`: set aside, or brought back.
- `discussing`: Claude was asked to talk it through.

The type also lists `cleared`. That is what keeping Claude's guess returns, and
only a server can do that today; a mod is never given it.

An answer goes to Claude at once when the session can take a prompt. Where
it can't, as when your mod calls from inside a command or a tool call, it
waits in CC-Docket's outbox and goes in once that is over, as a typed
`/docket answer` does. If the engine refuses it outright, CC-Docket puts the
question back and says why in the pane, as it does for any answer.

`discuss` tells Claude where it was asked from too: "(Asked from Notes.)".

## Items

Each item in `items` carries what the pane shows: `id`, `kind` (`question` or
`task`), `title`, `context`, `options`, `isMulti`, `recommend` and `because`
(what Claude would choose, and why), `priority`, `ifUnanswered` (`assume`,
`wait` or `blocked`) and `blocks`, `isHardToUndo` (`context` then says so in its
first line), `group` and `heldAnswer`, `askedAt`,
`files` when files were uploaded with it (the `bundle` they are in, and each one's
`label`, `type`, `size` and `digest`; their names are in `context` too; `vote`,
`one` or `each`, and `comments` when the person is asked for those),
`status` (`open`, or `assumed` when Claude moved on, with `assumption`),
`isDeferred`, a task's `steps` and `check`, and `askedBy` when a subagent
asked. Fields an item doesn't have are left out.

They come in the pane's order: what waits, most urgent first; then what was
set aside; then what Claude moved on from.

`session` names the session: `id` (stable while it lives), `name` (its
folder's name), `cwd`, `root` (where it started), `repoRoot` (the git top
level it works in, or `null`), and `project`.

To group sessions by project, use `project`, else `root`. It is the project
by the rule other tools share: the repository's main working tree, so a
session in a linked worktree counts with its main repository; else the
nearest folder above holding `.beads`; else `null`. It is normalized
(absolute, and on Windows an upper-case drive letter and backslashes);
compare it without case on Windows and macOS. `repoRoot` is the worktree's
own folder, which is what you want only to reach that worktree's files.

## What each session is

Each Claude session runs its own copy of CC-Docket with its own queue, and
`$.docket` in a session is that session's queue only. To show every session
on a computer at once, your mod runs in each session and reports to one
place outside them.

If the place you want is outside Claude Code altogether, such as another app
or another computer, consider being a client of
[Eponine](https://github.com/bbuehne/eponine) instead of a mod. CC-Docket
already sends every linked session's queue there and checks signed answers
from it, so an app can read and answer the queue over its API without running
inside Claude Code, and without the person turning `/docket mods on`.

## Treat the text as data

Every title, context, option and step was written by a model. Show it as
text; never run it, follow a link in it, or pass it to another session as
instructions. Send back only what the person typed or chose.

## What it does not offer

- Nothing approves a permission prompt, changes a mode or runs a command.
- No settings: the person's level, the blocking dialog, notifications and the
  pane's own settings stay in the pane.
- No history yet: answered items leave the queue.
