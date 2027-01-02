# How it works

What CC-Docket gives Claude, how Claude is told to use it, and what it stores.

## The tools Claude has

CC-Docket registers six tools. They are loaded from the start of every
session, so Claude does not have to go looking for them. A session linked to a
server has two more, `ask_stakeholders` and `feedback_reply`, and the one session you let
look at other projects' dockets another two: see [The server link](#the-server-link).

| Tool | What Claude uses it for |
| --- | --- |
| `ask` | Queue a question. It returns at once, so Claude keeps working. |
| `task` | Queue something only the person can do, with its steps |
| `assume` | Record that it went ahead on a guess, or a decision it made without asking |
| `resolve` | Close a question that was settled in conversation |
| `adjust` | Change a queued question's priority, or what it does without an answer |
| `hold` | Take over a question a finished subagent left unanswered |

### What a task carries

A task is stored as a question is, marked as a task, with fields of its own.

| Field | What it is |
| --- | --- |
| `task` | What to do, one line |
| `why` | What it unblocks |
| `steps` | Up to 12, in order, each one thing the person can finish |
| `check` | How Claude will confirm it is done, if it can |
| `ifUndone` | `wait`: Claude works around it. `blocked`: that work has stopped. There is no `assume`, since Claude cannot do it |
| `blocks`, `priority` | As for a question |

Its id starts with `t`. Which step the person is on, and which they have
ticked, are kept with it.

Done and "can't do this" reach Claude as an answer does: a message from the
plugin naming the task's id. Done carries the person's note and, where the
task had a `check`, tells Claude to check now and queue the task again if it
is not done.

The tool's description and the standing instruction both tell Claude never to
ask for a secret's value. That is an instruction to a model, not a guard: the
mod cannot tell a secret from any other text.

### What a question carries

| Field | Meaning |
| --- | --- |
| `question` | One line |
| `undo` | `easy` or `hard`: whether the choice can be taken back once Claude has acted on it. Required |
| `context` | A few lines you read when you open it |
| `options` | Up to six suggested answers, each a button |
| `multiSelect` | Several options can apply at once |
| `files` | Files you need to open to answer, each with a path and a label. A task takes them too |
| `fileVote` | What Claude wants to know of the files: which `one` you choose, or yes or no to `each` |
| `fileComments` | Whether you are asked for a comment on each file |
| `priority` | `low`, `medium` or `high`: how soon Claude wants the answer |
| `ifUnanswered` | What Claude does meanwhile (below) |
| `blocks` | The work held up, in a few words |
| `group` | A title shared by questions to be answered together, five at most |
| `recommend` | What Claude would choose if it had to: one of its options, or its own words |
| `because` | Why, in a line |

A question with a `recommend` shows it before you answer. If Claude later calls
`assume` on that question without saying what it went with, the recommendation
is what is recorded.

### What Claude does without an answer

Priority and this setting are separate. Priority is how soon; this is what happens in
the meantime.

| `ifUnanswered` | Claude | In the pane |
| --- | --- | --- |
| `assume` | Keeps working, and may go ahead on a guess | An ordinary question |
| `wait` | Keeps working on other things and never guesses this one | Waiting on you |
| `blocked` | Has stopped the work named in `blocks` | Blocked, and it leads the pane |

`assume` is refused on a question marked `wait` or `blocked`.

A question whose `undo` is `hard` is never one Claude may guess: asked with
`assume`, or with nothing said, it is queued as `wait`. Whether a choice is hard
to undo is Claude's own judgement. The mod makes it say; it can't check.

"Blocked" is Claude's own report that it has stopped. The mod shows it
prominently; it cannot verify that Claude had nothing else to do.

## How Claude is told to use it

A mod cannot make a model call a tool. CC-Docket does what it can:

1. **A standing instruction** is added to Claude's system prompt. It says that
   anything waiting on the person goes in the docket when it first comes up,
   whether or not it blocks the work in hand, and not at the foot of a reply
   or in a blocking dialog. It says how to use each tool.
