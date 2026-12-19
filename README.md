<p align="center"><img src=".claude-plugin/icon.png" alt="" width="112"></p>

<h1 align="center">CC-Docket</h1>

<p align="center"><b>Claude's questions wait for you. Claude doesn't.</b></p>

I kept starting a long Claude Code task, walking away, and coming back to one
of two things. Either Claude had stopped a few minutes in to ask something
small, Postgres or SQLite, say, and had been sitting idle ever since. Or it had
asked in passing, carried on, and the question was now screens up where I was
never going to see it.

CC-Docket is a mod for Claude Code that gives those questions somewhere to
live. Claude puts a question in a pane beside the chat and gets on with the
job. You answer when you're back. If it couldn't wait for you, it says what it
guessed, and you can overrule it.

It works in a terminal and in the desktop app: the pane sits beside the chat
in both. It also works when you can't see the pane. Connect to a session from
another machine, a browser or your phone and one typed command, `/docket`,
lists what's waiting and lets you answer it.

[![A Claude Code session with the CC-Docket pane beside the chat. Questions arrive in the pane while Claude keeps working, one is answered with a tick and a press, a note is typed beside an option, and Claude's own decisions are listed for review.](docs/images/walkthrough.gif)](https://youtu.be/IQryqBPfQo0)

*A few seconds of it in use. Click for the
[90-second walkthrough on YouTube](https://youtu.be/IQryqBPfQo0): I say I'm stepping away,
four questions queue while Claude keeps working, I answer one, and at the end
I overrule one of the four decisions it made without me.*

## Is this for you?

You'll get the most from it if you:

- give Claude tasks long enough to walk away from;
- run more than one session and can't watch them all;
- use subagents, which have their own questions and nobody to ask;
- check on a session from somewhere else, through Remote Control, where a
  mod's pane isn't drawn. `/docket` does everything by typing.

If your sessions are short and you're always watching, you won't miss it.

## Install

Mods need Claude Code 2.1.287 or later in a terminal, and 2.1.286 or later in
the desktop app.

From a shell, two commands: the first adds this repository as a place to
install from, the second installs the plugin.

```
claude plugin marketplace add bbuehne/cc-docket
claude plugin install cc-docket@cc-docket
```

Or in a Claude Code session in a terminal, type:

```
/plugin install cc-docket --marketplace bbuehne/cc-docket
```

Answer `y` to add the marketplace, then pick a scope. The user scope loads it
in every session.

In the desktop app, where `/plugin` doesn't run: click **+** beside the prompt
box, then **Plugins**, **Add marketplace** with `bbuehne/cc-docket`, then
**Add plugin**.

Then start a new session. There's nothing to configure. A session that was
already open gets the tools at once and is told how to use them with your next
prompt, but a new one is the better test.

To update or remove it, see [Updating and removing](docs/updating.md). To
see whether you're behind, `/docket version` says what you're running and
links to the [latest release](https://github.com/bbuehne/cc-docket/releases). If
you'd rather have Claude install it, point it at
[For Claude](docs/for-claude.md).

## Your first five minutes

1. Start a new session and give Claude a job with a few things left
   undecided. Say which ones, and that it should check with you on anything
   that matters.
2. The pane opens beside the chat when Claude queues its first question.
   Claude keeps working.
3. Press an option, or type your own answer and press Enter. The answer
   reaches Claude in the turn it is already in.
4. Leave one alone. When Claude goes ahead without you, that question moves
   to **moved on** with what it chose. Answer it then and Claude brings its
   work into line.
5. Type `/docket`. That is the whole queue as text, and it works from a
   phone or a browser where the pane isn't drawn.

The [walkthroughs](docs/walkthroughs.md) take nine situations from start to
finish.

## What it does

### Claude stops waiting on you

A question goes in the pane and Claude moves to the next thing it can do. It
tells the pane what it will do in the meantime, one of three things:

| Claude says | Meaning |
| --- | --- |
| I'll guess if I have to | It keeps working and uses its best judgement if you don't answer |
| I'll work around this | It keeps working on other things and will not guess this one |
| This has stopped me | A named piece of work is on hold until you answer |

So a question about tab width never holds anything up, and a question about
dropping a table always does. A question can carry context, up to six
options, a priority, and what Claude would pick and why, so you can leave it
alone and know what happens.

It catches Claude Code's own blocking dialog too. If you haven't typed or
pressed anything for two minutes, that question is queued instead and Claude
carries on.

### You see what it decided without you

When Claude goes ahead on a guess, the question doesn't disappear. It moves to
a list headed "moved on", with what Claude chose. Answer it later and Claude
is told what it assumed and asked to bring its work into line.

You come back to a short list of decisions made in your absence, not to a diff
you have to reverse-engineer them from.

### One command tells you what's open

```
> /docket

CC-Docket: 1 blocking · 2 waiting · 1 moved on
- q3 · Blocked · Drop the legacy_users table?
- q2 · High · Which database?
- q1 · Low · Tabs or spaces in the config file?
Moved on, still answerable: q4
```

Everything in the pane can be typed: `/docket next`, `/docket answer 2`,
`/docket defer`. Attach to a session from the desktop app, a browser or your
phone and you get the conversation but none of the pane, so `/docket` is how
CC-Docket works there.

### And three smaller things

- **Things only you can do.** Merging a pull request, putting a credential
  where it belongs, approving something in a console. Claude lists these
  below the questions, with the steps written out, and you can take them all
  at once or one step at a time.
- **Your other sessions.** Each pane says which of your other sessions on the
  same computer have something waiting, by folder.
- **Subagents.** A helper Claude starts can't wait for you, so it usually
  guesses. Here it can put a question in your queue, under limits that keep
  it from flooding it.

### Two connections, off until you want them

- **Answer from somewhere else.** Run your own CC-Docket server,
  [docket-server](https://github.com/bbuehne/docket-server), and every session can send its queue there, to be
  answered from a page on your phone or another app. Sign in with
  `/docket server connect https://your-server`: you approve a code on the
  server, and the key goes to Claude Code's secure storage, never the chat.
  `/docket server off here` keeps one project's questions off it.
- **Let another mod in.** With `/docket mods on`, a mod you trust, such as a
  bridge to another app, can read the queue and answer it. Mod authors: see
  [For mods](docs/for-mods.md).

Both are off by default. Without them, CC-Docket makes no network calls.

The [guide](docs/guide.md) covers every part of the pane, every command and
every setting, including text size.

## What it did on a clean test

A fresh session got one prompt: build a small API for tracking books I've
read, with the database, the framework, how ratings should work and whether it
needed login all undecided. It didn't mention CC-Docket.

In the first minute it queued four questions, one for each. Then it built the
thing on its own guesses, wrote 33 passing tests, and finished by listing
those four guesses in the pane for me to overrule.

One fair caveat: the prompt said "check with me on anything that matters", which
is an invitation. See [What to expect](#what-to-expect).

## What to expect

These are the limits that bear on whether to install it. The
[full list](docs/limits.md) has the rest.

- **It asks Claude; it can't make it.** The mod adds an instruction to Claude's
  system prompt and keeps its tools loaded. Claude still chooses. It will
  sometimes ask you inline, particularly for a single question when you're
  plainly there. Two nudges catch the worst of it: one when a long turn ends
  on a question nobody queued, and one when Claude has raised the same point
  in three replies running.
- **A session already running is told late.** A conversation's system prompt
  is fixed once it starts, so one that was open when you installed or updated
  doesn't have the current instruction in it. CC-Docket sends it as a note
  with your next prompt there. That works, but a note mid-conversation carries
  less weight than the same words at the start, so a fresh session uses the
  docket more reliably than a long-running one.
- **The count across sessions covers one computer.** Each pane and `/docket`
  says which of your other sessions have questions waiting, by folder, with
  how many are blocking. That is sessions running on the same machine only.
  A session on your laptop does not know about one on your desktop, and a
  session you opened on a server over SSH keeps its count there. Reaching
  across machines is on the [road map](docs/roadmap.md), with reasons it isn't done.
- **Mods are new.** They arrived in Claude Code 2.1.287, and the interface this
  is written against is still marked as subject to change.
- **It's been looked at on a dark theme,** in the desktop app and in a
  terminal. A light theme and the VS Code panel haven't been tried.
- **Only a question that stops Claude notifies you,** and the rest wait
  quietly, on purpose. CC-Docket has no way to notify you itself: it asks
  Claude Code's notifier, the same one Claude uses. What I've seen: in
  Terminal on a Mac the notification appears. In Windows Terminal Claude Code
  reports it sent and nothing shows. In the Windows desktop app Claude Code
  holds it back as "user present", even with another window in front. A push
  to my phone has never arrived,
  from the mod or from Claude itself. So treat it as a request that may not
  reach you. `/docket notify test` shows what your setup does.
- **Catching the dialog can cost you a phone alert.** Claude Code pushes
  "needs your input" to your phone when its own question dialog opens, and
  that push does reach mine. A caught dialog never opens, so that push isn't
  sent, and CC-Docket's request goes out in its place. If you rely on your
  phone and `/docket notify test` doesn't reach it, set `/docket dialog never`:
  Claude's dialog will stop the session and ping you as before, and the queue
  still takes everything else.
- **Some sessions can't load it.** WSL sessions in the desktop app don't load
  plugins at all, and an SSH session only has the mods installed on that
  machine. An organisation can also limit which mods load.

## Privacy and safety

Mods aren't sandboxed. Anthropic's documentation says so: a mod runs with your
permissions. Here is what this one does:

- **Unless you connect a server, it makes no network calls of its own.** It
  starts no programs, and it installs nothing else: the one outside code it
  carries, two audited cryptography libraries used only to check signed
  answers from a server, is in its own folder. Questions and answers are part
  of your conversation with Claude, like everything else in it. The server
  link, below, is the one exception, and it's off until you set it up.
- **It keeps one small record outside the conversation.** So that your
  sessions can count each other's questions, each one with something waiting
  writes its folder's name and two numbers to the plugin store Claude Code
  keeps for this mod, a file in your Claude Code configuration folder. No
  question's text goes there unless you turn that on. The entry is removed
  when nothing is waiting or the session ends. The text size you choose is
  kept there too, and, if you use a server, the public keys of the devices
  you trust to answer, the fingerprints of any you turned away, and the
  folder paths of any projects you leave out of it. It reads and writes no other file.
- **Other mods answer your questions only if you let them.** CC-Docket
  offers other mods, such as a bridge to another app, a way to read the queue
  and answer it. It is off until you turn it on with `/docket mods on`, and
  what that mod then does with your questions is up to it. Even while it is
  off, a mod you install can read what CC-Docket keeps while it runs, your
  questions included, as Claude Code lets any mod read another's. Install
  only mods you trust.
- **With a server of your own, your questions leave the computer.** If you
  set up a CC-Docket server and turn it on with `/docket server on`, every
  session sends its questions and tasks to that server, in full, so you can
  answer them elsewhere. It is off until you set an address and a key and turn
  it on. With it off, CC-Docket makes no network calls. Signing in with
  `/docket server connect` runs one program, Claude Code's own `claude plugin
  configure`, to store the key, and on a Mac the link asks the system for the
  computer's name (`scutil`, then `hostname`).
- **It calls one of Claude Code's tools: the notifier.** When a question has
  stopped Claude and you're away, the first 190 characters of the question go
  to Claude Code's notification, which Claude Code may push to your phone.
  Turn that off with `/docket notify never`.
- **You can check that without running it.** `claude plugin validate` on a
  copy of this repository lists every event the mod hooks and every call it
  makes. The list is short.
- **It does step into one tool call:** Claude's question dialog, to queue it
  instead. It refuses the call; it never approves one.
- **The queue is stored in the session's transcript, in plain text.** Don't
  let a question carry a secret.
- **An answer isn't permission.** It reaches Claude as a message from the
  plugin, not as words you typed and not as consent. Claude Code's own
  permission prompts apply to whatever happens next.
- **A question is treated as untrusted text.** Claude or a subagent wrote it,
  possibly after reading something hostile. Each one is cut to length, stripped
  of line breaks and quotation marks, and placed after your answer in the
  message, so it can't pass itself off as the answer.

More in [How it works](docs/how-it-works.md#security).

## Turning it off

`/docket off` stops new questions for the session. To disable or remove the
mod, see [Updating and removing](docs/updating.md).

## The rest of the documentation

- [Walkthroughs](docs/walkthroughs.md). Nine situations from start to
  finish: leaving a task running, coming back to decisions, answering from a
  phone, a subagent's question, and more.
- [Guide](docs/guide.md). Every part of the pane, every command and every
  setting, at length.
- [What to expect, in full](docs/limits.md). Every limit I know of.
- [Updating and removing](docs/updating.md)
- [Road map](docs/roadmap.md). Eight things it could do and doesn't, why
  not, and what could go wrong with each. The place to start if you want one.
- [How it works](docs/how-it-works.md). The tools Claude is given, what's
  stored, and the security model.
- [For Claude](docs/for-claude.md). What to do when someone asks Claude to
  install or explain this.
- [Developing](docs/developing.md). The code's layout, its tests, and the
  things worth knowing before changing it.
- [For mods](docs/for-mods.md). The interface other mods use to read the
  queue and answer it, once you allow it.
- [Changelog](CHANGELOG.md)

## Why "docket"

A docket is a court's list of the matters waiting to be heard. Each one stays
on it until somebody deals with it.

## Licence

[MIT](LICENSE). Built with Claude Code, which ended up as the first user of
its own question queue.
