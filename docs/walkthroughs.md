# Walkthroughs

Eleven situations, each from start to finish: what you do, what Claude does, and
what the pane or `/docket` shows.

The project is made up: a small web service for a library's book catalogue.
The questions and Claude's replies are examples, so yours will be worded
differently. The labels, buttons and commands are the real ones.

| If you want to see | Go to |
| --- | --- |
| The basic loop | [1. You leave a long task running](#1-you-leave-a-long-task-running) |
| What Claude decided while you were gone | [2. You come back to decisions made without you](#2-you-come-back-to-decisions-made-without-you) |
| A question Claude must not guess | [3. Claude needs an answer it must not guess](#3-claude-needs-an-answer-it-must-not-guess) |
| Several questions answered at once | [4. Claude needs several answers before it can start](#4-claude-needs-several-answers-before-it-can-start) |
| Working with no pane | [5. You check in through the Claude app](#5-you-check-in-through-the-claude-app) |
| The blocking dialog being caught | [6. Claude opens its question dialog while you are away](#6-claude-opens-its-question-dialog-while-you-are-away) |
| A helper agent's question | [7. A subagent has a question](#7-a-subagent-has-a-question) |
| Not answering | [8. You do not want to answer yet, or at all](#8-you-do-not-want-to-answer-yet-or-at-all) |
| Something only you can do | [9. Claude needs you to do something](#9-claude-needs-you-to-do-something) |
| Answering away from the computer, with a server | [10. You answer from your phone through Eponine](#10-you-answer-from-your-phone-through-eponine) |
| A new phone or browser answering | [11. A new device asks to be trusted](#11-a-new-device-asks-to-be-trusted) |

Walkthroughs 1 to 9 need nothing but CC-Docket. 10 and 11 need
[Eponine](guide.md#answering-from-elsewhere-eponine), a server of your own.

## 1. You leave a long task running

**The situation.** You ask for something that will take a while and go to do
something else.

1. You type: "Add user accounts to the catalogue service: sign-up, login and
   a reading list per user. Write tests."
2. Claude starts work. A few minutes in it has to choose how to store
   passwords' reset tokens, and nothing in the project says. It queues a
   question and keeps going. Its reply says so in a line:

   > Queued q1: should reset tokens expire after 1 hour or 24? I'm going with
   > 1 hour unless you say otherwise.

3. The pane shows the question. The row above the prompt reads
   `1 question waiting · 1 new`.

   ```
   CC-Docket
   1 question waiting

   ● 2m · q1
   Should password reset tokens expire after 1 hour or 24?
   The service has no policy yet. Shorter is safer; longer is kinder to
   people who read email late.
   Claude would pick: 1 hour · Safer, and easy to lengthen later.
   [ 1 hour · Claude's pick ]  [ 24 hours ]
   Or type your own answer
   [ Let's discuss ]  [ Defer ]  [ Dismiss ]
   ```

4. You come back, read it, and press **24 hours**.
5. The card leaves the pane. Claude receives your answer as a message from
   the plugin, changes the expiry, and says it has.

**What to notice.** Claude did not stop at step 2. Your answer at step 4 joined
the work in progress; you did not have to wait for Claude to finish a turn.

## 2. You come back to decisions made without you

**The situation.** You were away longer, and Claude stopped waiting on some
questions.

1. While you are out, Claude queues three questions, each one it is allowed
   to guess. After working past them for a while it goes ahead on its own
   picks and records each.
2. You return. Nothing is waiting, so the pane opens the **Moved on** list
   for you, and the status line says how many Claude decided without you.

   ```
   CC-Docket
   3 decided without you

   Moved on                                            [ Clear 3 ]
   ● q2  Usernames: case-sensitive or not?
         Claude went with: not case-sensitive
   ● q3  Reading list: allow duplicates?
         Claude went with: no, adding a book twice does nothing
   ● q4  Rate-limit login attempts?
         Claude went with: yes, 5 a minute
   ```

3. Two are fine. You disagree with q3, so you open it and type "allow
   duplicates, people re-read books".
4. Claude is told what it had assumed and what you said, and reworks the
   reading list to match.
5. You press **Clear** to remove the two you agreed with. Claude is not told,
   because it already went ahead.

**What to notice.** A decision in **Moved on** is still a question. Answering
it later is how you overrule it.

## 3. Claude needs an answer it must not guess

**The situation.** A wrong guess would be costly, so Claude asks and works on
other things.

1. Claude is about to write a migration that drops an old table. It queues the
   question marked so that it will not guess, and carries on with the tests.
2. The pane shows it at the top, in red:

   ```
   ● Waiting on you  Hard to undo  Holds up: the migration step · 6m · q5
   OK to drop the legacy_users table? It still has 212 rows.
   [ Yes, drop it ]  [ No, keep it ]
   ```

3. Later Claude runs out of other work. It changes the question to say that
   work has stopped. The pane's first tile now counts a blocker, the status
   line reads `1 thing blocking work`, and the label on the card becomes
   **Blocked**. If you have been away for two minutes, CC-Docket also asks
   Claude Code to notify you. The [guide](guide.md#notify-me) says where that
   has and has not been seen to arrive.
4. You press **No, keep it**. Claude writes the migration to leave the table
   alone, and continues.

**What to notice.** There are two different states here. **Waiting on you**
means "I'll work around this, but I won't guess". **Blocked** means "this
piece of work has stopped". Claude never moves on from either without your
answer.

## 4. Claude needs several answers before it can start

**The situation.** You ask for something where a few decisions depend on each
other.

1. You type: "Set up the data layer for the catalogue."
2. Claude queues three questions as one group, because the answers affect
   each other, and says what it needs.
3. The pane shows them together:

   ```
   ● Data layer · 3 questions · 0 answered ▾
   Answered together, sent as one message.
     ● Waiting on you  Which database?                         ▸
     ● Waiting on you  Use an ORM or write SQL by hand?        ▸
     ● Waiting on you  Where do migrations live?               ▸
                                              [ Send what I have ]
   ```

4. You open the first and press **Postgres**. It is marked **Answered** and
   shows your choice. Nothing is sent yet, and you can change it.
5. You answer the second. You are not sure about the third.
6. You press **Send what I have**. Claude gets the two answers in one message
   and starts on what they settle. The third question stays.

**What to notice.** If you answer all of a group, it is sent by itself as one
message. **Send what I have** is for when you want Claude to start on a
partial answer.

## 5. You check in through the Claude app

**The situation.** The session is running in a terminal at your desk. You are
somewhere else, attached by Remote Control from the Claude app on your phone.
No pane is drawn there.

1. You type `/docket`.

   ```
   CC-Docket: 3 waiting
   - q5 · Waiting on you · OK to drop the legacy_users table?
   - q6 · High · Which email service for password resets?
   - q1 · Low · Should reset tokens expire after 1 hour or 24?

   /docket next shows the first one. /docket help lists the commands.
   ```

2. You type `/docket next`. It prints q5 in full, with its options numbered.
3. You type `/docket answer 2`. The reply confirms what was sent and shows
   the next question, q6, the same way.
4. q6 needs words, not a number. You type
   `/docket answer use the one we already pay for, Postmark`.
5. You do not care about q1 right now. You type `/docket defer`.
6. `/docket` now reports `0 waiting · 1 deferred`, and names q1 as deferred.

**What to notice.** You never named a question. `/docket answer` acts on the
one last shown, and after each answer the next is shown. To go straight to
one, name it: `/docket answer q1 1`.

This needs nothing but CC-Docket. With a server of your own linked, its page
shows the same queue with buttons, from every session at once: see
[10](#10-you-answer-from-your-phone-through-eponine).

## 6. Claude opens its question dialog while you are away

**The situation.** Claude uses its own built-in dialog, the kind that stops the
session until you answer.

1. You have not typed or pressed anything for ten minutes.
2. Claude calls its question dialog with two questions.
3. CC-Docket steps in. The dialog is not shown. Its two questions are queued
   as a group, each marked **Waiting on you**, and Claude is told to carry on
   with whatever does not depend on them.
4. Claude continues with other work, or stops and says what it is waiting
   for if there is none.
5. You return and answer them in the pane, as in walkthrough 4.

If you had typed something in the last two minutes, step 3 would not happen:
the dialog would appear as usual, because you are plainly there.

**What to notice.** This is a setting. `/docket dialog always` queues the
dialog every time; `/docket dialog never` leaves it alone. If you rely on your
phone to tell you Claude needs you, read the note on this setting in the
[guide](guide.md#catch-claudes-blocking-dialog) before leaving it on.

## 7. A subagent has a question

**The situation.** Claude hands the test suite to a helper agent while it
writes the API. The agent hits something it cannot decide.

1. The agent needs to know whether tests may use the real database. It cannot
   wait for you, so it queues the question and finishes, telling Claude it
   was held up on that.
2. The pane shows the question with who asked:

   ```
   ● Waiting on you  Holds up: the integration tests · Asked by test-runner 3f9c2a1b · 4m · q7
   May the integration tests use the real database, or must they use a copy?
   Why it needs you: a wrong choice could delete catalogue records.
   [ Real database ]  [ A copy ]
   ```

3. Because the agent has finished, Claude decides what becomes of the
   question. It still needs your answer, so it keeps it open. The card now
   also says **Asker finished · Claude holds this**.
4. You press **A copy**.
5. Claude starts the test work again with that answer.

Meanwhile the agent made two smaller choices by itself. They are under
**Moved on**, on one line for that agent, and you can open the line to read or
overrule them.

**What to notice.** You did nothing special at step 4. Who asked changes what
Claude does with the answer, not what you do.

## 8. You do not want to answer yet, or at all

**The situation.** A question is in the way, but answering it now is not the
right thing.

- **You need to talk it through.** Press **Let's discuss** (or type
  `/docket discuss`). The question stays, and Claude is asked to lay out the
  trade-offs in chat. When you reach an answer together, Claude removes the
  question.
- **Not now.** Press **Defer** (or `/docket defer`). The question leaves the
  list and the counts, and Claude is told you will answer later. Meanwhile it
  goes ahead on its own judgement if the question was one it may guess, and
  works around it if not. The question is on the **Deferred** line when you
  want it; **Bring back** or `/docket back q3` returns it.
- **It does not need you.** Press **Dismiss** (or `/docket dismiss`). The
  question is removed without an answer. Claude is told, and goes on without
  one, or leaves out what depended on it.
- **Claude is asking too much, or too little.** Open the gear and change how
  readily it asks: sparingly, moderately or freely.
- **You think Claude has been guessing.** Press **Check for open questions**.
  Claude looks over what it is doing and queues anything it has been unsure
  of.

**What to notice.** Defer and Dismiss both clear the question from your view,
and Claude is told of both. A deferred question is kept, to be answered later.
A dismissed one is over, unless you press **Answer** beside it under **Recent
decisions**.

## 9. Claude needs you to do something

**The situation.** The work is ready to ship, but the pull request needs your
approval and your merge. Claude cannot do either.

1. Claude queues it as a task and carries on with the release notes. Its reply
   says so:

   > Queued t1 for you: merge pull request 42. I'll keep going on the notes.

2. The pane shows it under its own heading, below any questions:

   ```
   For you to do · 1 task ▾
   ● Waiting on you  For you to do  Merge pull request 42          ▸
   ```

3. You have the setting on **Step by step**. You open the task:

   ```
   ● Waiting on you  For you to do  Holds up: the release · 3m · t1
   Merge pull request 42
   The release branch cannot be cut until it is in.

   Step 1 of 3
   Open pull request 42 on GitHub.

   Claude will check: I will look for the merge commit on main.

   [ Done, next step ]  [ I'm stuck on this step ]
   A note for Claude, if you like. Never a password or key
   [ Can't do this ]  [ Let's discuss ]  [ Defer ]
   ```

4. You do step 1 and press **Done, next step**. Step 2 asks you to approve the
   review, and you cannot find where. You press **I'm stuck on this step**.
5. Claude answers in chat with where the button is. The task is still in the
   pane, on step 2.
6. You finish the last step, type "merged as #57" in the note, and send it.
7. Claude is told it is done, looks for the merge commit as it said it would,
   finds it, and cuts the release branch.

Had you lacked the permission to merge, **Can't do this** would have told
Claude so, and it would have looked for another way or said plainly that the
release was not cut.

**What to notice.** Nothing was answered here. A task ends in one of two ways:
you did it, or you could not. And Claude checked, where it could, before
building on your word.

## 10. You answer from your phone through Eponine

**The situation.** You run Eponine on a machine of yours, reachable from your
phone over https, and this computer is linked to it
(`/docket server connect`, once). You start a long task and leave the house.
Your phone has answered here before, so it is already trusted.

1. You type: "Move the catalogue's search to full-text search. I'm heading
   out; queue anything you need."
2. Twenty minutes in, Claude queues q7 and carries on:

   > Queued q7: index the book descriptions too, or only titles and authors?
   > I'm going with titles and authors unless you say otherwise.

3. The session sends its queue to your server, as it does each time the
   queue changes. On your phone, Eponine's page (or the app) lists q7 under
   this computer and project, with Claude's pick marked and a button for each
   option.
4. You press **Titles, authors and descriptions**. Your phone signs the
   answer with its own key and hands it to the server.
5. Within a few seconds, the session receives it, checks the signature
   against the device it trusts, and applies it. In the chat, Claude is told
   the answer as it would be from the pane, ending "(answered in" and the
   device you answered on, and adds descriptions to the index.
6. On your phone, q7 leaves the list.

**What to notice.** Nothing about the question changed: Claude queued it the
usual way. The server carried your answer, but the signature means it
couldn't have changed it or made one up. Had you answered after Claude moved
on, the page would have said so, and Claude would have been told what you
said, as it is from the pane.

## 11. A new device asks to be trusted

**The situation.** You open Eponine's page in a browser on a laptop for the
first time and sign in. The page makes a key for itself and registers it
with your server.

1. On your desktop, the pane shows a box at once:

   ```
   A device wants to answer here
   Its answers wait here, unapplied, until you trust it. Trust it only if
   the fingerprint matches the one the device shows (the docket page, under
   Keys).
   Safari on Mac: 7F3A-91C2-5D0E-B84F-22A6
   [ Trust it ]  [ Not mine ]
   ```

2. Before you get to it, you answer q8 from the laptop. The answer reaches
   the session and waits there, unapplied. The box adds `· 1 answer waits`,
   and the page on the laptop says the answer is waiting to be trusted.
3. On the laptop, you open the page's Keys and read its fingerprint. It
   matches.
4. You press **Trust it**. CC-Docket checks with the server that the waiting
   answer is still wanted, then applies it. Claude gets it as in 10; you
   don't send anything again.
5. Your other sessions on this computer stop asking about the laptop: trust
   is kept for the whole computer. A second computer you link asks about it
   once.

Had the fingerprints not matched, or had you never opened the page on a
laptop, **Not mine** would refuse that device's answers and never ask again.

**What to notice.** The server introduced the device, but it couldn't vouch
for it: you did, by comparing a fingerprint the server can't fake. That is
the whole of what stands between the server and your answers.