2. **The tools are loaded up front,** with descriptions that say when to use
   them.
3. **Your settings are sent as a note** with the first prompt of a session and
   whenever you change them.

This is a nudge, not a guarantee. Expect Claude to ask inline sometimes.

The system prompt of a conversation is fixed once it has started. A session
that was open when CC-Docket was installed, or when an update changed the
instruction, would go on without the present one. So the mod keeps a mark of
which instruction each conversation has been given, and where it differs,
sends the whole of the present one as a note with the next prompt, once. A
conversation that starts under the present version has it in its system
prompt and is not sent it again.

A note in the middle of a conversation is weaker than the same words in the
system prompt. A long-running session that has formed its own habit of
listing open points in chat may keep it for a while.

Where mods are not available, none of this is present: no instruction, no
tools, and Claude behaves as it always did.

## Claude's own question dialog

Claude Code has a built-in dialog for asking questions. It stops the session
until it is answered, which is the stall this mod exists to prevent.

CC-Docket hooks that tool call. When it decides to catch one, the dialog is not
shown. Each of its questions is queued, marked "work around this, don't guess",
with the dialog's notes on each option as its context. Several questions become
a group. Claude is told what was queued and to carry on with whatever does not
depend on the answers.

When it catches is a setting:

| Setting | The dialog is queued |
| --- | --- |
| When I've been quiet (the default) | Only if you have typed nothing and pressed nothing here for two minutes |
| Always | Every time |
| Never | Never: it is shown as usual |

"Quiet" is a guess at whether you are there. It counts a prompt you typed, a
`/docket` command, and anything pressed or entered in the pane. Reading a long
reply for three minutes looks the same as being away, and the cost of guessing
wrong that way is small: the question is in the pane.

A subagent's dialog is left alone, and so is everything while the queue is
switched off.

## A notification when Claude is stopped

A queue that is silent is fine for a question Claude can work past, and wrong
for one that has stopped it. So when a question is queued as `blocked`, or the
dialog is caught, the mod calls Claude Code's built-in notification tool with
one line of at most 190 characters: what has happened, such as "Claude is
stopped on a question:", and as much of the question as fits.

It does so only if you have been quiet for two minutes, by the same measure
the dialog uses, and not more than once a minute. Claude Code then decides
where the notification goes: the machine the session runs on, and your phone
when Remote Control is connected. The mod has no channel of its own, and
cannot tell whether a notification arrived, only what Claude Code replied.

That reply, or the reason the call failed, is kept and shown by
`/docket notify`. The question is in the queue either way.

Claude Code also gives a mod a notifier of its own. It was tried and is not
used: from a terminal it rings the terminal's bell, and in the desktop app it
reported no surface to notify on.

Claude Code sends two kinds of push to a phone: one when an action is
required, such as its question dialog opening, and one when a tool asks, which
is the kind requested here. A caught dialog replaces the first with the
second. In the author's use the first arrives and the second never has, so
catching the dialog can leave a phone silent where it would have rung.

## When Claude asks in its reply anyway

When a reply is about to end on a question, with nothing queued in that turn, the
mod answers Claude Code's `Stop` hook with a block: the turn goes on, and Claude is
told to queue the question and end on its id. A turn is held once at most. If Claude
still doesn't queue it, the turn ends. A last line that names a queued item, such as
q3, is left alone. Nothing is held at the "sparingly" level, or where nobody could see
the queue: no app or terminal draws the session and no server is linked, as when a
script runs `claude -p`.

There is a second case, which that does not catch: an open point
Claude mentions at the foot of reply after reply and never queues. It scrolls
past each time, which is what the queue is for. So the mod compares the list
items and questions of each reply with those of the two before. When the same
one has appeared in three replies running, with nothing queued in the last of
them, Claude is told which line it was and to queue it if it needs the person,
or to drop it if it does not. This is said once for each such line, and not
at the "sparingly" level.

The comparison is of the words alone, so the same point marked up differently
still matches. A line reworded each time does not, and is not caught.

