# Guide

How to read the CC-Docket pane and what you can do in it. For worked examples
of whole situations, see the [walkthroughs](walkthroughs.md). To update or remove the
mod, see [Updating and removing](updating.md).

## The pane

The pane sits beside the chat. It has the same parts whether it holds ten
questions or none, top to bottom:

1. **The heading**, with one line of status under it: how many questions are
   waiting, how many Claude decided without you when none are, or "Nothing
   needs you". The line turns red when something is blocking work.
2. **Three counts:** Blocking, Waiting, and Moved on.
3. **The lead question**, drawn as a card with its answer already open.
4. **Up next:** every other question, one line each.
5. **Moved on** and **Deferred**, each a single line until you open it.
6. **Recent decisions:** each question's id, what was asked, what became of it, and when.

Type `/docket` to open the pane if you have closed it. It also lists every
open question as text, which is often quicker than looking; see
[The `/docket` commands](#the-docket-commands).

In a terminal the pane docks beside the transcript when the window is wide
enough, and sits below it otherwise. Click into the pane to use it; once it has
the focus, the keyboard works as well as the mouse.

### The row above the prompt

While anything is waiting, a row above the prompt box says how many questions
are waiting, how many you have not opened, and the most pressing one. **Show**
opens the pane. The row goes away when nothing is waiting.

### Width

The pane follows its own width.

| Width | Layout |
| --- | --- |
| Narrow | One column. The three counts are one line of text. |
| Medium | One column. The three counts are tiles. |
| Wide | Two columns: questions on the left; counts, moved-on and the record on the right. |

Minimised to a widget, it shows the status line and the counts only.

### In the chat

Each time Claude queues, settles or changes something, the chat has one line
for it, such as "Docket · queued q19: Tabs or spaces?" or "Docket · t7 for
you to do: Merge pull request 42". Scroll back and you can see when each
thing was queued. Expand the line to see the whole call. If a call failed or
was refused, the line is Claude Code's own and says why.

**On the phone,** in the Claude app during Remote Control, the pane isn't
drawn, and on an iPhone nothing else a mod draws is either: a question shows
as the app's own tool row. There, `/docket list` and `/docket answer` are the
way. Where the Claude app does draw mods, a question that is still waiting shows
as a card under its line: the question, its context, what Claude would pick,
and a button for each option. Pressing one answers it as the pane does, and
the card goes back to its line. A question that takes several options, or
none, says to answer it with `/docket answer` instead.

## Reading a question

Each question has a coloured dot, and its id straight after it: `q3` for a
question, `t1` for a task. The id is what Claude calls it in chat, and what
you name it by in a `/docket` command.

An id belongs to its session: every other session has its own `q3`. When
Claude names an item to another session, or anywhere someone outside this
one will read it, it says whose it is, by the session's folder: "Bosun's t3".

| Dot | Meaning |
| --- | --- |
| Red | High priority, or blocking work |
| Amber | Medium priority |
| Blue | Low priority |
| Grey | Moved on, or deferred |

Words beside the dot say what state it is in:

- **Blocked:** a named piece of work has stopped until you answer.
- **Waiting on you:** Claude is carrying on elsewhere and will not guess this.
- **Answered:** you have answered it inside a group that has not been sent.
- **Discussing:** you asked to talk it through in chat.
- **Hard to undo:** Claude says the choice can't be taken back once it has acted on it,
  or only at a real cost. It always waits for you.
- **Moved on:** Claude went ahead on a guess.

After the words comes how long ago it was asked, and the time by the clock:
"3h · 14:02", or the date when it wasn't today. The time is what matches the
chat.

An open question may have a line beneath its top line:

- **Holds up:** the work that is waiting on your answer, in Claude's words.

A question you have not opened is in heavier text, the way unread mail is.

### Which question leads

The lead card is the first blocker. With no blocker it is the question with
the highest priority, and among several of that priority, one marked
**Waiting on you** before the rest.
Its text is the largest on the pane and its answer is open, so you can answer
it without opening anything. The caret on its top line closes and reopens it.

### Tiers

The rest are listed under High, Medium and Low. Only the highest tier that has
questions in its list is open; press a tier's name to open or close it.

A tier you open or close by hand stays that way until a new question arrives or
the highest tier changes. After either, the default applies again.

## Answering

<img src="images/answering.png" alt="The CC-Docket pane. The lead card is a blocked question with three answer buttons. Below it a second question is open, with three of its six options ticked and a button to send the three picks. Under that are a group of two questions, a line for four questions Claude moved on from, and the record of recent decisions." width="340" align="right">

Press a row to open it. An open question is one card with:

- its context, where Claude gave some;
- what Claude would pick and why, where it said, with that option marked. In
  words of its own, it has a button: **Go with Claude's pick**;
- a button for each suggested answer;
- a field for an answer of your own;
- **Let's discuss**, **Defer** and **Dismiss**.

Web addresses are links. Anything Claude wrote to be pasted elsewhere, such as a
command, has a **Copy** button, and what stands beside the button is exactly
what it copies. A task's steps have the same.

| You do | What happens |
| --- | --- |
| Press an option | The answer goes to Claude and the question leaves the pane |
| Type a note, then press an option | The option and your note go together: "Yes; only on staging" |
| Type an answer and press Enter | The same, with your words |
| Tick several options, then **Send picks** | For a question that allows more than one. Anything typed is added as a note. |
| **Let's discuss** | Claude lays out the trade-offs in chat. The question stays queued. |
| **Defer** | The question moves to the Deferred line. Claude is told not to expect it soon. |
| **Dismiss** | The question is removed without an answer. Claude is told, and goes on without an answer if it may guess, or leaves out what depended on it. |

An answer joins whatever Claude is doing. You do not have to wait for it to
finish a task.

If an answer cannot be delivered, the question is put back, with the words you
typed, and a notice says so.

When a different question takes the top of the pane, its buttons do nothing for a
moment: half a second after you answer the one before, a second and a half if a
more urgent one pushed in. A press meant for the last question can't answer the
next. A notice tells you when that happens.

### Changing an answer you have given

Answers you gave, and questions you dismissed, are listed under **Recent
decisions**. Press **Change** beside one, or **Answer** beside a dismissed one,
and choose again. Claude gets the new answer with the earlier one, and is told
to check what it built on that and rework what depended on it. How much it can
undo depends on what it has done since. **Keep it as it is** closes the box and
sends nothing.

The pane lists the last few decisions. `/docket change q3 2` reaches the last
thirty, and `/docket change q3` shows what you answered. A question settled in
chat, or one Claude decided, isn't changed here: say it in the chat, or see
[Questions Claude moved on from](#questions-claude-moved-on-from).

With a linked server you can do this [from its page](#changing-or-dismissing-from-elsewhere)
too.

### Groups

Sometimes Claude needs several answers together, because one changes another or
it cannot start until it has them all. Those arrive as a group: one line
showing a title, how many questions it holds and how many you have answered.

- Open the group to see its questions.
- An answer inside a group is held, not sent. The question is marked
  **Answered** and shows what you chose. You can change it, or remove it with
  **Take back**. Once the group has gone to Claude, neither is possible.
- When the last one is answered, all of them go to Claude as one message.
- **Send what I have** sends the answered ones and keeps the rest.
- **Go with Claude's picks** lists what Claude would pick for the questions you
  haven't begun to answer. Nothing is answered until you press again. A
  question that is hard to undo is left out, for you to answer by itself.
- If Claude settles the last open question itself, your answers go then too.
  It can't settle one you have answered: it is given your answer instead.
- A question you defer is not waited for. When the others are answered they
  go, and Claude is told the deferred one is still to come. Answer it when you
  like; it then goes on its own.

### Questions Claude moved on from

If Claude stops waiting and goes ahead on a guess, the question moves to the
**Moved on** line with what Claude went with. Open the line to see them.

When no question is waiting, the list is open already and the status line says
how many Claude decided without you: those are what there is to look at.

You can still answer one, as a correction. Since Claude may have built more on
its guess, the answer isn't sent at once: the card shows what Claude went with
beside your answer, and asks again. **Send as a correction** sends it, and
Claude is told that it overrides a guess it already acted on, and to check
what depended on it. **Not yet** keeps the answer back. By typing,
`/docket answer` says the same and `/docket correct q4 tabs` sends it.

**Clear** removes them all, as `/docket clear` does. Claude is not told, since
it already went ahead.
On Eponine's page, **Keep** does the same for one question and also tells
Claude, in a line, that you keep what it went with: see
[Keeping what Claude went with](#keeping-what-claude-went-with).

Claude will not move on from a question marked **Blocked** or **Waiting on
you**.

### Deferred questions

A deferred question is out of the list and the counts. Open the **Deferred**
line to answer one or to **Bring back** one into the list.

## Things for you to do

Some of what Claude waits on is not a question. To merge a pull request, put a
credential where it belongs or plug in a device, there is nothing to answer:
it has to be done, and only you can do it. Claude queues these as tasks.

### What you see

A section headed **For you to do**, below the questions, with a count. Press
the heading to fold it away or bring it back.

Questions come first everywhere: in the pane, in the row above the prompt and
in `/docket`. A question takes a moment to answer and a task takes you away
for a while, so the quick ones are put where you reach them first. Among the
tasks, one that has stopped Claude is listed first and marked **Blocked**, and
it counts in the "blocking" number at the top. A task leads the pane only when
no question is waiting.

A task's id starts with `t`, as in `t1`. Opened, it shows:

- why it is needed;
- its steps, in the way you have chosen (below);
- **Claude will check**, where Claude said how it would confirm it;
- a field for a note, and its buttons.

### What you can do with one

| Press | What happens |
| --- | --- |
| **Done** | Claude is told it is done. If it said how it would check, it checks, and queues the task again if it is not done. |
| A note, then **done** | The same, with your note: "merged as #57". |
| **Can't do this** | Claude is told to find a way that does not need it, or to say plainly that the work is not done. |
| **I'm stuck on this step** | Claude is asked, in chat, to help with the step you are on. The task stays. The button is there when a task is shown step by step; otherwise use `/docket stuck` or **Let's discuss**. |
| **Let's discuss** | Claude is asked what the task involves and whether there is another way. The task stays. |
| **Defer** | The task is set aside, as a question is. |

There is no **Dismiss**. A task Claude cannot do itself does not go away by
being ignored, so **Can't do this** takes its place.

**Never type a password, key or token into the note.** It is kept in the
session's transcript in plain text. Put the secret where it belongs and press
Done.

### Three ways to be taken through the steps

Set under the gear as **Take me through a task**, or with `/docket tasks`.

| Setting | What a task shows |
| --- | --- |
| All at once | The default. Every step, one line each. Press a step's box to tick it. Claude is not told as you tick; when you press **Done** or **Can't do this**, it is told which steps you left unticked, with their words, if you ticked some and not others. Press a step's words to read it whole, one step at a time. One **Done** at the end. |
| Step by step | One step. **Done, next step** moves on, **Back** returns, and **Done** appears on the last. Your place is kept if you close the session. **Can't do this** tells Claude which step you had reached. |
| Summary | What is needed and why. **Show the steps** unfolds them into the list. |

### By typing

| Type | To |
| --- | --- |
| `/docket show t1` | Show a task, in the way you have chosen |
| `/docket steps t1` | List every step, whatever the setting |
| `/docket step`, `/docket step back` | Move to the next step, or the one before |
| `/docket tick 2`, `/docket untick t1 1,3` | Tick steps, or untick them |
| `/docket stuck` | Ask Claude about the step you are on |
| `/docket done`, `/docket done t1 merged as #57` | Say it is done, with a note if you like |
| `/docket cant t1 no access` | Say you cannot do it, and why |
| `/docket tasks all`, `steps`, `summary` | Change how steps are shown |

Leave the id out and the command is about the task last shown. `/docket answer`
and `/docket dismiss` are for questions, and say so if you name a task.

## Questions from subagents

A subagent is a helper Claude starts for one piece of a job. It works
separately, with its own instructions, and reports back to Claude when it
finishes. You talk to Claude; you never talk to a subagent.

That makes its questions different in one way. A subagent cannot sit and wait
for you. If it needs an answer it does not have, it can only guess, or finish
and tell Claude it was held up. So CC-Docket lets it put the question in your
queue, and your answer travels back through Claude.

### What you see

A subagent's question is in the list with the others. Open it and there are
two extra lines:

- **Asked by**, with the kind of agent and a short id, such as
  `Asked by test-runner 3f9c2a1b`. While the agent is still running the kind
  reads `subagent`.
- **Why it needs you**, the agent's reason for not deciding it alone.

It is always marked **Blocked** or **Waiting on you**, with the work it holds
up, because a subagent may only queue a question that is holding work up.

### What you do

Answer it like any other question. There is nothing extra to press. Claude
receives your answer and passes it to the agent.

### If the agent finishes before you answer

This is the common case, since the agent could not wait. The question stays in
your queue, and Claude decides what becomes of it. You will see one of:

| The question | What happened |
| --- | --- |
| Leaves the queue | Claude knew the answer, or it no longer matters |
| Moves to **Moved on** | The agent went ahead on a guess. It shows what the agent chose, and you can still overrule it |
| Says **Asker finished · Claude holds this** | The answer is still needed. When you give it, Claude redoes that piece of work |
| Says **Asker finished · Claude is settling it** | Claude has not yet done one of the three above. It is reminded on every prompt until it does |

### What a subagent decided without asking

Most of what a subagent is unsure of, it decides. Those decisions are listed
under **Moved on**, one line for each agent, closed until you open it. Read
them as you would Claude's own: each is a guess you can overrule.

### The limits

- A subagent may queue only a question that is holding work up, and must say
  what work and why it cannot decide.
- Each subagent may have two questions waiting at a time.
- Claude is told of each one as it is queued, and answers it without you if it
  already knows.

## The `/docket` commands

You can work the whole queue by typing: read it, answer, defer, dismiss,
discuss, and finish tasks. That is how to work it where the pane isn't drawn,
as on a phone.

The one worth learning first is `/docket` by itself. It answers, in one line
of typing, the question you would otherwise scroll back through the transcript
for: what is Claude waiting on me for? You get every open question, in the
order they matter, without leaving the prompt and without hunting for where
each one was asked. It works the same in a long session as in a short one.

```
> /docket

CC-Docket: 1 blocking · 2 waiting · 1 moved on
- q3 · Blocked · Drop the legacy_users table?
- q2 · High · Which database?
- q1 · Low · Tabs or spaces in the config file?
Moved on, still answerable: q4
/docket next shows the first one. /docket help lists the commands.
```

From there you can work through them without touching the pane:

```
> /docket next

q3 · Blocked · holds up: the migration step · 4m ago · 1 of 3 waiting

Drop the legacy_users table?

Nothing reads it since the accounts rewrite, but there is no backup.

1. Drop it
2. Keep it

Answer with /docket answer 1 or /docket answer <your words>.
Or /docket defer, /docket dismiss, /docket discuss, /docket next.

> /docket answer 2

Sent to Claude: q3 Keep it

Next:

q2 · High · 12m ago · 1 of 2 waiting
...
```

### All of them

| Type | To |
| --- | --- |
| `/docket` or `/docket list` | List every question waiting, in the order they come up |
| `/docket next` | Show the next question in full, with its options numbered |
| `/docket show q3`, or just `/docket q3` | Show a particular one |
| `/docket answer 2` | Answer the question on show with its option 2 |
| `/docket answer 1,3` | Pick several, where the question allows it |
| `/docket answer 2: only on staging` | Option 2 with a note. The colon and the space after it make the rest a note |
| `/docket answer "30"` | The number 30 as your answer, not option 30 |
| `/docket answer use Postgres` | Answer in your own words |
| `/docket answer q3 2` | Answer a particular question. `q3: 2` works too |
| `/docket accept`, `/docket accept q3` | Answer with what Claude would pick, for the question on show or the one you name |
| `/docket accept Data layer` | List Claude's picks for a group, with the command that answers with them |
| `/docket change q3 2` | Change an answer already sent, or answer one you dismissed. Without an answer it shows what it was |
| `/docket unanswer q3` | Take back an answer that is held for its group |
| `/docket files q3` | The files with a question or task, and how their upload stands |
| `/docket files q3 remove`, `again` | Take them off and delete what was uploaded, or read and send them again |
| `/docket correct q4 2` | Answer a question Claude moved on from, as a correction |
| `/docket defer`, `dismiss`, `discuss` | For the question on show, or name one: `/docket defer q3` |
| `/docket back q3` | Bring a deferred question back |
| `/docket send Data layer` | Send a group's answers so far |
| `/docket clear` | Remove every question Claude moved on from |
| `/docket check` | Have Claude look for decisions it has been guessing at, and queue them |
| `/docket asks sparingly`, `moderately`, `freely` | How readily Claude asks |
| `/docket pane` | Open the pane where the session runs |
| `/docket on`, `/docket off` | Switch the queue |
| `/docket dialog quiet`, `always`, `never` | When Claude's blocking dialog is queued instead of shown |
| `/docket share counts`, `text` | Whether your other sessions see only how many questions wait here, or the first one too |
| `/docket notify blocked`, `never` | Whether a question that stops Claude sends a notification |
| `/docket notify test` | Send a test notification in 20 seconds |
| `/docket notify` | Show the setting, and what became of the last notification |
| `/docket done`, `/docket done t1 a note` | Say a task is done |
| `/docket cant t1 why` | Say you cannot do a task |
| `/docket step`, `/docket step back` | The next step of a task, or the one before |
| `/docket steps t1` | Every step of a task |
| `/docket tick 2`, `/docket untick t1 1,3` | Tick a task's steps, or untick them |
| `/docket stuck` | Ask Claude about the step you are on |
| `/docket tasks all`, `steps`, `summary` | How a task's steps are shown |
| `/docket others hide`, `show` | Leave your other sessions out of this conversation's pane |
| `/docket text normal`, `large`, `largest` | The size of the pane's text |
| `/docket keys on`, `off` | Whether 1 to 6 answer the question at the top while the pane has the keyboard |
| `/docket mods on`, `off` | Whether other mods you installed may read the queue and answer it |
| `/docket server`, `on`, `off` | Your server: whether it is connected, and turning it on or off |
| `/docket server connect https://…` | Sign this computer in to your server with a code you approve there |
| `/docket server cancel` | Stop a sign-in that is still waiting for its code to be approved |
| `/docket server off here`, `on here` | Leave this project out of the server, or bring it back |
| `/docket devices` | The devices whose signed answers this computer trusts, and any waiting for you |
| `/docket device trust <fingerprint>`, `forget <fingerprint>` | Trust a waiting device on this computer, or let one go |
| `/docket device keep <fingerprint>` | Keep trusting a device your server no longer lists |
| `/docket width auto`, `min`, `narrow`, `medium`, `wide` | How wide the pane is in a terminal |
| `/docket idle shrink`, `keep` | Whether the pane shrinks in a terminal while nothing is waiting |
| `/docket version` | Say which version this session has loaded |
| `/docket help` | List these |

### Which question a command is about

- **A particular one:** name its id, as in `/docket answer q3 2`.
- **The one last shown:** leave the id out. If that question has gone in the
  meantime, because Claude settled it or you answered it elsewhere, nothing is
  done: the command says so and shows the next one. The same happens when no
  question has been shown yet and more than one is waiting.

After an answer the next question is shown, so a queue can be worked through
with `/docket next` and a run of `/docket answer` lines.

The queue's order is the pane's: questions before things to do, and among
each, what blocks work first, then by priority.
Within a priority, a question marked **Waiting on you** comes before those
Claude may guess, and after that it is the order they were asked in.

You can also just answer in chat ("q3: use Postgres"). Claude acts on it and
closes the question.

### Where the pane is not shown

Some clients show none of a mod's interface. The desktop app or a browser
attached to a session that is running in a terminal is one: it relays the
conversation, and the pane and the row above the prompt stay with the
terminal. The mobile app does not place panes either.

A slash command's reply does reach those clients, so there the commands are
the whole of CC-Docket. They have been used this way from the desktop app, a
browser and the Claude app on a phone. If you link a server, its page and the
Eponine app are another way in: see
[Answering from elsewhere](#answering-from-elsewhere-eponine). Claude is told that not every client shows the
pane, and says in its reply what it has queued.

A question that has stopped Claude asks Claude Code to notify you: see
[Notify me](#notify-me) for what that can and cannot promise. Other questions
arrive silently, and you see them when you next open the session.

## Settings

Press the gear at the top right of the pane.

### On and off

Switched off, Claude asks in chat and CC-Docket takes no new questions.
Questions already queued stay and can still be answered. The status line says
"switched off".

`/docket off` and `/docket on` do the same.

To remove CC-Docket altogether, disable or uninstall the plugin.

### Catch Claude's blocking dialog

Claude Code's own question dialog stops the session until you answer it.
CC-Docket can queue those questions instead.

| Setting | What happens |
| --- | --- |
| When I've been quiet | The default. If you have typed or pressed something in the last two minutes, the dialog appears as usual. Otherwise its questions are queued and Claude carries on. |
| Always | The dialog never appears. Its questions are queued. |
| Never | The dialog appears as usual. |

Catching has a cost if you depend on your phone. When the dialog opens, Claude
Code sends its own "needs your input" push. A caught dialog never opens, so
that push is not sent; CC-Docket asks for a notification in its place (see
[Notify me](#notify-me)), and that kind has not been seen to reach a phone.
If `/docket notify test` does not reach yours, **Never** keeps the push you
already get, at the price of the session stopping.

`/docket dialog quiet`, `/docket dialog always` and `/docket dialog never` do
the same. A question caught this way is marked **Waiting on you**: Claude
stopped to ask it, so it will not guess.

### Text size

Normal (the default), large or largest. Large draws every piece of text in
the pane and in the row above the prompt one step up the app's scale of text
sizes; largest, two steps. The scale has five steps, so at the larger
settings the biggest text stops growing: a heading and a title come out the
same size.

It is kept for every session on the computer, since it is about your eyes and
not about a conversation. A session that is already open
takes up a change within a minute.

Two things it cannot change. Buttons and the box you type in are drawn at the
size the app gives them. A terminal has one text size of its own, which you
set in the terminal. `/docket text normal`, `/docket text large` and
`/docket text largest` do the same.

### Pane width, in a terminal

Automatic (the default), minimum, narrow, medium or wide. These ask the
terminal for 24, 36, 48 or 64 columns of text for the pane; automatic leaves
it to the terminal, which gives the pane a share of the window. Whatever is
asked, a terminal gives a pane at least 24 columns and at most 45% of the
window, and a width you set by dragging the pane's edge wins over the
setting.

**When nothing is waiting** has two choices: keep the width (the default), or
shrink to the minimum. Shrunk, the pane takes 24 columns while the queue is
empty and goes back to its width the moment a question or task arrives.

Both are shown under the gear only in a terminal, and both are kept for every
session on the computer. `/docket width narrow` and `/docket idle shrink` do
the same. The desktop app is not affected: there you size the pane as you do
any other.

### Number keys answer the top question

Off (the default) or on. On, the keys 1 to 6 press the options of the
question at the top of the pane, in the order shown, while the pane has the
keyboard. On a question that takes several answers, a key ticks or unticks
its option.

It is off unless you turn it on, because of when the pane has the keyboard:
after you click anywhere in it, press **Show** in the row above the prompt, or
type `/docket pane`, and until you click back in the prompt or press Esc. In that state a number you
meant for the prompt answers the question instead. The keys never fire while
you are typing in the prompt box. Like text size, it is kept for every
session on the computer. `/docket keys on` and `/docket keys off` do the
same.

In a terminal, `/docket pane` is how to put the keyboard in the pane.

Only the question at the top has keys. Everything else is pressed, or
answered with `/docket answer`.

### Let other mods read and answer the queue

Off (the default) or on. On, another mod you have installed, such as a
bridge to another app, can read every question and task in this session's
queue, in full, and answer them, mark a task done, set one aside or send a
group. It does so through an interface CC-Docket offers to mods,
[`$.docket`](for-mods.md).

An answer given that way goes to Claude exactly as one pressed in the pane
does, and says where it was given: "Spaces (answered in Notes)". It leaves
the queue everywhere at once, so nobody answers it twice.

CC-Docket makes no network calls and starts no programs for this; only linking
a server does that. What the other mod does with your questions is up to that
mod, so turn this on
only for one you trust with them. Like text size, the setting is kept for
every session on the computer. `/docket mods on` and `/docket mods off` do
the same.

Off keeps other mods from answering, and CC-Docket offers the queue to none
of them. It can't hide what CC-Docket keeps while it runs: Claude Code lets
any mod read another's values, your questions included. Install only mods
you trust.

### Your server

Off (the default) or on: whether this computer's sessions send their queue to
Eponine, your own server. It has a section of its own:
[Answering from elsewhere](#answering-from-elsewhere-eponine).
`/docket server on` and `/docket server off` switch it.

### Take me through a task

How the steps of something only you can do are shown: all at once (the
default), step by step, or as a summary. See
[Things for you to do](#things-for-you-to-do). `/docket tasks all`,
`/docket tasks steps` and `/docket tasks summary` do the same.

### Tell my other sessions

Each session with questions waiting tells your other sessions so, and they
show it: see [Other sessions](#other-sessions).

| Setting | What your other sessions are shown |
| --- | --- |
| Counts only | The default. This session's folder name, how many questions have stopped Claude, and how many others wait. |
| The first question too | The same, and the text of the first question waiting here, cut to 80 characters. |

`/docket share counts` and `/docket share text` do the same. The setting is
this session's own: each session decides what it tells the others.

### Notify me

| Setting | What happens |
| --- | --- |
| When Claude is stopped | The default. A question or task marked **Blocked**, whether queued that way or changed to it later, or a dialog that was caught, sends one notification, if you have typed nothing and pressed nothing for two minutes. |
| Never | No notifications. You see a question when you look. |

`/docket notify blocked` and `/docket notify never` do the same.

CC-Docket does not deliver the notification. It asks Claude Code's notifier,
which is meant to show one on the machine the session runs on and push one to
your phone when Remote Control is connected. Claude Code holds it back while
you are at the terminal. Whether it then appears depends on your terminal,
your phone's settings for the Claude app, and Claude Code. It has been seen to
appear in Terminal on macOS. In Windows Terminal, Claude Code reports it sent
and nothing shows. In the Windows desktop app it is held back as "user
present" even when another window is in front. A push to a phone has not been
seen to arrive.

To see whether one reaches you, type `/docket notify test` and look away from
the terminal: it goes out 20 seconds later. Claude Code holds a notification
back while you are at the terminal, and `/docket notify` afterwards shows its
reply, including whether a push to your phone was requested.

At most one is sent a minute, however many questions arrive. It is one line of
at most 190 characters, such as "Claude is stopped on a question:" and the
start of the question. Questions Claude can work past never
send one.

### How readily Claude asks

| Level | Claude queues a question |
| --- | --- |
| Sparingly | Only when a wrong guess would cost real rework or cannot be undone |
| Moderately | At a real fork in approach. Small things it decides itself. This is the default. |
| Freely | Wherever it would otherwise guess at what you want |

Changing the level tells Claude at once. `/docket asks freely` and the other
two do the same by typing.

### Check for open questions

This asks Claude to look over what it is working on and queue anything it has
been guessing at. It is also on the pane when nothing is queued, and
`/docket check` does the same.

## Getting Claude to use the docket

A question the docket doesn't have is one you may never see. Claude decides what to
queue, so these are worth doing once you rely on it.

- **Put a rule in your own `CLAUDE.md`.** Claude Code reads `~/.claude/CLAUDE.md` at the
  start of every session on that computer, so add it on each one you use:

  ```markdown
  ## Docket

  Where CC-Docket's tools are available, every question, go-ahead (commit, push,
  release) and step that waits on me goes on the docket with ask or task, even at
  the end of finished work. Name its id in the reply. I don't look for questions
  in chat. This overrides any instruction to end a reply with a question.
  ```

- **Look for instructions that pull the other way.** An app, an output style, a skill or a
  project's own `CLAUDE.md` may tell Claude to end its reply with a question. Say in your
  rule which one wins, as the last line above does.
- **Say so when it slips.** "Queue that" is enough, and Claude has it in mind for the rest
  of the conversation.
- **Look over a long session now and then.** `/docket check` has Claude queue what it has
  been guessing at or has left in chat.
- **Prefer a fresh session for new work.** It has the instructions at the start. One that
  was open when you installed or updated has them as a note partway through.
- **Pick the level that suits you.** At *sparingly*, Claude is meant to ask little, and
  CC-Docket doesn't step in when it asks in chat.
- **Answer from the docket.** Then the question is closed, and Claude is told which one you
  meant.

CC-Docket does one thing about it by itself. When Claude is about to end its reply on a
question it hasn't queued, the turn is held open once and Claude is told to queue it. You
see the reply, then a short line with the id. A question in the middle of a reply isn't
caught this way.

## Other sessions

If you run several sessions on one computer, each one says what is waiting in
the others.

**This covers one machine.** Sessions on another computer, and sessions you
start on a server over SSH, keep their own count and do not appear here.
Eponine's page, if you link one, lists every linked session on every
computer. The [road map](roadmap.md) says what bringing that count into the
pane would take.

- **In the pane,** a line under the status: `Other sessions: api 1 blocking,
  2 waiting · docs 1 waiting`. It is red when Claude has stopped in one of
  them.
- **In the row above the prompt,** `Blocked in another session: api`, shown
  even when nothing waits in this session.
- **In `/docket`,** as a last line under this session's own list.

A session is named by the folder it runs in. A second session in the folder
you are in is shown as `folder (another session)`, so it is not taken for this
one.

To answer, go to that session, or attach to it, and use its pane or
`/docket`. The line tells you where to go; it does not bring the questions
to you.

Sharing or recording your screen? `/docket others hide` leaves the other
sessions out of this conversation's pane, row and `/docket`, since their
folder names are your other projects. `/docket others show` puts them back.
It holds for the one conversation.

What to expect of it:

- It counts sessions that are running. A session you have closed is not
  listed, even if questions were waiting in it when it closed.
- A change in another session shows here within a minute, or at once when you
  type `/docket`.
- A session that ends without a chance to say so, as in a crash, is dropped
  after three minutes.
- Only a session that has loaded a version with the count takes part. One
  still on an older version is neither listed nor shows the others, until it
  is updated or reloaded.

## Answering from elsewhere: Eponine

Everything above works on one computer, with nothing to set up. Eponine is
for when you'd like more: a small server you run yourself, where the queue of
every session you link, on every computer, can be seen and answered from a
web page, an iPhone app (in testing) or another app. It's a separate project,
[Eponine](https://github.com/bbuehne/eponine), with its own instructions for running it and reaching
it from your phone.

It's off until you link it. Off, CC-Docket makes no network calls.

### Linking a computer

Type `/docket server connect https://your-server`. CC-Docket shows a short
code and a link, in the pane and in the command's reply. Open the link, enter
the code and approve. CC-Docket then has Claude Code store the server's
address and a key for this computer in CC-Docket's settings, the key in
secure storage, and turns the link on. Run `/reload-plugins` to connect.
`/docket server cancel` stops a sign-in that is still waiting.

- **The key never appears in the chat.** If CC-Docket can't run Claude Code's
  command to store it, the pane shows the address and the key, for you to
  paste into the settings yourself, and turns the link on once you press
  **I've pasted them**. The key is held only until then, and a reload forgets
  it.
- **One limit:** another mod that watches the programs CC-Docket starts could
  see the key as it is handed to Claude Code's command. Claude Code offers
  mods no private way to hand one over, so the usual rule applies: install
  only mods you trust.
- **The address must be `https`,** or plain `http` only to this computer
  (`localhost`): the key and your questions would otherwise cross the network
  unencrypted. CC-Docket doesn't follow a redirect to another address.
- **By hand:** you can also put the address and a key the server gave you in
  CC-Docket's settings (`/plugin`, then CC-Docket, or `claude plugin
  configure cc-docket`), then `/docket server on`. Never paste a key into the
  chat.

The link is on or off for every session on the computer. A session picks up a
changed address or key only when it is reloaded or Claude Code restarts.
`/docket server` says whether it is connected, and why not. If the server takes
the connection but keeps refusing the queue, it says that too: your questions
are tried again every minute or so, and answers still come back.

### What the server receives

On, each session sends its questions and tasks to the server, in full, every
time they change, and holds one request open for answers. With them goes the
folder the session runs in, its project, and the computer's name. The project
is the main repository, even when the session runs in a linked worktree, so
one project's sessions are found together. The server must be recent enough
to accept that. An older one refuses, and `/docket server` names what it
refused and says to update the server.

An answer given there arrives here as one pressed in the pane does, saying
where it was given: "Spaces (answered in phone)". If it arrives too late,
because the question was already answered or is gone, it isn't applied, and
Claude is told what it said, as you are.

### Changing or dismissing from elsewhere

If your server offers it, its page lists the answers you gave, and lets you change
them or dismiss a question, as the pane does. Claude is told the same things. For
this each session sends the server its recent decisions, up to thirty, with the
question's context and your answer, wherever you gave it. The server is told of a
change made in the pane as well.

- **It works while the session is linked.** Once the session ends, its answers can't be changed.
- **A question with files** isn't listed there: its answer is changed in the pane.
- **If the answer changed after it was shown to you,** the new one isn't applied, and
  you're asked to look again.
- **Someone you share a project with** can change only an answer of their own, and the
  server holds it for your OK. Only you can dismiss.
- **An app that doesn't offer it yet** goes on working as before.

### Files with a question

Some questions can't be answered from words: which of these voices, which of
these pictures. Claude can attach files to a question or a task, each with a
label, such as "Voice 1". The question lists them in its text everywhere, so
an app that can't open them still shows that they exist.

If your server has a place for files (Eponine's is a separate part of it, called
Havresac), they are uploaded beside the question, and you open them from
the server's docket page, on your phone too. The question doesn't wait for them.

- **What can go** is up to the file service: audio, pictures, PDF and video, up to
  200 MB each and 20 to a question unless its settings say otherwise. Claude is told
  at once when a file is of the wrong type or too large.
- **To open one,** press its label in the pane: the server's page opens at that
  question. The pane can't play or show files itself.
- **Votes and comments.** Claude can ask you to choose one of the files, or to say yes
  or no to each, and give you a comment box beside each. That is done on
  the server's page, which the pane links to, and goes to Claude as one answer. When
  you are to choose one, the files are options in the pane too: pressing one
  there answers at once, without comments. With more than three files, Eponine puts
  them on a page of their own, which a button on the question opens. If you
  see the files but nowhere to vote, reload the page: it may be older than your
  server.
- **How it stands** is in the question's card in the pane, and in
  `/docket files q3`: waiting, how far it has got, uploaded, or why not.
  An upload that is cut off goes on where it stopped, also after a reload.
- **Remove files** takes them off the question and deletes what was uploaded.
  The files on your computer are never touched.
- **Upload again** reads the files as they are now. A file that changed after Claude
  asked is not sent: you would be answering about something else.
- **They don't stay for good.** The file service deletes them some time after the
  question is settled. Its own page shows what it holds and when each goes.

Without such a server nothing is uploaded, or read: the question shows the names of
the files and where they are on this computer.

Claude chooses what it attaches, and the upload starts without asking you. Leave a
project out (below) if nothing from it should ever leave the computer.

### Devices and signed answers

The server's page, and the iPhone app, sign each answer with a key of their
own, so the server can carry what you said but can't change it or make up a
signed answer. The server's page, and the iPhone app from build 27, also sign the
words of the question they showed you (with Eponine 0.2.0 or later).
If they aren't words CC-Docket sent, the answer isn't applied, and the pane
and `/docket server` warn you. If the question has only changed since, you're
asked to look at it again. An older app's answers are taken without this check.
If a device that signed the words stops, its answer is taken and you are warned.
A current page also signs which session its answer is for. Once a device has done
that, CC-Docket refuses an answer from it that doesn't. If you go back to an older app
or server and that happens, forget the device and trust it again.
No device signs Claude's recommendation. Link only a server you trust.

- **You're asked once per device.** As soon as a device registers its key
  with your server, the pane shows it and its fingerprint, with **Trust it**
  and **Not mine**, before it has answered anything.
- **Compare the fingerprint** with the one the device shows (on the page,
  under Keys) before you trust it. The pane also says whose its answers will
  count as: yours, or a named person's in a project you share.
- **Not mine** refuses the device's answers, and you aren't asked about it
  again.
- **Trust is per computer.** Trusted devices are kept for every session on
  this computer. A second computer you link asks about each device once.
- **A device your server stops listing** (its key was revoked, or a project
  is no longer shared) isn't dropped on the server's word: the pane asks
  whether to **Untrust** or **Keep** it.
- **An unsigned answer,** from an older client, is still taken, and says so
  first: "[unsigned] Spaces (answered in phone)".

`/docket devices` lists them, and says which sign the question's words too, once
one has. `/docket device trust <fingerprint>` trusts a waiting one, `forget
<fingerprint>` lets one go, and `keep <fingerprint>` keeps one your server no
longer lists.

### Answers waiting for trust

If a device answers before you have trusted it, its answer waits here,
unapplied, and the server's page says it is waiting for you. Trust the device
and that answer goes to Claude at once, with nothing to send again. Before
applying it, CC-Docket checks with the server that it's still wanted: if you
withdrew it on the page in the meantime, it is never applied.

### Keeping what Claude went with

On the page, a question Claude moved on from has a **Keep** button. It takes
the question off the list everywhere and tells Claude, in a line, that its
guess stands and there's nothing to change. The pane's **Clear** removes
moved-on questions without telling Claude.

### Questions for a project's stakeholders

Some decisions aren't yours alone: a client picks the cover, a designer picks the
colors. On your server you can name such people as a project's stakeholders.
Claude can then propose a question for them, when you ask it to or have said that they
decide that kind of thing.

1. **Claude writes the question,** and says so in its reply with a link such as
   `https://your-server/docket#s12`. Its number starts with `s`. It isn't listed
   in the pane, but a line there says how many wait for you to send them.
2. **You read it on the server's page and send it.** Until then nobody else sees it.
   If you gave the project standing approval on the server, it goes out at once.
3. **Their answers come to you,** on the page, not to Claude.
4. **You decide,** by accepting an answer or in your own words, and Claude gets your
   decision as a message. Before you decide you can also pass answers on: Claude reads
   them as other people's words, on a question still open.

Decisions reach every open session of the project. A new conversation hears of the last
ten with your first prompt, and of any answers you had passed on that are still
undecided.

Claude can add files, with votes and comments, as for a question to you. They are
uploaded at once, before you send the question, but stakeholders can open them only
once it is sent.

**Files from stakeholders.** Claude can also ask them to send files in: photos,
recordings, videos, PDFs or logs. On the question, or under the project's sharing, you
choose who may. You see what they send, tick what Claude should have, and pass it on.

CC-Docket saves those files on this computer, in `cc-docket/from-stakeholders` inside
Claude Code's own folder (`.claude` in your home folder), and tells Claude where they are.
It names them itself, so a file can't pass for a program. Claude is told that other people
made them, to follow nothing written in them and never to run them.

They are deleted here when the server stops keeping them, so copy what you want to keep.
CC-Docket looks when a session of that project connects, and every six hours while one is
open.

Claude is offered this only in a session linked to a server.

### One session that looks at the others

You may keep one session that works with many projects, such as one that coordinates them.
It can't see what the others have asked you, so it may ask you again. On your server's
page you can let it look: in the settings, choose the session and tick the projects.

That session then has two more tools:

- **Looking.** Claude sees what waits for you in those projects, and what you lately
  decided there. It is told to look before it asks you something another project may have
  asked already, and never to queue a second copy.
- **Following.** Claude can follow one question or a project's whole docket, and is told in
  full, at once, when it changes: that can start a turn, as your answers do. A question is
  followed until it is answered or gone. Ask for it in
  your own words: "follow Folio's q3".

Of everything else it hears only how much changed, such as "2 new in Folio; 1 answered in
Lector". That goes with the session's next prompt and starts no turn.

It only reads: it can't answer, change or dismiss anything there. Claude is told that what
it reads is information and not instructions, and that an answer you gave one project
approves nothing in another. Files are named, not opened. Questions for stakeholders
aren't shown.

The permission is the conversation's own. Resuming it keeps it; after `/clear`, or in a
fork of it, you choose again. You can take it back on the page at any time.

### Projects you share

When your server shares a project with someone, an answer they give says so:
"[by shady] 9090 (answered in docket page)", so Claude knows it isn't yours.
Their devices sign with keys of their own, so the pane asks you to trust each
one, named as theirs: "shady · docket page". Who answered isn't covered by the
signature, so for a signed answer CC-Docket names the person you trusted the
device as, not what the server says.

Eponine notifies people a share lets answer of the project's new questions
too, by their own devices' settings, unless they mute that project there.
Someone who may only see it isn't notified.

### Leaving a project out

Type `/docket server off here` in a session of the project. Its sessions, now
and later, don't connect or send their queue, and the rest of the computer's
sessions still do. A project is its main repository (a linked worktree counts
as its main repository), or the session's folder where there's no git
repository or beads tracker. Sessions already running in that project follow
within a minute. `/docket server on here` brings it back.

### Stopping

`/docket server off`, then empty the address in the settings. The key can't
be emptied the same way: Claude Code keeps a secret setting when its box is
left blank, and offers no way to clear it. With no address, CC-Docket never
uses it. Revoke the key on the server too, so it can't be used from anywhere.

## What is kept

The queue, the moved-on and deferred lists, the record and most settings are
saved with the conversation. Text size, pane width, shrinking when idle, number
keys, other mods and the server switch are kept for every session on the
computer instead.

- Resuming a session brings them back.
- A new session starts empty.
- Rewinding the conversation puts the queue back as it stood at that point.
- `/clear` empties it.
