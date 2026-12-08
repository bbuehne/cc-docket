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

It also works when you can't see the pane. Connect to a session from another
machine, a browser or your phone and one typed command, `/docket`, lists
what's waiting and lets you answer it.

![A Claude Code session building a small API. Claude is editing a file while the CC-Docket pane beside the chat shows one question blocking work, a group of two waiting, four decisions Claude made alone, and the answer just given.](docs/images/session.png)

*Claude is editing `store.py`. The pane on the right is holding one question it
won't guess at, two that can wait, and four decisions it already made alone.*

## Is this for you?

You'll get the most from it if you:

- give Claude tasks long enough to walk away from;
- run more than one session and can't watch them all;
- use subagents, which have their own questions and nobody to ask;
- check on a session from somewhere else, through Remote Control, where a
  mod's pane isn't drawn. `/docket` does everything by typing.

If your sessions are short and you're always watching, you won't miss it.

## What changes

### Claude stops waiting on you

A question goes in the pane and Claude moves to the next thing it can do. It
tells the pane what it will do in the meantime, one of three things:

| Claude says | Meaning |
| --- | --- |
| I'll guess if I have to | It keeps working and uses its best judgement if you don't answer |
| I'll work around this | It keeps working on other things and will not guess this one |
| This has stopped me | A named piece of work is on hold until you answer |

So a question about tab width never holds anything up, and a question about
dropping a table always does.

A question is more than a line and some buttons. Claude can give it:

| | |
| --- | --- |
| Context | A few lines you read when you open it |
| Options | Up to six answers, each a button; one or several may apply |
| Its own pick | What it would choose if it had to, and why, shown before you answer |
| Priority | High, medium or low, which orders the list |
| What it's holding up | The piece of work waiting on you |
| A group | Questions that have to be answered together |

If you can see that Claude would choose
SQLite because the schema is small, you can leave the question alone and know
what happens.

It catches the built-in dialog too. Claude Code has its own way of asking,
which stops the session until you answer. If you haven't typed or pressed
anything for two minutes, CC-Docket queues that question instead and Claude
carries on. If you're there, the dialog appears as usual. You can make it
always or never.

### You see what it decided without you

When Claude goes ahead on a guess, the question doesn't disappear. It moves to
a list headed "moved on", with what Claude chose. Answer it later and Claude is told what it assumed and asked to bring
its work into line.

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

That's the answer to "what does Claude need from me?" without scrolling back
through the transcript to find where each thing was asked. It works in a
two-hour session the same as a two-minute one.

## What it did on a clean test

A fresh session got one prompt: build a small API for tracking books I've
read. The prompt said the database, the framework, how ratings should work and
whether it needed login were all undecided. It didn't mention CC-Docket.

In the first minute it queued four questions, one for each. Then it built the
thing on its own guesses (FastAPI, a SQLite file, whole stars from 1 to 5, no
login), wrote 33 passing tests, and finished by listing those four guesses in
the pane for me to overrule.