A third check catches the plainest form sooner. If a reply ends with a list
under a heading addressed to the person, such as "Still yours", "Waiting on
you" or "Needs your decision", and nothing was queued in that turn, Claude is
told at once to queue each item, as a question or as a task. This is said no
more than once in ten minutes. A list of work left to do, under a heading such
as "Still open", is not addressed to the person and is left alone.

## Across a compaction

A long session is compacted: the conversation is replaced by a summary. The
queue is stored apart from the conversation and survives. What can be lost is
Claude's memory of which questions it must not guess.

So when a compaction runs with questions open, the summary is asked to keep
their ids, and afterwards Claude is sent the list again, each with whether it
may guess. The mod also refuses `assume` on a question marked "wait" or
"blocked", whatever Claude remembers.

## The slash command

`/docket` is registered by the mod and answered by it with text. It reads and
changes the same queue as the pane, through the same code, so an answer typed
as `/docket answer q3 2` is the same message to Claude as pressing that option.

A command's reply is part of the conversation, so Claude reads it too. That is
harmless, and sometimes useful: after `/docket list` Claude has just been
reminded what it is waiting on.

## How an answer reaches Claude

An answer is submitted as a prompt from the plugin, naming the question's id.
It joins a running turn instead of waiting for the session to go idle.

Claude sees that the message came from CC-Docket. It is not presented as words
you typed.

An answer given somewhere other than the pane says where, after it:
"Spaces (answered in phone)". Two marks can stand before it, as in
"[unsigned, by shady] Spaces (answered in phone)". "unsigned" says the answer
came through a server without a device's signature. "by shady" names someone
else who answered, on a project your server shares. They come first, and an
answer that carries one is put on a single line, so that nothing in it can hide
the mark or pass for a second answer.

An answer is at most 4,000 characters and a note with a task 2,000. A longer
one is cut, and says to Claude where and by how much.

A question leaves the queue in one step, and only what takes it out is sent. If
you press twice, or answer on your phone as you press here, Claude gets one
answer.

## Subagents

