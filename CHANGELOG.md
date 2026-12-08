# Changelog

## Unreleased

- A text size setting: normal, large or largest, for the pane and the row
  above the prompt. Under the gear, or `/docket text large`. It is kept for
  every session on the computer. Buttons and the typing box keep the app's
  own size, and a terminal has one size of its own.
- Fixed: in a task's list of steps, a step longer than the pane was cut off
  at one line with no way to read the rest. Press a step's words and it is
  drawn whole beneath, one step at a time; press again to fold it.

## 0.4.0

- Things only you can do. Claude queues what it needs done outside the
  session, such as merging a pull request, with a new `task` tool. They are
  listed under "For you to do", below the questions, in a section that folds
  away. Questions come first everywhere, since they are quicker to deal with. A task ends with Done (and a note, if you like) or "Can't do this";
  Claude checks a finished one where it said it could.
- A setting, "Take me through a task", and `/docket tasks all`, `steps` or
  `summary`: every step as a list to tick, one step at a time with "I'm stuck
  on this step", or the steps folded away.
- Commands: `/docket done`, `cant`, `step`, `steps` and `stuck`.
- Claude is told never to ask for a secret's value, in a task or a question.
- A conversation that was open when the mod was installed or updated is now
  sent the current instructions with its next prompt, once. Before, it kept
  whatever its system prompt had, or nothing.
- The instruction says more plainly what the docket is for: anything that
  waits on you, when it first comes up, whether or not it blocks the work in
  hand, and never as a list at the foot of a reply.
- Claude is told at once when a reply ends with a list addressed to you
  ("Still yours", "Waiting on you") and nothing was queued.

## 0.3.0

- A count across sessions. The pane, the row above the prompt and `/docket`
  say which of your other running sessions have questions waiting, by folder,
  and how many are blocking. Each session publishes its folder name and two
  counts to the plugin store Claude Code keeps, and removes them when nothing
  waits or it ends. It covers the sessions on one computer; the README's new
  road map says what reaching across machines would take.
- A setting, "Tell my other sessions", and `/docket share counts` or `text`,
  for whether the first question's text is published too. It is not by
  default.
- The README no longer says the mod writes no files: that store is one.
- Claude is told when it has raised the same list item or question in three
  replies running without queueing it: once for each such line, and not at
  the "sparingly" level.
- Between releases, code run from the folder reports its version with `-dev`.
- The README has a road map.

## 0.2.6

- Within a priority, a question Claude will not guess ("Waiting on you") is
  now listed before those it may, in the pane, the row above the prompt and
  `/docket`. A question that has stopped Claude is still above everything.
- The README says how to update.

## 0.2.5

- Removed `/docket notify test client`. It was added in 0.2.4 to compare a
  second notifier, and the comparison is done: from a terminal that notifier
  only rings the terminal's bell, and from the desktop app it reports no
  surface to notify on. CC-Docket keeps the route it had.
- Documented: in the Windows desktop app, Claude Code holds the notification
  back as "user present" even with another window in front.
- `/docket version` says which version a session has loaded, which can be
  older than what is installed until the session is reloaded. The same number
  is at the foot of `/docket help` and of the settings panel.

## 0.2.4

- A question's urgency is now called its priority everywhere. The `ask` and
  `adjust` tools take `priority` where they took `heat`, so Claude says
  "high priority", not "high heat". Questions queued by an earlier version are
  read as before.
- A notification is also requested when Claude changes a waiting question to
  "this has stopped me", not only when it queues one that way.
- `/docket notify test client` sends the test through the engine's notifier
  for mods instead of Claude Code's notification tool, to compare where each
  arrives. Nothing else uses that route yet.
- New documentation: a page of walkthroughs, and a section of the guide on
  questions from subagents.
- A new icon: question slips on a docket rail.

## 0.2.3

- The `/docket` commands say "just now", not "now ago".
- When the dialog is caught because the setting is "always", Claude is told
  that, not that you were away.
- Setting names keep their capitals inside a sentence.
- Documented: the notification has been seen to appear in Terminal on macOS,
  not in Windows Terminal, and not on a phone; and catching the dialog
  replaces Claude Code's own "needs your input" push, which can leave a phone
  silent. `/docket dialog never` keeps that push.

## 0.2.2

- A question that has stopped Claude, or a dialog that was caught, sends one
  request to Claude Code's notifier when you have been quiet for two minutes.
  Delivery is Claude Code's: it has been seen to report the notification sent
  without one arriving. `/docket notify test` tries one, `/docket notify`
  shows Claude Code's reply to the last, and `/docket notify never`, or the
  setting on the pane, turns it off.

## 0.2.1

- Fixed: an answer typed as a `/docket` command was refused by the engine, put
  back in the queue, and reached Claude only as the command's printed reply.
  It is now sent once the command's turn is over. Answers pressed in the pane
  were not affected.
- When an answer is put back, the reason stays on the pane and at the top of
  `/docket` until an answer goes through.
- The list `/docket` prints no longer runs its closing lines into the last
  question.
- The `/docket` commands have been used from the phone app.

## 0.2.0

- A question can say what Claude would pick, and why. The pane and `/docket`
  show it before you answer, and it is what `assume` records by default.
- Claude's blocking question dialog is queued instead of shown when you have
  been quiet for two minutes. A setting makes that always or never.
- After a compaction Claude is told again which open questions it must not
  guess.
- Claude is told once when a long turn ends on a question it did not queue.
- `/docket` text commands: list the questions, show them one at a time, and
  answer, defer, dismiss or discuss them by typing. One command says what
  Claude is waiting on, without scrolling for it, and the commands are how
  CC-Docket works on clients that show none of a mod's interface.
- Bare `/docket` lists the questions as well as opening the pane.
- Claude is told that not every client shows the pane, and to say what it has
  queued in its reply.
- When an answer cannot be delivered, the notice gives the reason.

## 0.1.0

First release.

- Five tools for Claude: `ask`, `assume`, `resolve`, `adjust`, `hold`.
- A pane with a lead question, tiered rows, groups, moved-on and deferred
  lines, and a record of recent decisions. Its layout follows its width.
- A row above the prompt while anything is waiting.
- Three ways for Claude to wait on a question: assume, wait, blocked.
- Limits on what subagents may queue, and a sweep of what a finished subagent
  left unanswered.
- A standing instruction, a queueing level, and an on/off switch.
- State kept with the conversation.
