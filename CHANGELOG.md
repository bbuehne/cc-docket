# Changelog

## Unreleased

This needs a linked server that takes feedback (an Eponine newer than 0.8.0).

- **Claude hears comments on your project's documents** that were sent from a reading app,
  such as one on an iPhone, and answers them with a new tool, `feedback_reply`. The
  sender sees the answer beside the passage.
- **Only you can ask for a change that way,** from a device you trusted on this computer,
  and only for the document you commented on. Everything else reaches Claude as a remark to
  weigh, marked with who wrote it.
- **A session tells such a server its GitHub repository** (`github.com/owner/name`, from
  `origin`), and the paths of the documents it has written, also of those Git ignores.
- **Only people you switch on can send any, and their comments wait for you on the server's
  docket page.** So do Claude's answers to them. A second switch, off at first too, lets
  both go straight through, and such a comment can then start a turn, as a remark.
- **A device that only comments can't answer questions,** also once you trust it.

## 0.15.0

These need a linked server that offers it.

- **One session you choose can look at other projects' dockets.** On your server's page you
  pick the session and the projects, such as for a session that coordinates them. Claude
  there sees what waits for you and what you lately decided, and is told to look before
  asking you something again. It can't answer or change anything.
- **It hears of changes with its next prompt.** A short note counts them by project.
- **Claude can follow one question there, or a project's whole docket.** It is then told of
  each change in full, at once, by a message that can start a turn.

## 0.14.2

This needs a linked server.

- **A session the app keeps ready is no longer listed on the server before it has a
  project.** The app holds empty sessions in `.claude/spares`, and each showed up as
  `spare-…`. One now connects when it is moved to a project, or as soon as Claude queues
  something in it. Sessions you open in a folder that is no project are listed as before.

## 0.14.1

This needs a linked server.

- **A session that comes to another project no longer takes that project's old decisions on
  stakeholder questions for new ones.** Since 0.13.2 a session opened in a folder of
  several projects goes by the one its shell is in. Each past decision there then reached
  Claude as a message of its own. Now they go once beside your next prompt, with the
  project's name, as in a new session.
- **Claude is no longer told that a question is still open while the decision on it is on
  its way.**

## 0.14.0

- **A reply that ends on a question Claude hasn't queued is held until it has had the
  chance to.** The turn goes on for a short step, in which Claude queues the question and
  names its id. Before, Claude was told once per conversation, afterwards, and only when
  the turn had been a long one. Not at the *sparingly* level.
- **Claude is told not to end a reply on an unqueued question at all,** even a single one,
  and that an app's instruction to end with a question doesn't change that. Running
  sessions are told at their next prompt.
