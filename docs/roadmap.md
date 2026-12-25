# Road map

Things CC-Docket could do and doesn't. Nothing here is promised. Each entry
says what the feature would be, why it isn't built, and what could go wrong
with it, so that there is somewhere to start if you want one of them.

**To ask for one, or to argue with my reasons,** open an
[issue](https://github.com/bbuehne/cc-docket/issues) and name the feature.
Say how you work: how many sessions, on how many machines, in a terminal or
the desktop app. That is what would move something up.

| Feature | In one line | What holds it back |
| --- | --- | --- |
| [Decisions kept for a project](#decisions-kept-for-a-project) | A new session knows what you decided last time | A stale record misleads Claude |
| [Questions that outlive a session](#questions-that-outlive-a-session) | Open questions are still there next time | The Claude that asked is gone |
| [A count across machines](#a-count-across-machines) | The pane counts what waits on your other computers | Without a server, it disturbs sessions without the mod |
| [Being told a question is waiting](#being-told-a-question-is-waiting) | A notification that reaches you | Claude Code delivers it, and mostly doesn't |
| [Being told there is an update](#being-told-there-is-an-update) | A notice when a new version is out | It needs a network call |
| [Running the pane from the keyboard](#running-the-pane-from-the-keyboard) | Every control by key | The pane moves under the focus |
| [Sending answers in a batch](#sending-answers-in-a-batch) | Answer several, send once | Claude waits longer for each |
| [The pane in your language](#the-pane-in-your-language) | Labels and buttons in more than English | Translations need a native reader |

## Decisions kept for a project

**What it would be.** When you answer a question or overrule a guess, the
decision is recorded for that project folder. A new session there is told
what was decided, and the pane lists it with a way to correct or remove an
entry. Claude stops asking "Postgres or SQLite?" on Tuesday when you answered
on Monday.

**Why it isn't built.** Everything the mod knows is kept with the
conversation. That was the safe choice early on: rewinding the conversation
puts the queue back, and nothing is written outside the session. A record
per project gives up both.

**What could go wrong.**

- **A stale record is worse than none.** Claude will follow it. A decision
  that was right in March is still being applied in June.
- **It has to be kept somewhere.** Either in the small store Claude Code
  keeps for the mod, which stays on one computer, or in a file in each
  project, which travels with the repository but has the mod writing into
  your code folders.
- **Rewind gets murkier.** A decision you rewound past would still be in the
  project's record.
- **It overlaps with what you already have.** A `CLAUDE.md` file and Claude's
  own memory are where standing decisions usually go.
- **It widens the mod.** This is a step from a question queue toward a
  project record, which is a different job.

## Questions that outlive a session

**What it would be.** You close a session with two questions open. The next
session in that folder shows them as left over, and you can answer them
there.

**Why it isn't built.** A question is asked by one Claude, in the middle of
one piece of work, and your answer goes back to that Claude. Once the session
has ended there is nobody to send it to.

**What could go wrong.**

- **The answer lands without context.** A new session gets "Yes, drop the
  table" and has to work out which table and why. The question would have to
  carry everything needed to act on it cold, and Claude doesn't always write
  them that way.
- **Some will be stale.** The work moved on, or you did it yourself.
- **The queue stops being this session's.** Today everything in the pane was
  asked here. Mixing in leftovers needs a clear way to tell them apart.

## A count across machines

**What it would be.** Today the pane's count of what waits in your other
sessions covers one computer. I run sessions on three, so I would like it to
cover them all.

**Most of it is there with a server of your own.** With
[Eponine](guide.md#answering-from-elsewhere-eponine) linked, its page shows
the queues of every linked session, on every computer. What isn't built is
the pane's own line: "Other sessions: api 1 blocking" still counts this
computer only.

**Why that part isn't built.** There are two routes.

- **Read it from your server.** The server already knows every linked
  session's count, so the pane could ask for it. This is the natural next
  step, and it would cost nothing to anyone who hasn't linked a server: off
  stays off. It isn't done only because the page covers the need for now.
- **Without a server, through Remote Control.** Claude Code can pass a
  message from one of your sessions to another, across machines, when Remote
  Control is on. A session could send its counts to the others that way. I
  have confirmed that one session can see the others and that a message does
  cross between machines, but not built it, because of what it costs.

**What could go wrong without a server.**

- **It would disturb sessions that don't run CC-Docket.** A session with the
  mod can take the message silently. One without it, or on an older version,
  gets it as a message for Claude to read, which starts a turn. The mod can't
  tell which is which beforehand.
- **It needs Remote Control on at both ends,** and the only list of sessions
  a mod can get is text written for Claude to read, which may change without
  notice.
- **It is more traffic through Anthropic's servers,** though no question's
  text would need to travel.

If the Remote Control route is built, it will be a setting that is off until
you turn it on.

## Being told a question is waiting

**What it would be.** When Claude has stopped on a question and you are away,
something reaches you: on the desktop, or on your phone.

**Why it isn't built.** Half of it is. The mod asks Claude Code to send a
notification, once, for a question that has stopped Claude. Whether it
arrives is up to Claude Code. I have seen it appear in Terminal on a Mac. In
Windows Terminal nothing shows, in the Windows desktop app it is held back as
"user present", and a push to my phone has never arrived. A mod has one other
way to notify, and in a terminal that one only rings the bell.

**What could go wrong.**

- **A way of its own means leaving the machine.** Email, a chat message or a
  push service would be a network call for everyone who wants it, with or
  without a server, and would need an address or a key of yours.
- **Too many is as bad as none.** One per question would rebuild the
  notification tools this mod is meant to make unnecessary.

If Claude Code's own delivery improves, this gets better with no change
here. `/docket notify test` shows what your setup does today.

**With a server of your own, there is another way.** Eponine notifies you
itself, not through the mod. Its iPhone app (in testing) gets a push when
something is queued, and each device chooses which items notify it; that has
worked on a real phone. Its page can also ask a browser for web
notifications, which haven't yet been confirmed reaching a phone. Both need
the server link turned on.

## Being told there is an update

**What it would be.** A notice, in the pane or the chat, that a newer version
has been released.

**Why it isn't built.** Finding out means asking GitHub, and unless you link a
server the mod makes no network calls. What it does is tell you which version you are running and
link to the latest release, under the gear and in `/docket version`, so you
can compare them yourself. Claude Code can also update the mod for you: in
`/plugin`, under Marketplaces, turn on auto-update for cc-docket. It is off
by default for anything that isn't Anthropic's own.

**What could go wrong.**

- **The trust claim goes.** "Makes no network calls until you link a server"
  stops being true, for a convenience.
- **A smaller version is possible:** a session could notice that a newer
  version is installed on the computer than the one it is running, and say
  so. That needs no network. It isn't built because nobody has asked.

## Running the pane from the keyboard

**What it would be.** Every control in the pane reachable by key, with the
focus landing somewhere sensible after each answer. Useful in a terminal.

**Why it isn't built.** One small piece is: with the setting on, 1 to 6 press
the options of the question at the top, and `/docket pane` puts the keyboard
in the pane. The rest is hard because this pane changes shape constantly.
The lead question changes, tiers open and fold, answered questions leave. A
terminal's focus keeps its place in the list while the list moves under it.

**What could go wrong.**

- **A key meant for the prompt answers a question.** That is why even the
  number keys are off until you turn them on.
- **It can't be tested here.** The test kit can't move the focus, so each
  rule would have to be checked by hand in a terminal.

In a terminal, `/docket next` and `/docket answer 2` already clear a queue
without the pane having the keyboard at all.

## Sending answers in a batch

**What it would be.** Pick options and write comments on several questions,
then send them all at once.

**Why it isn't built.** On purpose. Here an answer goes to Claude the moment
you give it and joins the turn it is in, so work that was waiting on that one
answer can start. Questions that have to be answered together can be queued
as a group, which is held and sent as one message.

**What could go wrong.**

- **Claude waits for all of them.** One quick answer is held up behind a
  question you want to think about.
- **Two ways to answer is one too many.** A pane where some presses send and
  some only mark is easy to get wrong.

## The pane in your language

**What it would be.** The pane's own words in your language: its labels,
buttons, settings and the replies to `/docket` commands. Chosen by a setting,
or taken from the language your session is in.

**Why it isn't built.** Part of it happens already. The questions themselves
are written by Claude, in whatever language you and Claude are working in;
only the words around them are English. Those words are written straight into
the code, several hundred of them, and each would have to move into a table
per language.

**What could go wrong.**

- **A translation nobody checked reads worse than English.** I can't judge
  Spanish, German or Japanese, and a pane that is slightly wrong in your
  language is more tiresome than one that is plainly foreign.
- **Short labels are the hard ones.** "Moved on", "Waiting on you" and
  "Claude may guess" each carry a precise meaning in two or three words.
- **Widths change.** A button that fits in English may not in German, and the
  pane can be as narrow as 24 columns in a terminal.
- **What Claude is told would stay in English.** The mod's instructions to
  Claude are tuned word by word, and translating them changes how Claude
  behaves.

If you would use it in your language, say which in an issue. If you would
review a translation, say that too: that is what would make this possible.

## Smaller things

- Updating from inside the desktop app, which I haven't found the steps for.
- A light theme and the VS Code panel, which haven't been looked at.
- After `/clear` in the desktop app the pane comes back with your next
  prompt, not at once.