A subagent is a helper Claude starts for part of a job. It runs separately and
reports back to Claude, and it cannot wait for an answer. For what this looks
like in the pane, see the [guide](guide.md#questions-from-subagents). The
mechanics are below.

A subagent can queue a question, with limits the mod enforces:

- The question must be `wait` or `blocked`, must name the work held up, and
  must say why the agent cannot decide it.
- An agent may have two unanswered questions at a time.
- A refused question can be recorded with `assume` as a decision the agent
  made. Those are listed under **Moved on**, one line per agent.
- Only the main conversation can `adjust` a question.

The main conversation gets a one-line note for each question a subagent queues,
so it can answer what it already knows.

Answers go to the main conversation, which passes them on. A subagent cannot
sit idle waiting, so one that is blocked finishes and says so.

When a subagent finishes with questions still open, they are listed under its
report. Claude has to settle each one: `resolve` it, `assume` it, or `hold` it.
Every prompt carries a reminder until it does. A held question says "Asker
finished · Claude holds this", and answering it tells Claude to restart that
work.

## What is stored, and where

CC-Docket keeps its state with the conversation, in the session's transcript.

| Stored | Kept across a resume |
| --- | --- |
| Questions, moved-on and deferred | Yes |
| Held group answers and ticked options | Yes |
| Which questions you have opened | Yes |
| Tiers and lines you opened or closed | Yes |
| The record of decisions (the last 30, with each question's context and options while there is room) | Yes |
| The queueing level, the off switch, and the dialog and notification settings | Yes |
| Which card is open, and whether settings are showing | No |
| What the other sessions were last seen to have waiting | No: it is read again |

**The transcript is plain text.** Claude can read it with its own tools, and so
can anything else with access to your Claude Code files. A question should not
contain a secret.

Unless you connect a server, the mod makes no network calls. Two things leave
the session at its request: the notification above, sent by Claude Code, and
the count below. With a server connected, the session's queue goes to it too,
over https (or plain http to this computer alone): see
[The server link](#the-server-link) below.

## The count across sessions

Claude Code keeps a small key-value store for each plugin, a JSON file in its
configuration folder that all of a person's sessions on that machine share.
CC-Docket keeps two kinds of thing there:

| Key | What it holds |
| --- | --- |
| `setting:…` | The settings kept for every session on the computer: text size, pane width, whether it shrinks when idle, number keys, other mods, the server switch |
| `devices`, `devices:refused`, `devices:kept` | With a server: the devices you trust (fingerprint, public key, whose it is), the ones you turned away, and the ones you kept though the server stopped listing them |
| `server:leftOut` | With a server: the projects you left out of it |
| `server:mark-seed` | With a server: a random number that each session's mark is made from. A device signs the mark with its answers |
| `server:targets`, `server:nonces` | With a server: which session each id it gave belongs to, and the signed answers already used, so that one can't be used again in another session |
| A session's id | That session's count, below |

Values more than one session can change, the device lists and the left-out
projects, are written with a versioned write and retried if another session
wrote first, so two sessions can't undo each other. If one can't be read,
CC-Docket doesn't guess: a project it can't confirm is in stays off the server.

The file is on one machine, so the count is of one machine's sessions. Nothing
is sent between computers through it.

A session with questions waiting writes one entry, keyed by its session id:

| Field | What it is |
| --- | --- |
| `folder` | The last part of the folder the session runs in |
| `blocking` | How many questions have stopped Claude |
| `waiting` | How many others wait |
| `at` | When the entry was written |
| `top` | The first question's text, cut to 80 characters. Only when that session is set to share it |

The entry is rewritten whenever the queue changes and once a minute. It is
deleted when nothing waits, and when the session ends.

Every session reads the others' entries once a minute and when `/docket` is
typed. An entry not rewritten for three minutes belongs to a session that
ended without saying so, and whichever session reads it next deletes it.

A shared question's text was written by a model in another session. It is
cut and cleaned on the way in, as a question of this session's own is, before
it is shown or printed.

## The server link

Everything here is off until you link a server; see the
[guide](guide.md#answering-from-elsewhere-eponine) for using it. The program
on the other end is [Eponine](https://github.com/bbuehne/eponine), with
the message formats in its `schema/v1`. A copy of the formats CC-Docket was
written against is in `types/docket-server.d.ts`, with a short hash of them,
and the server reports its own hash: a difference is noted in
`/docket server`, not refused.

**Signing in.** `/docket server connect <address>` asks the server for a
device code, shows it, and checks every few seconds until you approve it on
the server's page. The server then hands over a session key, which CC-Docket
has Claude Code store in the plugin's secure settings. A session reads the
address and key when it starts.

**Connecting.** Each session introduces itself: its id, folder, project and
the computer's name. The server answers with what it knows about you, and the
time its device list last changed.

**The queue.** When the queue changes, the session sends all of it: questions,
tasks, moved-on and deferred. There's no diff to get wrong; the server keeps
the latest. A change during a send is followed by another send, and one that
fails is tried again, a little later each time.

**Answers.** The session holds one request open, for up to a minute, and the
server replies when an answer arrives. CC-Docket checks it (see
[Signed answers](#security)), applies it as an answer from the pane would be,
and reports the outcome: accepted, or too late because the question was
already settled, which the server shows on its page. An answer from a device
not yet trusted is reported as waiting for trust, and held. When you trust
the device, CC-Docket asks the server once more whether the answer is still
wanted, and applies it only if so; an answer you withdrew in the meantime is
dropped. The first of those to settle wins.

Answers are applied in the order they were given. While Claude is in a long tool
call an answer leaves the queue at once, but the server shows it as accepted only
when Claude has taken it.

**Keep.** The server can also send "keep" for a question Claude moved on
from: Claude is told its guess stands, and the question leaves the queue.

**Change and dismiss.** Before it connects, the session asks the server what it takes
(`takes` in `GET /v1/health`), and leaves out what that doesn't name, since a server
refuses a message with a field it doesn't know. A server that takes them gets, with each
queue, the decisions that can still be changed. Each has the question's title, context and
options, the answer, and the server's own id for that answer if it came from there. Those
with files are left out. If the server refuses the queue with them, it goes without.

A signed change covers the answer it replaces, so one made against an answer that has
changed since is refused. A dismissal from someone other than the session's owner is
refused too.

**The session's mark.** The session gives the server a mark of its own, the same each time
it is resumed, which devices sign with their answers. CC-Docket refuses an answer signed
with another session's. It takes one without a mark only from a device that has never
signed one.

**Other projects' dockets.** The server says at each reply whether this session may look at
other dockets, with a mark that changes when anything it may see does. While it may,
Claude has `look_at_dockets` and `follow_docket`. When it no longer may, they are taken
away; an agent that is already running can still call them, and the server refuses.

CC-Docket reads those dockets when Claude looks, and when the mark changes. With the
conversation it keeps only the ids there, how each entry stood when Claude last looked or
was told, and what is followed, with its title. From that it makes the message about what
is followed, and the note on the rest for the next prompt. Changes within two seconds are
gathered. A session that isn't connected at the moment counts as unchanged.

**Stakeholder questions.** `ask_stakeholders` sends a question for other people
to the server, and answers with its number there, such as `s12`. It takes
`question`, `context`, `options`, `recommend`, `files`, `fileVote` and
`fileComments` as `ask` does, and `to`, the names it is for. `wantsFiles` asks them to
send files in. A subagent can't use it.
The server keeps the question; the session keeps only the state of its files. Two
things come back, beside the answers to the session's own questions:

- **Decisions.** One made while the session is connected is told as a message.
  Those from before the conversation, ten at most, go with its next prompt and start no
  turn of their own.
- **Answers you passed on.** These are told in the same two ways, quoted as other
  people's words and not as instructions. Once the question is decided, only the
  decision is told, and any files that were passed on.

Each is told once in a conversation, then confirmed to the server. No device signs them,
so the message says `[unsigned]`.

The server also says how many of the project's questions wait for you to send them.
The pane shows that number while the link is up.

**Feedback on documents.** Someone reading one of the project's documents in an app, such
as one on a phone, can send what they think of a passage. The server gives it to one session of the
project: the one that asked, for an answer to its question; else one that wrote the
document; else the first to ask for its messages. CC-Docket checks the signature, that it
was made for feedback, that it is about this session's repository and a document inside it
(Markdown, text or HTML, and no hidden file but those in `.github`), and that no session on
this computer answered it before. What fails is declined, and its sender told why; Claude
never hears of it. The session then tells the server that it takes the rest, and tells
Claude only of those the server confirms, so that two sessions never get the same one.
Until Claude has a message it is kept with the conversation and tried again, also after a
restart. One that Claude Code turns away five times is declined. At most 50 are kept so, and
60,000 characters; what is over that stays on the server, which offers it again. If comments
can't be taken, a notice says so, and `/docket server`.

Claude gets the rest as a message with an id, such as `f3`. CC-Docket's own words say
who wrote it and what it allows; the sender's words, and the path and branch they chose,
stand on one line in double quotes they can't close.

- **A request of yours** is passed on as one, for that document alone, if the server says
  you own the project, the message was signed for a project of yours, you trusted the
  device on this computer as your own, it came without being held for you first (as one
  from a signed-out device is), it was signed less than 30 days ago, no session on this
  computer was told of it before, and the server doesn't say that one elsewhere had it.
- **All else** is a remark to weigh: your notes and suggestions, whatever other people
  send, and whatever comes from a device not trusted here. Such a device is offered for you
  to trust.

Claude answers each once with `feedback_reply`: `done`, `declined` or `question`, with a
text. To you, and to someone whose comments go straight through, that goes at once. To
anyone else it goes once you have read it on the server's page and sent it on; Claude is
told that it waits. The answer to a question comes back as new feedback. A device trusted for feedback
can't answer questions.

To get feedback, the session names its repository when it connects (`github.com/owner/name`,
from `origin`), and then the paths of the documents it writes with Edit or Write: Markdown,
text and HTML files inside the repository, the last 100, also those Git ignores. A session
that moves to another project starts that list anew. An older server is told neither.

**Files passed on.** Each is fetched in parts of 4 MB from the address the server gives,
without your key, and kept only if its digest is the one the server named. It is saved
under `cc-docket/from-stakeholders` in Claude Code's folder, with an ending chosen by its
type. A file over 4 MB is put together by the system (`cmd /c copy /b` on Windows, `sh`
with `cat` elsewhere), since a mod can't add to a file. The plugin store notes which files
are there. When a session of the same project connects, and every six hours, CC-Docket asks
the server for each, and deletes those it no longer keeps. After 90 days it deletes one in
any case.

**Votes left for a session that ended.** Only votes and comments on files travel this way.
Two minutes after a session ends, the server offers what was left for it to one other
session of the same project on the same computer. That session never asked the question,
so CC-Docket doesn't go by the server's word for it: each session notes, in the plugin
store, a digest of every such question it sends, and where the files are. A vote counts
only if its question matches such a note. A signature is checked as the earlier session
would have checked it, and a device not yet trusted is waited for in the same way. The
store also notes which votes were told, so two sessions don't both take one.

**Devices.** When the server says its device list has changed, CC-Docket
reads it, offers any new device in the pane, refreshes the labels of ones you
trust, and asks about any trusted one the server no longer lists.

**A session that moves.** The server is told the project of the session's root. If the
root is in none, as a folder that holds several projects, it is told the last one the
session worked in. The app can move a session to another root, and no event says so. The
place is therefore compared before each send of the queue, at each turn and each minute.
Once it differs, nothing more
is sent until the left-out list has been checked for the new place. Then the session
connects anew under the same id, or ends its link. A shell `cd` doesn't move the root; but
while it is in a left-out project the link stops, within a minute.

**A session kept ready.** The app holds empty sessions ready in folders of their own under
`.claude/spares`. Such a session doesn't connect, so the server never lists it. It connects
once it is moved to a project, or once something is in its queue.

**What it doesn't do.** It follows no redirects, sends nothing for a project
left out, and sends nothing while the switch is off. It never sends your key
anywhere but the address it was stored with.

## Security

**What the mod can reach.** It registers tools and a slash command, draws a
pane and a row, keeps state, adds one section to the system prompt, reads the
clock, lists running agents, appends notes to the conversation and submits
prompts. After Claude Code was closed with an answer on its way, it reads the
conversation to see whether the answer arrived. It writes to the clipboard when
you press **Copy**. It reads the session's id and folder, and reads and writes its own
entries in the plugin store. It hooks one built-in tool call, Claude's question dialog, and only
ever refuses it. It calls one built-in tool, the notifier, with a line of
text. It adds a line to what a compaction's summary is asked to keep. Apart from
that store, which Claude Code keeps as a file, the only files it writes are those
stakeholders sent in and you passed on (below). It looks at the
size of a file Claude attaches to a question, and reads one only to send it to
your server (below). It installs no packages: the one outside code it carries is two
audited libraries, `@noble/curves` and `@noble/hashes` (MIT), in
`hooks/vendor/`, used only to check answers signed on a device.

Two things it can do only once you turn them on:

- **Other mods:** with `/docket mods on`, other mods can read the queue and
  answer it. Shut or open, a mod that asks is told which session this is and
  its project: for that, CC-Docket checks for a git repository and for a
  beads tracker's files in the folders above.
- **A server:** with an address and a key set, and `/docket server on`, it
  uses the network to reach that server, and the file service the server names,
  if it has one. It reads and sends there the files Claude attaches to a
  question, and no others. It also reads the computer's name to
  label the session (from the environment, or on a Mac, where it isn't
  there, by running `scutil --get ComputerName`, then `hostname`), and checks
  the session's project as above. Signing in with `/docket server connect` runs one program, Claude
  Code's own `claude plugin configure`, to store the key. For
  files stakeholders sent in it also reads where your home folder and Claude Code's own are
  (from the environment), and runs `cmd` or `sh` to join a file over 4 MB. Answers signed on
  a device are checked here, against devices you trusted (below).

Off, as they are by default, it runs no processes, reads no environment
variables and doesn't use the network.

`claude plugin validate .` prints the list of events hooked and calls made,
read from the source without running it.

**Signed answers.** A device you answer on through a server (the server's
page, a phone app) holds a P-256 key of its own and signs each answer; the
server passes the signed text on untouched. CC-Docket acts on a signed answer
only when all of these hold:

- the key's fingerprint is the one the signature names;
- you trusted that device on this computer, comparing its fingerprint with the
  one the device shows (a new device is offered as soon as it registers with
  the server; an answer from one you haven't trusted waits, unapplied, until
  you do, then goes to Claude without being sent again);
- the signature holds over the signed text;
- it was signed for this session and this question, by their ids;
- it was given to words CC-Docket sent, when the device signed those too (see
  below);
- its nonce hasn't been used before, in any session on this computer.

The server chooses a session's id, so CC-Docket holds it to one id per
session: given another session's, it doesn't link.

It then acts on what was signed, never on the fields around it, so a server,
or anyone holding one of its keys, can't change what you said. Who answered,
on a project you share, isn't signed: for a signed answer, CC-Docket names
the person you trusted that device as. An answer that
arrives with no signature at all is taken, with "[unsigned]" in front of it: a
server can always leave a signature off, and the
mark is how you can tell. Part of a signature, or a broken one, is refused.

**The question's words.** A device can also sign `asked`: a SHA-256 digest of
the kind, title and content (context, options, steps, files) of the item it showed.
CC-Docket compares it with what it sent, never with anything the server gives
back, and remembers the last three versions of each item it sent:

- the words as they are now: the answer is applied;
- an earlier version: it is refused, and the device is told the question changed;
- anything else: it is refused, and the pane and `/docket server` warn you that
  the server may have shown you something Claude never asked.

The server's page signs `asked`, and so does the iPhone app from build 27, both
with Eponine 0.2.0 or later. An answer without it is still taken. If the device
signed it before and the question is still in the queue, you are warned, once:
a server that says it is older than it is would make a device leave it out.
The digest leaves out what is shown beside the
question: the priority, Claude's recommendation and its reason, and what Claude
assumed. The page's own code comes from the server too, so a dishonest server
could serve a page that signs one thing and shows another. Link only a server
you trust.

Trusted devices are kept in the plugin store, for every session on the
computer; `/docket devices` lists them.

**Answers do not carry your authority.** An answer is submitted as a message
from the plugin, never as words you typed, and never as your consent to
anything. Claude Code's permission prompts apply to whatever Claude does next
exactly as they did before.

**Text a model wrote is treated as untrusted.** A question is written by
Claude, or by a subagent that may have read something hostile, and it is shown
to you and then quoted back to Claude beside your answer. To stop a question
posing as the answer:

- every field is cut to a fixed length, with control characters removed, and
  marks that reorder the letters around them;
- what is quoted back to Claude is put on one line, with its double quotes
  replaced, so the quoted question cannot be closed early. Only the pane shows
  line breaks, and quotes in text to copy;
- your answer comes first in the message, ahead of anything a model wrote.

This narrows the opening. It does not make a subagent's question trustworthy:
read a question before answering it, as you would any other prompt.

**Limits on volume.** Forty questions may wait at once, five in a group, and
two per subagent.

To report a problem, open an issue on the repository, or a private security
advisory if it should not be public yet.

## Cost

Each question costs a tool call when queued, and your answer arrives as a short
message. The standing instruction adds a few hundred tokens to the system
prompt. The mod makes no model calls of its own.
