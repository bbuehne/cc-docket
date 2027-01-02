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

It runs entirely on your computer, with nothing to set up and nothing sent
anywhere. If you'd like to answer from your phone instead, for every session
on every computer you use, you can link it to a server of your own:
[Eponine](#answer-from-your-phone-or-anywhere).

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
  mod's pane isn't drawn. `/docket` does everything by typing;
- want to answer from your phone, for sessions on several computers at once.
  That takes a server of your own, and is optional.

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
2. The pane is open beside the chat from the start, and the questions appear in
   it as Claude queues them. Claude keeps working. If you close the pane,
   `/docket` brings it back.
3. Press an option, or type your own answer and press Enter. The answer
   reaches Claude in the turn it is already in.
4. Leave one alone. When Claude goes ahead without you, that question moves
   to **moved on** with what it chose. Answer it then and Claude brings its
   work into line.
5. Type `/docket`. That is the whole queue as text, and it works from a
   phone or a browser where the pane isn't drawn.

The [walkthroughs](docs/walkthroughs.md) take eleven situations from start to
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
alone and know what happens. Claude also has to say whether the choice is hard
to undo. One that is gets marked, and never guessed.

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

The [guide](docs/guide.md) covers every part of the pane, every command and
every setting, including text size.

## Answer from your phone, or anywhere

Everything above works on one computer, with nothing to set up. If you want
more, CC-Docket can link to **Eponine**, a small server you run yourself.
Every session on every computer you link sends its queue there, and you
answer from wherever you are.

- **Your own server.** [Eponine](https://github.com/bbuehne/eponine)
  is a Python program you run
  with [uv](https://docs.astral.sh/uv/) or as a container, on a machine of
  yours. Your phone needs to reach it over https: Cloudflare Tunnel,
  Tailscale or a reverse proxy all work, and its
  [self-hosting guide](https://github.com/bbuehne/eponine/blob/main/docs/self-hosting.md)
  has a recipe for each.
- **Linking takes one command.** `/docket server connect https://your-server`
  shows a code; you approve it on the server's page, and the key goes to
  Claude Code's secure storage, never the chat. Then `/reload-plugins`.
- **Every session, one page.** The docket page, which Eponine serves, lists
  what's waiting in every linked session, with the same buttons as the pane. An
  iPhone app, now in testing, does the same and notifies you. An answer reaches
  Claude in the session that asked, marked with where you gave it.
- **The server can't put words in your mouth.** Each device you answer from
  signs its answers with a key of its own. When a new device is added, the
  pane shows its fingerprint and asks whether to trust it; you compare it
  with the one the device shows. After that, CC-Docket checks the signature on
  each signed answer, so the server can't change its words or make one up.
  An answer from the server's page, or from a current iPhone app, is also
  checked against the question Claude asked. What the server can still do is
  choose what your device shows you: the question you read there comes from it.
  Link only one you trust.
- **See or hear what a question is about.** Claude can attach files, such as three
  voices to choose from, and you can vote and comment on them on the server's
  page. That takes a server with a place for files.
- **Ask the people who decide.** Claude can propose a question for a project's
  stakeholders, such as a client. You send it from the server's page, their
  answers come to you, and Claude hears what you decide.
- **Let one session look at the others.** A session that coordinates several projects can
  see what waits for you in them, so it doesn't ask you again. You choose it, and the
  projects, on the server's page. It can't answer.
- **Leave a project out.** `/docket server off here` keeps one project's
  questions on the computer; `on here` brings it back.
- **Share a project.** Someone you give access to on your server can answer
  too. Their answers reach Claude with their name.

It's off until you link it, and without it CC-Docket makes no network calls.
It has been in daily use on one server, with sessions on Windows and a Mac.
The [guide](docs/guide.md#answering-from-elsewhere-eponine) has the details.

## Other mods

With `/docket mods on`, another mod you trust, such as a bridge to another
app, can read the queue and answer it. It's off by default. Mod authors: see
[For mods](docs/for-mods.md).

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
[full list](docs/limits.md) has the rest, and the detail behind each of these.

- **It asks Claude; it can't make it.** The mod adds an instruction to
  Claude's system prompt and keeps its tools loaded. Claude still chooses, and
  will sometimes ask you inline. If its reply ends on a question it hasn't queued,
  the mod holds the turn and tells it to. If you rely on the docket, add
  [a rule to your `CLAUDE.md`](docs/guide.md#getting-claude-to-use-the-docket) too.
- **A session already running is told late,** as a note with your next
  prompt. A fresh session uses the docket more reliably than a long-running
  one.
- **Without a server, the count of your other sessions covers one computer.**
  Eponine's page shows every session on every linked computer.
- **Notifications may not reach you.** Only a question that stops Claude
  asks for one, through Claude Code's own notifier, and whether it shows
  depends on your setup. `/docket notify test` shows what yours does.
- **Mods are new.** They arrived in Claude Code 2.1.287, and the interface
  this is written against is still marked as subject to change. Some sessions
  (WSL in the desktop app, an organisation's limits) can't load them.

## Privacy and safety

Mods aren't sandboxed. Anthropic's documentation says so: a mod runs with your
permissions. Here is what this one does.

### By default

- **It makes no network calls and starts no programs.** It installs nothing
  else: the one outside code it carries, two audited cryptography libraries
  used only to check signed answers from a server, is in its own folder.
  Questions and answers are part of your conversation with Claude, like
  everything else in it.
- **The queue is stored in the session's transcript, in plain text.** Don't
  let a question carry a secret.
- **It keeps a small record outside the conversation:** your computer-wide
  settings, in the plugin store Claude Code keeps for this mod. While a
  session has something waiting, it also writes its folder's name and two
  numbers there, so your other sessions can count them. No question's text
  goes there unless you turn that on. To name a session's project it looks
  for the folder's git repository or beads tracker; it writes no other
  file. Of a file Claude attaches to a question it looks up only the size and
  the full path, unless you link a server that takes files.
- **It calls one of Claude Code's tools: the notifier.** When a question or
  task has stopped Claude and you're away, one line of at most 190 characters,
  with the start of it, goes to Claude Code's notification, which Claude Code may push to your phone.
  Turn that off with `/docket notify never`.
- **It steps into one tool call:** Claude's question dialog, to queue it
  instead. It refuses the call; it never approves one.
- **An answer isn't permission.** It reaches Claude as a message from the
  plugin, not as words you typed and not as consent. Claude Code's own
  permission prompts apply to whatever happens next.
- **A question is treated as untrusted text.** Claude or a subagent wrote it,
  possibly after reading something hostile. Each one is cut to length, stripped
  of line breaks and quotation marks, and placed after your answer in the
  message, so it can't pass itself off as the answer.
- **You can check all this without running it.** `claude plugin validate` on
  a copy of this repository lists every event the mod hooks and every call it
  makes. The list is short.

### If you link a server, or let other mods in

- **With a server, your questions leave the computer.** Every linked session
  sends its questions and tasks to your server in full, with its folder, its
  project and the computer's name. `/docket server off here` keeps a project
  out. Linking runs one program, Claude Code's own `claude plugin configure`,
  to store the key; on a Mac the link also asks the system for the computer's
  name (`scutil`, then `hostname`). The plugin store then also keeps the
  devices you trust, any you turned away, and the projects you leave out.
- **Files Claude attaches to a question go too,** if your server has a place
  for them. They are read and uploaded without asking you first; only audio,
  pictures, PDF and video are taken. No other file is read or sent.
- **Files from stakeholders are saved on this computer** only when you pass them on.
  They go in Claude Code's own folder, and are deleted when your server stops keeping
  them. One over 4 MB is put together by a system command (`copy`, or `cat`).
- **Claude can write a question for other people,** a project's stakeholders. It
  goes to your server, and to them only when you send it, or at once if you gave
  that project standing approval there.
- **Comments on your documents can reach Claude** from a reading app, if your
  server takes them. Only yours can ask for a change, from a device you trusted on
  this computer, and only to the document you commented on. Claude's answer goes to
  whoever wrote the comment, and waits for your OK on the server's page unless it is
  you, or someone whose comments you let straight through. The session tells the server its GitHub repository and
  which documents it wrote.
- **Answers from a server are checked, not trusted.** A signed answer must
  carry a valid signature from a device you trusted on this computer; one from
  a device you haven't trusted waits until you do. An unsigned answer, from an
  older client, reaches Claude with "[unsigned]" in front of it.
- **Other mods answer your questions only if you let them,** with
  `/docket mods on`, and what that mod then does with your questions is up to
  it. Even while it is off, a mod you install can read what CC-Docket keeps
  while it runs, your questions included, as Claude Code lets any mod read
  another's. Install only mods you trust.

More in [How it works](docs/how-it-works.md#security).

## Turning it off

`/docket off` stops new questions for the session. To disable or remove the
mod, see [Updating and removing](docs/updating.md).

## The rest of the documentation

- [Walkthroughs](docs/walkthroughs.md). Eleven situations from start to
  finish: leaving a task running, coming back to decisions, checking in
  through the Claude app, a subagent's question, answering from your phone
  through Eponine, and more.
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
