<img src=".claude-plugin/icon.png" alt="" width="96" align="right">

# CC-Docket

A docket for the questions Claude has for you.

During a long Claude Code session, Claude's questions either scroll past in the
transcript while you are away, or stop everything with a dialog until you
answer. CC-Docket gives them a third place to go. Claude queues a question and
keeps working. The question waits in a pane beside the chat until you answer,
defer or dismiss it, and your answer reaches Claude as a message.

![A Claude Code session building a small API. Claude is editing a file while the CC-Docket pane beside the chat shows one question blocking work, a group of two waiting, four decisions Claude made alone, and the answer just given.](docs/images/session.png)

*Claude carries on with the features it was told to build while a question it
must not guess waits in the pane.*

CC-Docket is a Claude Code mod. It is built on the mod API, which is in early
access and may change between Claude Code releases.

## Install

Needs Claude Code 2.1.275 or later.

In a Claude Code session in a terminal:

```
/plugin install cc-docket --marketplace bbuehne/cc-docket
```

Answer `y` to add the marketplace, then choose a scope. The user scope loads
CC-Docket in every session.

From a shell:

```
claude plugin install cc-docket --marketplace bbuehne/cc-docket
```

In the desktop app, where `/plugin` does not run: click **+** next to the
prompt box, then **Plugins**, **Add marketplace** with `bbuehne/cc-docket`,
then **Add plugin**.

## Use it

Once installed there is nothing to start. Claude has the tools from the first
prompt and is told to queue what it can keep working past.

- The pane opens beside the chat. Type `/docket` to bring it back.
- A row above the prompt shows what is waiting while the pane is closed.
- Press an option on a question, or type an answer, to send it to Claude.

[The guide](docs/guide.md) walks through the pane and everything you can do
with a question.

## Ask what is open

Type `/docket` and you get every question Claude is waiting on, in the order
they matter:

```
> /docket

CC-Docket: 1 blocking · 2 waiting · 1 moved on
- q3 · Blocked · Drop the legacy_users table?
- q2 · High · Which database?
- q1 · Low · Tabs or spaces in the config file?
Moved on, still answerable: q4
```

That is the question you would otherwise scroll back through a long transcript
to answer: what does Claude need from me? One line of typing, and nothing to
find.

Everything else can be typed too:

| Type | To |
| --- | --- |
| `/docket next` | Show the next question in full, with its options numbered |
| `/docket answer 2` | Answer it with option 2 |
| `/docket answer use Postgres` | Answer it in your own words |
| `/docket answer q3 2` | Answer a particular question |
| `/docket defer`, `dismiss`, `discuss` | Set it aside, drop it, or talk it through |
| `/docket help` | List every command |

This is also how CC-Docket works where a pane cannot be shown, such as a
terminal session you have connected to remotely from the desktop app or a
browser. The [guide](docs/guide.md#the-docket-commands) has the full list.

## What it does

- **Queues questions without pausing.** Each has context, optional answer
  buttons, and a heat that sorts it.
- **Says what Claude does meanwhile.** Carry on and guess if it goes
  unanswered, carry on but never guess, or stop that piece of work.
- **Shows what Claude decided without you.** A question Claude moved on from
  stays answerable, and answering it tells Claude to reconcile its work.
- **Collects answers that belong together.** A group's answers are held and
  sent as one message.
- **Keeps subagents in check.** They may only queue what holds work up, and
  what they leave unanswered is handed to Claude to settle.
- **Keeps a record.** Recent decisions are listed with what became of each.
- **Stays out of the way.** A queueing level, an off switch, and Defer.
- **Answers "what's open?" in one command.** `/docket` lists every question
  waiting, so you never scroll to find one.
- **Works without the pane.** Every action can be typed, so it works from a
  remote view that shows none of a mod's interface.

## Documentation

- [Guide](docs/guide.md): the pane, answering, groups, the `/docket`
  commands, settings.
- [How it works](docs/how-it-works.md): the tools Claude has, how it is told to
  use them, subagents, what is stored and where.
- [Developing](docs/developing.md): the layout of the code, running its tests,
  known limits.
- [Changelog](CHANGELOG.md)

## Licence

[MIT](LICENSE)