One fair caveat: the prompt said "check with me on anything that matters", which
is an invitation. See [What to expect](#what-to-expect).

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

### Updating

In a Claude Code session in a terminal, type:

```
/plugin
```

There is no `/plugin update` command: `/plugin` alone opens the plugin
screen. Pick cc-docket there and choose to update it.
The session you did it in reloads its plugins by itself, so it's on the new
version straight away.

Or from a shell, two commands: the first fetches the list of what's
available, the second installs the new version.

```
claude plugin marketplace update cc-docket
claude plugin update cc-docket@cc-docket
```

Any other session that was already open keeps the version it loaded. Restart
it, or type `/reload-plugins` in it. `/docket version` says which one a
session is running, so you can tell whether the update has reached it.

Questions already queued are kept. They are stored with each conversation,
not with the plugin.

## Using the pane

The pane has the same layout whether it holds ten questions or none.

- **A status line.** How many questions are waiting. It turns red if something
  is blocking work.
- **Three counts.** Blocking, waiting, and moved on.
- **The question that matters most,** opened up as a card with its answer
  buttons showing. That's the first thing blocking work, or failing that the
  highest priority.
- **Everything else,** one line each, under High, Medium and Low. Only the top
  group with anything in it is open. Questions you haven't looked at are in
  heavier text.
- **Moved on** and **Deferred,** a line each until you open them.
- **Recent decisions.** What was asked and what became of it.

While anything is waiting there's also a row above the prompt box, with a
**Show** button, so you notice even when the pane is closed.

<img src="docs/images/answering.png" alt="The CC-Docket pane. The lead card is a blocked question with three answer buttons. Below it a second question is open, with three of its six options ticked and a button to send the three picks. Under that are a group of two questions, a line for four questions Claude moved on from, and the record of recent decisions." width="320" align="right">

### Answering

Click a line to open it.

| You do | What happens |
| --- | --- |
| Press an option | The answer goes to Claude and the question leaves the pane |
| Type and press Enter | The same, in your own words |
| Tick several, then **Send picks** | For questions where more than one applies |
| **Let's discuss** | Claude lays out the trade-offs in chat. The question stays put. |
| **Defer** | It moves to a "deferred" line. Claude is told not to expect it soon. |
| **Dismiss** | It's removed. Claude isn't told. |

You don't have to wait for Claude to finish what it's doing. An answer joins
the turn in progress.

### Questions that belong together

Sometimes one answer changes another, or Claude can't start until it has the
set: database, ORM and migration tool, say. Those arrive as a group. Your
answers are held in the pane and sent as one message when the last one is in.
**Send what I have** sends the ones you've done.

<br clear="right">

## Using `/docket`

Everything in the pane can be typed. This matters most when you can't see the
pane, but it's quicker than clicking even when you can.

| Type | To |
| --- | --- |
| `/docket` | List every open question |
| `/docket next` | Show the next one in full, options numbered |
| `/docket show q3` | Show a particular one |
| `/docket answer 2` | Answer the one on show with option 2 |
| `/docket answer 1,3` | Pick several |
| `/docket answer use Postgres` | Answer in your own words |
| `/docket answer q3 2` | Answer a particular one |
| `/docket defer` · `dismiss` · `discuss` | For the one on show, or name one |
| `/docket back q3` | Bring a deferred question back |
| `/docket send Data layer` | Send a group's answers so far |
| `/docket on` · `/docket off` | Switch the queue |
| `/docket dialog quiet` · `always` · `never` | When Claude's dialog is queued instead of shown |
| `/docket help` | The list above |

Leave the id out and a command applies to the question last shown, or the next
in the queue. After each answer the next question comes up, so you can clear a
queue with `/docket next` and a few `/docket answer` lines.

You can also just say it in chat: "q3: use Postgres". Claude acts on it and
closes the question.

### From somewhere else

If a session runs in a terminal and you attach to it from the desktop app or a
browser, you get the conversation but none of the pane. Slash commands do come
through, so `/docket` is how CC-Docket works there. Claude knows not every
client shows the pane, and says in its reply what it has queued.

## Settings

Click the gear at the top of the pane.

**On / Off.** Off, Claude asks in chat and nothing new is queued. What's
already there can still be answered.

**Catch Claude's blocking dialog.** When I've been quiet (the default),
always, or never. Also `/docket dialog quiet`, `always` or `never`.

**Text size.** Normal (the default), large or largest, for the pane and the
row above the prompt. It is one setting for every session on the computer,
not one per conversation. Buttons and the box you type in keep the size the
app gives them, and a terminal draws everything at its own one size. Also
`/docket text normal`, `large` or `largest`.

**Take me through a task.** All at once (the default), step by step, or
summary: how the steps of something only you can do are shown. Also
`/docket tasks all`, `steps` or `summary`.

**Tell my other sessions.** Counts only (the default), or the first question
too. Every session with something waiting tells your others its folder's name
and how many questions wait. Turn on the second and it adds the text of the
first one, so you can judge from where you are whether to go over. Also
`/docket share counts` or `text`.

**Notify me.** When Claude is stopped (the default), or never. A question that
has stopped Claude, or a dialog that was caught, sends one notification if
you've been quiet for two minutes. CC-Docket asks Claude Code's own notifier
to send it; whether it arrives is up to Claude Code and your setup (see
[What to expect](#what-to-expect)). Also `/docket notify blocked` or `never`,
and `/docket notify test` to try one.

**How readily Claude asks.**

| Level | Claude queues a question |
| --- | --- |
| Sparingly | Only when a wrong guess would cost real rework or can't be undone |
| Moderately | At a real fork in approach. It decides small things itself. The default. |
| Freely | Wherever it would otherwise guess what you want |

**Check for open questions.** Asks Claude to look over what it's doing and
queue anything it has been guessing at. Useful when you sit back down.

## Things only you can do

Some of what Claude waits on isn't a question. Merging a pull request, putting
a credential where it belongs, approving something in a console, plugging in a
device: there's nothing to answer, only something to do.

Claude queues these apart from its questions, under **For you to do**, each
with why it's needed and the steps written out. They sit below the questions:
a question takes a moment and a task takes you away for a while, so the quick
ones come first.

- **Done** tells Claude, with a note if you want to add one. If Claude said
  how it would check, it checks, and queues the task again if it isn't done.
- **Can't do this** tells Claude to find another way, or to say plainly that
  the work isn't done. A task has no Dismiss: ignoring it doesn't get it done.
- **I'm stuck on this step** asks Claude about the one step you're on.

How the steps are shown is a setting, because people differ. I like one step
at a time; the default is the whole list.

| Setting | A task shows |
| --- | --- |
| All at once | Every step, as a list you can tick. The default. |
| Step by step | One step, with "Done, next step" and "Back" |
| Summary | What's needed and why. The steps stay folded away until you ask |

By typing: `/docket done`, `/docket cant <why>`, `/docket step`,
`/docket stuck`, and `/docket tasks all`, `steps` or `summary` for the
setting.

Claude is told never to ask for the value of a password, key or token, in a
task or a question, because what you type is kept in the transcript. It should
ask you to put the secret where it belongs and say when that's done. If it
asks for one anyway, don't type it.

## Subagents

A subagent is a helper Claude starts for one piece of a job. It works
separately and reports back to Claude. It can't wait for you: if it needs an
answer it doesn't have, it can only guess, or finish and say it was held up.

With CC-Docket it has a third choice. It can put the question in your queue.

- **You answer it like any other question.** It's labelled with which agent
  asked and why it needs you. Your answer goes to Claude, which passes it on.
- **If the agent has already finished,** which is usual, the question stays.
  Claude either settles it, records what the agent guessed, or keeps it open
  and redoes that piece of work when you answer.
- **What the agent decided by itself** is listed under "moved on", beside your
  own session's, and you can overrule any of it.

To keep agents from flooding the queue, the mod only accepts a question that is
holding work up, with the work named and a reason the agent can't decide. Two
at a time each.

The [guide](docs/guide.md#questions-from-subagents) shows what each of these
looks like in the pane.

## How it differs from similar mods

CC-Docket isn't the only mod that puts Claude's questions in a pane. There are
several, and some do things this one doesn't. Others keep decisions across
sessions and repositories, attach pros and cons and a discussion thread to
each, or hold a list of tasks only you can do.

What this one does that I haven't found elsewhere:

- **It takes questions from subagents,** under limits, and makes Claude deal
  with whatever a finished subagent left open. Others refuse subagents.
- **It separates "don't guess this" from "this has stopped me".** Most have a
  single blocking flag.
- **The whole queue can be run by typing,** from a client that draws no pane.
- **An answer joins the turn in progress.** It doesn't wait for your next
  prompt.

And it does one job. No plan view, no pull-request status, no task tracker.

I've read the other projects' documentation, not installed them, so treat this
as a description of CC-Docket and not a verdict on anyone else's work.

## What to expect

- **It asks Claude; it can't make it.** The mod adds an instruction to Claude's
  system prompt and keeps its tools loaded. Claude still chooses. It will
  sometimes ask you inline, particularly for a single question when you're
  plainly there. Two nudges catch the worst of it: one when a long turn ends
  on a question nobody queued, and one when Claude has raised the same point
  in three replies running.
- **"This has stopped me" is Claude's word for it.** The pane shows it loudly.
  It can't check that Claude really had nothing else to do.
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
  across machines is on the [road map](#road-map), with reasons it isn't done.
- **It counts; it doesn't gather.** To answer a question in another session
  you still go to that session. A closed session isn't listed, and a change
  elsewhere can take up to a minute to show.
- **A task is only as good as its steps.** Claude writes the steps for
  something only you can do. Taken one at a time they have to stand alone,
  and Claude doesn't always manage that. "I'm stuck on this step" is there
  for when one doesn't.
- **"Quiet" is a guess.** Reading a long reply for three minutes looks the same
  as being away, so a dialog you'd have liked to see may be queued. It's in the
  pane, one click off.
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
- **A pane can't have everything.** No dividers, no tinted panels. It uses the
  app's own colours and is laid out with what a mod is given.

## Road map

Nothing here is promised. It is what I would look at next, and what stands in
the way of each.

### A count across machines

Today the count covers the sessions on one computer. I run sessions on three,
so I would like it to cover them all.

There is a way that needs no server of mine: Claude Code can pass a message
from one of your sessions to another, across machines, when Remote Control is
on. A session could send its counts to the others that way. I have confirmed
that one session can see the others and that a message does cross between
machines. I have not built it, because of what it costs:

- **It would disturb sessions that don't run CC-Docket.** A session with the
  mod can take the message silently. One without it, or on an older version,
  gets it as a message for Claude to read, which starts a turn. The mod can't
  tell which is which beforehand. The best design I have asks each session
  once, so every session without the mod still gets one stray message.
- **It needs Remote Control on at both ends.** A session without it can't be
  seen or reached.
- **Finding your sessions is fragile.** The only list a mod can get is text
  written for Claude to read, which may change without notice.
- **It is more traffic through Anthropic's servers.** Counts would travel the
  way Remote Control already does. No question's text would need to.
- **One part is untested:** that the mod on the receiving machine takes the
  message before Claude sees it.

If it is built, it will be a setting that is off until you turn it on. The
other route is a folder you keep synced between machines, which needs no
messages but has the mod writing files where you tell it to.

If you want this, say so in an issue, with how many machines and sessions you
run. That is what would move it up.

### Smaller things

- Updating from inside the desktop app, which I haven't found the steps for.
- A light theme and the VS Code panel, which haven't been looked at.

## Privacy and safety

Mods aren't sandboxed. Anthropic's documentation says so: a mod runs with your
permissions. Here is what this one does:

- **It makes no network calls of its own.** It starts no programs and has no
  dependencies. Questions and answers are part of your conversation with
  Claude, like everything else in it.
- **It keeps one small record outside the conversation.** So that your
  sessions can count each other's questions, each one with something waiting
  writes its folder's name and two numbers to the plugin store Claude Code
  keeps for this mod, a file in your Claude Code configuration folder. No
  question's text goes there unless you turn that on. The entry is removed
  when nothing is waiting or the session ends. The text size you choose is
  kept there too. It reads and writes no other file.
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

`/docket off` stops new questions for the session. To disable or remove it:

```
claude plugin disable cc-docket
claude plugin uninstall cc-docket
```

Without the mod there's no instruction and no tools, and Claude behaves as it
did before.

## The rest of the documentation

- [Walkthroughs](docs/walkthroughs.md). Nine situations from start to
  finish: leaving a task running, coming back to decisions, answering from a
  phone, a subagent's question, and more.
- [Guide](docs/guide.md). Every part of the pane and every command, at length.
- [How it works](docs/how-it-works.md). The tools Claude is given, what's
  stored, and the security model.
- [Developing](docs/developing.md). The code's layout, its tests, and the
  things worth knowing before changing it.
- [Changelog](CHANGELOG.md)

## Why "docket"

A docket is a court's list of the matters waiting to be heard. Each one stays
on it until somebody deals with it.

## Licence

[MIT](LICENSE). Built with Claude Code, which ended up as the first user of
its own question queue.