- The guide has a new part, [Getting Claude to use the
  docket](docs/guide.md#getting-claude-to-use-the-docket), with a rule for your
  `CLAUDE.md`.

## 0.13.2

- **A session opened in a folder that holds several projects shows on the server under the
  one it works in.** 0.13.1 showed it under the folder it was opened in. It keeps that
  project's name until it works in another. A session opened in a project still goes by that
  project, wherever a `cd` takes it.

## 0.13.1

These need a linked server.

- **A session moved to another project shows under that project on the server.** The app
  can start a session in an empty folder and move it to the project you open. The server
  went on showing the first folder's name. A shell `cd` doesn't change the project.
- **A session moved into a project you left out sends nothing from there.** Before, its
  questions could go to the server for up to a minute. A session that belongs to a
  left-out project now also stays out when a `cd` takes it elsewhere.
- `/docket server on here` could be undone at once by a check that had begun before it.

## 0.13.0

These need a linked server running an Eponine newer than its 0.6.0 release. With an older
one, or none, nothing changes.

- **Change an answer, or dismiss a question, from the server's page.** What the pane's
  **Change** and **Dismiss** do can now be done there too. For that, each linked session
  sends the server its recent decisions, up to thirty: the question with its context and
  options, and your answer. Questions with files are left out, and changed in the pane.
- **A signed answer says which session it is for.** Once a device has signed that, an
  answer from it that doesn't say so is refused. An app too old to sign it goes on working.
- An answer changed in the pane is changed on the server too.

## 0.12.0

- **Change an answer you have given.** Under **Recent decisions**, **Change** beside an
  answer gives it again, and **Answer** does so for a question you dismissed. Claude is
  told the earlier answer too, and to rework what it built on it. Typed:
  `/docket change q3 2`. Each decision listed now shows its id.
- **Choices that are hard to undo are marked and never guessed.** Claude has to say of
  each question whether its choice can be undone. One that can't says so on its card, in
  the typed list, and in what a linked server or another mod shows. Before, a question
  Claude said nothing about was one it could guess.
- **Go with Claude's pick** is a button when the pick is in Claude's own words and not one
  of the options. In a group, one button lists Claude's picks for what you haven't
  answered, and a second press answers with them. It leaves out what is hard to undo.
  Typed: `/docket accept`.
- Claude is told when you dismiss a question, and whether to go on without an answer or
  leave out what depended on it. Before, it could go on waiting for one.

## 0.11.0

These need a linked server with Eponine 0.6.0 or later. With an older one, or none, nothing
changes.

- A vote or comments you give on a question's files after its session has ended reach the
  project's next session on the same computer, with the question and where the files are.
  Until now they waited for a session that didn't come back.
- Claude can ask a project's stakeholders to send files in, such as photos or a log. You
  choose who may, and which files Claude gets. Those are saved on this computer, and
  deleted again when your server stops keeping them.
- The pane says how many stakeholder questions wait for you to send them, with a link to
  the page.

## 0.10.1

- Several answers given from your phone or the server's page while Claude is in a long
  tool call are now all taken at once. Before, the first had to reach Claude before
  the next left the queue, so the rest stayed listed until the tool call ended.

## 0.10.0

Questions for a project's stakeholders, through your server.

- In a session linked to a server, Claude has one more tool: it can propose a question
  for the people who decide what is built, such as a designer or a client. You send it
  from your server's page, unless you have given the project standing approval there.
- What you decide reaches Claude as a message, and so do answers you pass on before you
  decide. A new conversation hears of the last ten decisions with your first prompt.
- Such a question can carry files, with votes and comments. That needs
  Eponine 0.5.0 or later; the rest works with 0.4.0.
- Without a server nothing changes: Claude isn't offered the tool.

## 0.9.0

Votes and comments on a question's files, and file names you can press.

- Claude can ask you to vote on the files of a question, choosing one or saying yes
  or no to each, and for a comment beside each file. You do it on your
  server's page and send it all as one answer. The pane links to it. An Eponine server
  needs its version of 24 December 2026 or later; with an older one, or none, you choose
  a file as an option or answer in words.
- An answer of several lines that is unsigned, or from someone else, reaches Claude
  with a bar between the lines. They ran into one another before.
- A file uploaded with a question is now a link in the pane: it opens that question on
  your server's page, with the file showing. Before, the pane linked to the
  whole list. A file's place on this computer is shown only while it isn't
  uploaded. `/docket files q3` gives both.

## 0.8.0

Files with questions, opened on your server's page, and taking back a held answer.

- Claude can attach files to a question or a task: voices to choose between, a
  picture to look at. The question lists them. With a server that has a place for files
  (Eponine's Havresac) they are uploaded, and you can open them on the
  server's page, from your phone too. The pane and `/docket files q3` show how the
  upload stands, and take files off again. Without one, nothing is read or sent, and the
  question says where the files are on this computer.
- An answer held for its group can be taken back: press **Take back** beside it,
  or type `/docket unanswer q3`. Before, you could only choose another.
- Words on the same line as three backticks are no longer lost from a question's
  context or a task's steps. A command written that way, such as
  ` ```npm run build``` `, vanished from the pane and from what a server was sent.
  It now shows, with a **Copy** button.

## 0.7.10

Fixes from a second review of the whole mod: answers that could be lost, presses
that could answer the wrong question, and tighter handling of what a server says.

- The docs now say that the iPhone app signs the question's words too, from
  build 27.
- If a device that signs the question's words stops doing so, you are warned.
  Its answer is still taken.
- When you send on an answer that was refused, Claude is now told whether its
  question is still queued. It was always told that the question had gone, so it
  could take an open question as closed.
- `/docket devices` says which of your devices sign the question's words too, once
  one has.

**Answers that could be lost**

- With a great deal waiting to be sent, an answer could be lost for good. Now
  what is only a help is dropped to make room for the answers. If there is still
  no room, the question comes back to the queue and you're told.
- An answer that Claude Code turned away was reported as sent to a command, a
  server or another mod. They now hear that it could not be delivered and that
  the question is back in the queue.
- `/docket answer q3: 2` works, as does a colon after any id a command names,
  such as `/docket done t1: merged`. The colon used to be taken as
  part of the id.
- A long answer or question is no longer cut through the middle of an emoji,
  which a server refused.

**In the pane**

- When a different question takes the top of the pane, its buttons do nothing
  for a moment, so a press meant for the last question can't answer the next.
- The send button says **Send your answer** when you typed one and ticked
  nothing. A task you said you can't do no longer has a tick in the record.
- After a compaction, Claude is told again how readily to ask, and whether
  CC-Docket is off, if you changed either.

**With a server**

- What no trusted device signed always reaches Claude marked "unsigned". That
  now includes the note that an answer was withdrawn. An item's id is passed on
  only if it looks like one.
  Before, a hostile server could put words of its own in front of Claude unmarked.
- A server can't make CC-Docket ask it again without pause, or fill the storage
  that remembers used answers.
- If your server keeps refusing the queue, `/docket server` says so instead of
  "connected".
- Trusting a device says whose its answers will count as: yours, or a named
  person's.
- Closing a session waits at most three seconds for the server.

**For contributors**

- The server's message formats are those of Eponine 0.3.0. Nothing CC-Docket
  sends or reads changed.
- The pane's drawing function, 1,160 lines long, is split into what is shown
  (`pane-view`), what a press does (`pane-actions`), and the lists and cards. It
  draws exactly what it did.
- 31 more tests, most from a second review of the whole mod.
- The guide, README and limits are corrected in about a dozen places where they
  didn't match the mod.

## 0.7.9

Waiting answers all survive a close, and answers are checked against the question.

- **An answer is checked against the question.** An answer given on your
  server's page now also carries a signed digest of the words it was given to.
  If CC-Docket never sent those words, it doesn't apply the answer, and warns
  you in the pane and in `/docket server`. If the question changed after you saw
  it, you're asked to answer again. This needs Eponine 0.2.0 or later.
  The iPhone app doesn't sign them yet; its answers are taken as before.
- Several answers waiting to be sent, as when you type them while Claude is
  busy, now all survive closing Claude Code. Only the first did; the others were
  lost.

**For contributors**

- The mod's one source file of 8,800 lines is now 37 smaller ones,
  and its settings are defined once, for the pane and for `/docket` alike. `docs/developing.md` says what is where.
- 30 more tests, most for what happens when something goes wrong: a server that
  refuses, a changed key, two presses at once, a full queue.

## 0.7.8

Links and Copy buttons in the pane, and answers that survive a close.

- Web addresses in questions and tasks are links you can click. The address
  itself is always what you see, so words can't hide where a link goes.
- Commands and other text to paste have a **Copy** button, with exactly what it
  copies beside it. Claude marks such text with backticks. The mod used to turn
  double quotes in a task's steps into single ones, and to squeeze spaces; what
  is in backticks is now kept as written, and a step may be 500 characters long
  instead of 240.
- Closing Claude Code while an answer is still on its way no longer loses it.
  When you resume the conversation, the question is back in the queue and says
  why, unless Claude had already received the answer.
- When one of the mod's tools fails, Claude is told what went wrong and what to
  do instead, such as asking in its reply.
- "Recent decisions" shows the clock time of each decision as well as its age.
- For screen readers, a question's row now says its priority and its words, not
  only its id.
- Four things that needed the pane can now be typed, so they work where it isn't
  drawn, as on a phone: `/docket asks freely` sets how readily Claude asks,
  `/docket clear` removes the questions Claude moved on from, `/docket check` has
  it look for decisions it has been guessing at, and `/docket tick 2` ticks a
  task's step.
- When Claude can't be told of a new level, or of the queue being switched off,
  straight away, your next prompt now carries it. It used to be dropped.
- Claude is no longer told that the conversation was compacted when Claude Code
  only prepared a summary ahead of time, as it can while a session sits idle.
- The pane no longer reads the plugin's store at every keystroke.
- `/docket devices` says how many answers wait for each device.
- For contributors: every push to `main` and every pull request is validated
  and tested on Linux and Windows. Three tests that only worked on Windows now
  work on both.

## 0.7.7

The smaller findings of the review behind 0.7.6.

**Answers and commands**

- When an answer can't be delivered, the words you typed are back in their box,
  and the wide pane says what went wrong as the narrow one did.
- `/docket dismiss`, `defer`, `discuss`, `back` and `step` do nothing when they
  are given a word they don't know. `/docket dismiss all` used to dismiss the
  question on show.
- `/docket answer 1:30pm` is taken as words. A note after an option number needs
  a space after the colon: `2: only on staging`. In quotation marks, a number is
  words too: `/docket answer "30"`.

**The pane**

- When a blocker takes the top from a question still waiting, its answer buttons
  and number keys do nothing for a second and a half, so that a press meant for
  the other isn't sent.
- Groups named in other alphabets, or differing only in capitals or dashes, no
  longer break the pane.
- The question at the top stays closed when you open another.
- "Switched off" is said while something blocks work, too.
- A setting that couldn't be saved is tried again, not undone a minute later.

**What Claude is told**

- The reminders to queue a point leave out what is queued already, and a prompt
  you send while Claude works no longer sets one off.
- After an update, a conversation is given the instructions again only when they
  have changed.

**With a server**

- On Windows, the command that stores the key at sign-in runs from your home
  folder, never the project's, which could hold a program of the same name.
- Cancelling a sign-in while its key is being stored leaves the server off.
- A server that keeps forgetting the session is asked less and less often.
- Answers waiting for you to trust their device are kept to 200, and one the
  server no longer has stops waiting.

## 0.7.6

Fixes from a full review. Most have a test that failed before the fix.

**Answers**

- A group's answers go to Claude when Claude settles or guesses the last open
  question in it. They used to stay held, with no button to send them. The send
  button now shows whenever anything in the group is answered.
- Claude can't close a question you have already answered in a group: it is
  given your answer instead. Before, the answer was discarded.
- `/docket answer 1`, and `done`, `cant`, `dismiss` and `defer`, act only on the
  question you were last shown. If it has gone, nothing is done and the next one
  is shown. They used to act on whatever was next.
- A deferred question of a group is sent on its own when you answer it.
- Pressing two answers quickly, or answering in two places at once, sends one.
- An answer you press just as Claude guesses that question always reaches
  Claude. It could stay held, and never be sent.
- A long session's queue no longer stops taking questions. It makes room from
  the oldest ones Claude moved on from, and says so if it is truly full.
- An answer typed as a command is no longer lost when another hook turns away
  the prompt carrying it.
- Taking a task a step at a time, Enter in the note box keeps the note. It used
  to mark the whole task done from any step.
- A note with a task may be 2,000 characters, up from 300. An answer or note
  that is too long says to Claude where it was cut.
- A subagent can no longer settle a question it didn't ask.

**With a server**

- "[unsigned]" and "[by …]" now stand in front of an answer, and nothing in its
  length or layout can hide them. An unsigned deferral, and a guess kept from
  the page, are marked the same way.
- A signed answer used in one session is refused in every other on the computer,
  and a server that gives two sessions one id isn't linked.
- A question queued while the queue is being sent reaches the server, and a send
  that fails is tried again.
- An answer that was refused is reported as refused if the server offers it
  again. It could be reported as delivered.
- Turning the link off while it connects sends no question, and nothing about
  the session if it hasn't been introduced yet.
- "Send anyway" on a refused answer reaches Claude.
- A link the server refused is tried again after `/clear` or a resume.
- The link comes back by itself after a resume inside a running session.
- Trusting a device says when its waiting answer was refused, not that it
  reached Claude.
- Late answers and follow-ups reach Claude whole. They were cut at 300
  characters.
- The plugin's settings and `/docket devices` say Eponine.

**From Eponine**

- The server's message formats are copied again from Eponine (919dd8a,
  46e2f51781efa3c3), which added muting a shared project and stakeholder
  questions, service names and Discord notices. The "formats differ" note
  is gone.
- Linking to Eponine now gives it the name to title CC-Docket's notifications
  with: "Docket". An older Eponine that doesn't know the field is asked again
  without it, so nothing changes there.

## 0.7.5

- Claude is told that an id like q3 or t6 belongs to its own session, and to
  say whose it is when naming one to or about another session: "Bosun's t3".
  Running sessions get the new wording with their next prompt.
- The server's message formats are copied again from Eponine, as
  docket-server is now called (1b3030d); nothing CC-Docket sends or reads
  changed. Messages that said to update docket-server now say Eponine, and
  the pane's trust box points to Eponine's page.
- The docs are rewritten for the two ways to use CC-Docket: on your computer
  alone (the default, and still the whole of it for most people), or linked
  to a server of your own, Eponine (github.com/bbuehne/eponine), to answer from your phone or
  anywhere. The README has a section for it, the guide a chapter, and the
  walkthroughs two more: answering from your phone, and trusting a new
  device. Limits, how it works, and the pages for Claude and for mods follow
  suit.
- `/docket help` lists `/docket server cancel`, and `/docket server` says to
  sign in with `/docket server connect` when nothing is set up.

## 0.7.4

- Fixed: a device to trust showed in every session's pane, and stayed in the
  others for up to a minute after you trusted or turned it away in one, so it
  looked like it was asking twice. Each pane now hides it as soon as it
  draws.
- A device's name follows what your server calls it now ("Safari on Mac"),
  for trusted devices too. Only the name: who it belongs to and its key stay
  as you trusted them.

Fixes from a review of the server link's newer code:

- Fixed: an answer waiting for its device to be trusted stayed stuck if you
  trusted (or turned away) the device in a different session. Each session
  now settles its waiting answers at its next look, within a minute.
- Fixed: if the server didn't answer CC-Docket's "is it still wanted?" check,
  a waiting answer was applied anyway, even one you might have withdrawn. It
  now waits and is settled once the server answers.
- Fixed: with many devices to trust, older ones fell off the list, including
  ones with an answer waiting. The list now keeps 50 and never drops one with
  an answer waiting.
- Fixed: whether a trusted device is yours is now settled when you trust it,
  by the name you were shown. Before, the server's name for you on
  connecting could make another person's answers read as yours.
- Fixed: if the store holding left-out projects couldn't be read, a left-out
  project's sessions could still connect. Now nothing is sent, and
  `/docket server` says why. Trusted, turned-away and left-out lists are
  written with versioned writes, so a failed read or another session's
  change at the same moment can't wipe them.
- Smaller: a failure while settling one waiting answer no longer strands the
  others; a signed answer's nonce is recorded once it is applied, so a
  passing failure lets it be tried again; trusting a device clears it from
  the turned-away list; a failed read of the device list is tried again.

## 0.7.3

- If you withdraw an answer on your server's page in the moment it reaches
  Claude, after you trusted its device, Claude is now told it was withdrawn,
  so Claude and the page agree.
- When your server stops listing a device you trust (its key was revoked, or
  a project is no longer shared), the pane asks whether to untrust or keep
  it. CC-Docket never untrusts on the server's word alone.

## 0.7.2

- Trusting a new device no longer costs an answer. The pane offers a device
  as soon as it registers with your server, before it answers anything. If
  one answers first, the answer waits here, unapplied, and the server's page
  says so; **Trust it** sends that answer to Claude at once, with nothing to
  send again, and withdrawing it on the page means it is never applied.
  **Not mine** refuses the device's answers and isn't asked again.
- The server's message formats are copied again from docket-server
  (8486c50), which adds the device list and answers waiting for trust.

## 0.7.1

- Fixed: on a Mac, the server saw every session's computer as "Darwin", and
  a sign-in was labelled "Claude Code on this computer". macOS puts no
  computer name in the environment, so CC-Docket now asks the system
  (`scutil --get ComputerName`, then `hostname`).
- The server's message formats are copied again from docket-server
  (b80ac22), which names the session's owner on connecting, so your own
  answers no longer say "by" you.

## 0.7.0

- Signed answers. Through your server, a device that signs its answers (the
  server's page, and the phone app to come) can't have its words changed on
  the way: CC-Docket acts on an answer signed by a device you trusted on this
  computer, for this session and question, once, and only on what was
  signed. The first answer from a new device waits for review on the server
  while the pane shows its fingerprint, with **Trust it** and **Not mine**.
  `/docket devices` lists them. An answer without a signature is still taken,
  and marked "unsigned". The check uses the audited `@noble/curves` and
  `@noble/hashes` libraries, carried in `hooks/vendor/`.
- Leave a project out of your server: `/docket server off here`. Its
  sessions, now and later, don't connect or send their queue, while the rest
  of the computer's still do; running ones follow within a minute.
  `/docket server on here` brings it back.
- Shared projects: an answer from someone you share a project with says who
  gave it ("answered in docket page, by shady"), so Claude knows it isn't
  yours. Their devices are named as theirs when you're asked to trust them,
  and a signed answer is credited to the person its device was trusted as.
- "Keep what you went with" from your server: for a question Claude moved
  on from, the server's page can clear it, keeping Claude's guess. It leaves
  the queue everywhere, and Claude is told in a line that its guess stands.
- The server's message formats are copied again from docket-server
  (d578c02), which adds "keep" and the name of who answered.

## 0.6.1

- The server's message formats are copied again from docket-server
  (94b9bbb), so `/docket server` no longer reports them as different. What
  CC-Docket sends and reads is unchanged.
- The developing, limits, road map, walkthrough and for-Claude pages cover
  0.6.0: keeping step with docket-server, the server link's limits, and what
  a server of your own adds.

## 0.6.0

- Other mods can read the queue and answer it, through an interface
  CC-Docket offers them, `$.docket`, once you turn it on with
  `/docket mods on` or under the gear. It is off by default. An answer given
  that way goes to Claude as a press in the pane does and says where it was
  given ("answered in Notes"); it leaves the queue everywhere at once. Mod
  authors: see [docs/for-mods.md](docs/for-mods.md). CC-Docket itself still
  makes no network calls and starts no programs.
- A link to your own CC-Docket server, off by default: set its address and a
  key in the plugin's settings, then `/docket server on`. Each session sends
  its queue there at every change and takes answers given there, marked with
  where they were given. One that arrives too late isn't applied, and Claude
  is told what it said. `/docket server` says whether it is connected.
- Sign in to your server with a code: `/docket server connect <address>`
  shows a code to approve on the server; CC-Docket then has Claude Code store
  the address and key in its settings, the key in secure storage, and never
  in the chat. If it can't, the pane shows the key for you to paste.
- Each session tells your server its folder and its project: the main
  repository, even from a linked worktree. A server too old for that refuses
  it; the link then stops and `/docket server` names what was refused, rather
  than trying again every minute.
- The server address must be `https`, or plain `http` to this computer only,
  and the link follows no redirects, so the key goes only where you set it.
- On connecting, CC-Docket compares its server formats with the server's.
  If they differ, `/docket server` says so, and it connects anyway.
- The guide now says plainly that any mod you install can read what
  CC-Docket keeps while it runs, whatever the mods setting, and that a
  stored server key can't be emptied from Claude Code's settings.

## 0.5.4

- Fixed: while no surface was attached to draw on, as for a moment during a
  reload or with only a phone connected, opening the pane failed and Claude
  Code showed an error line from CC-Docket ("ui.open: no-surface"), and
  `/docket pane` failed outright. The pane is now simply not placed, and
  `/docket pane` says so and points to `/docket list`.
- An answer to a question Claude moved on from now asks before it goes.
  Claude may have built more on its guess, so the card shows what it went
  with beside your answer, with **Send as a correction** and **Not yet**.
  Typed, `/docket answer` says the same and `/docket correct q4 ...` sends it.
  Claude is told plainly that the answer overrides a guess it already acted
  on, and to check what depended on it.
- An open card shows when it was asked by the clock, beside how long ago:
  "3h · 14:02", or the date when it wasn't today, so it can be matched to the
  chat. `/docket show` says it too. (GitHub issue #1.)
- A question still waiting can show as a card under its line in the chat,
  with a button for each option, in a phone app that draws mods. The Claude
  app for iPhone, over Remote Control, doesn't draw them yet (tried): there,
  `/docket list` and `/docket answer` are still the way.

## 0.5.3

- Fixed: a group with a deferred question in it was never sent. The answers
  to the others were held behind the deferred one, with nothing to say why.
  A deferred question is no longer waited for: the others go when they are
  answered, or when you defer the last unanswered one, and Claude is told
  which is still to come. A group that was already stuck needs one press on
  any of its answers, or **Send what I have**, after you update.

## 0.5.2

- In a terminal, the pane's width can be set: automatic, minimum, narrow,
  medium or wide. Under the gear, or `/docket width narrow`.
- In a terminal, the pane can shrink to the minimum while nothing is waiting
  and return to its width when something is. Under the gear, or
  `/docket idle shrink`. The desktop app is not affected by either.
- Every question and task shows its id first on its line, as in "q3" or
  "t6", in the open card and in the folded rows, so you can match it to what
  Claude says in chat. Before, the id came last and a long line cut it off.
  What a question holds up now sits on its own line beneath, where it wraps.
- When you press **Done** or **Can't do this** on a task, Claude is told
  which steps you left unticked, with each step's words, so it knows what
  may be outstanding even when the task was queued long ago. Before,
  the ticks were only for you and Claude never saw them. With no step ticked,
  or every step ticked, nothing is said. Shown a step at a time, where there
  are no boxes, **Can't do this** tells Claude which step you had reached.
- Fixed: in a terminal the chat showed the whole of a
  call that queued a question or a task, many lines long, where the desktop
  app showed one line. A terminal hands the row the new id alone, and the mod
  was looking for a sentence.

## 0.5.1

- A link to the latest release on GitHub, under the gear beside the version
  and in `/docket version`, so you can see whether you are behind. The mod
  still does not look for updates itself.
- The README no longer compares the mod with similar ones.
- The road map now lists seven features the mod could have and doesn't,
  each with why it isn't built and what could go wrong, and says where to
  ask for one.

## 0.5.0

- When Claude queues, settles or changes something, its row in the chat says
  what it did in one line ("Docket · queued q19: Tabs or spaces?") instead of
  naming the tool. Expand the row for the full call. A call that failed or was
  refused keeps Claude Code's own row.
- What you have typed in a question's box goes with the option you press:
  "Yes; only on staging". Before, pressing an option sent the option alone and
  the typed words were lost. The same holds for **Send picks**, and by typing:
  `/docket answer 2: only on staging`. With nothing typed, one press answers
  as before.
- A setting, off by default: number keys 1 to 6 press the options of the
  question at the top while the pane has the keyboard. Under the gear, or
  `/docket keys on`.
- `/docket others hide` leaves your other sessions out of one conversation's
  pane, row and `/docket`, for when you share or record your screen: their
  folder names are your other projects. `/docket others show` puts them back.
- An opened question that Claude may go ahead on without you is marked
  "Claude may guess", as the other two kinds are marked "Waiting on you" and
  "Blocked".
- A run of several docket calls in the chat is drawn as a line each, not as
  "Used cc-docket 4 times".
- `/docket pane` opens the pane with the keyboard in it.
- Fixed: the **Done** and **Can't do this** buttons on a task left out what
  was typed in its note box. Only Enter in the box sent it.
- Fixed: the row above the prompt named the held-up work once for every
  question that held it up ("everything, everything, everything").
- Fixed: a task or question that named nothing it holds up, and had not
  stopped Claude, was said to hold up "everything".
- After `/clear` the pane comes back with your next prompt. In the desktop
  app a clear closes it and it cannot be reopened sooner; before, it stayed
  gone until you typed `/docket pane`.
- The README is shorter: install, a quick start, what it does, the limits
  that bear on installing, and privacy. Updating, the road map and the full
  list of limits each have a page under `docs/`, and the guide is the
  reference for the pane, the commands and the settings. A page for Claude
  says how to install and explain the mod when someone asks it to.

## 0.4.1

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
