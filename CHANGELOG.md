# Changelog

## Unreleased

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
