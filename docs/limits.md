# What to expect, in full

Every limit I know of. The [README](../README.md#what-to-expect) has the ones
that bear on whether to install it; this is the whole list. The first part
holds for everyone. The second applies only if you link a server of your own,
[Eponine](guide.md#answering-from-elsewhere-eponine).

## On your computer


- **It asks Claude; it can't make it.** The mod adds an instruction to Claude's
  system prompt and keeps its tools loaded. Claude still chooses. It will
  sometimes ask you inline. A reply that ends on a question nobody queued is held
  once until Claude has had the chance to queue it, which adds a short step to that
  turn. A question in the middle of a reply isn't caught. Two nudges come after the
  fact: when a reply ends in a list for you and nothing was queued, and when Claude has
  raised the same point in three replies running.
  [What you can do about it](guide.md#getting-claude-to-use-the-docket) is in the guide.
- **"Blocked" is Claude's word for it.** The pane shows it loudly.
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
  session you opened on a server over SSH keeps its count there. Eponine's
  page, if you link one, shows every linked session on every computer;
  bringing that count into the pane is on the [road map](roadmap.md).
- **It counts; it doesn't gather.** To answer a question in another session
  you still go to that session. A closed session isn't listed, and a change
  elsewhere can take up to a minute to show.
- **A task is only as good as its steps.** Claude writes the steps for
  something only you can do. Taken one at a time they have to stand alone,
  and Claude doesn't always manage that. "I'm stuck on this step", or `/docket stuck`, is
  there for when one doesn't.
- **A group can go before it is complete.** If you answer every question in a
  group before Claude has queued the rest of it, those answers go then, and the
  later ones arrive on their own. Nothing is lost.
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
- **`/clear` closes the pane until your next prompt.** In the desktop app a
  clear takes the pane away, and the mod can only bring it back when you
  next send something.
- **The Claude app on an iPhone shows none of it.** Over Remote Control,
  nothing a mod draws appears: no pane and no card under a question. Type
  `/docket` there, or answer from your own server's page.
- **What waits on you can hold about 75,000 characters.** That is some 20 of the
  longest questions, and far more of ordinary ones. To make room, the queue
  drops the oldest questions Claude moved on from, their context first. What
  waits on you is never dropped: when that alone fills it, Claude is told so
  and has to decide or ask in chat.
- **Mods can read each other's state.** Turning `/docket mods off` stops other
  mods answering, but Claude Code lets any installed mod read what CC-Docket
  keeps while it runs. Install only mods you trust.
- **A pane can't have everything.** No dividers, no tinted panels. It uses the
  app's own colours and is laid out with what a mod is given.

## With a server

- **The server link is new.** It has been in daily use against one deployed
  server, behind Cloudflare, by one person on two computers (Windows and a
  Mac). It needs a server of your own,
  [Eponine](https://github.com/bbuehne/eponine); there is no shared one, and Eponine is young too.
- **An unsigned answer is still taken.** One from a device that doesn't sign,
  or relayed without its signature, goes to Claude marked "unsigned". A
  signed one is checked against the devices you trusted. Signed answers have
  been checked live from the server's page and from the iPhone app, as well as
  against signatures made by the server's own code.
- **Not every device signs the question's words.** The server's page does, and
  so does the iPhone app from build 27, both with Eponine 0.2.0 or later. From
  those, CC-Docket refuses an answer you gave to words it never sent. From an
  older app or server, the signature covers your answer only. No device signs
  what is shown beside the question, such as Claude's recommendation and its
  reason.
  The page itself also comes from the server, so link only a server you trust.
- **Not every device signs which session its answer is for.** A current server's page does.
  An answer from an app that never has is taken without it.
- **Changing and dismissing from elsewhere is new.** It has been tried live by one
  person from the server's page. It needs a server and an app that offer it. Someone you
  share a project with changing their own answer has only been tested automatically.
- **Files go to the server when Claude attaches them.** You aren't asked first,
  and rules you set in Claude Code about what Claude may read aren't checked
  for them. The file service takes audio, pictures, PDF and video only.
  `/docket files q3 remove` deletes what was uploaded, and a project you
  leave out sends nothing.
- **A session moved into a left-out project may stay listed on the server** under its
  earlier folder, if Claude Code reloads its plugins during the move. Nothing is sent
  from the new project.
- **Looking at other projects' dockets needs a server that offers it,** and is for one
  session. A question with files, or a finished task, is shown while it waits but not among
  the decided: Claude is told that it "no longer waits". While a project's session isn't
  connected, nothing is told of it.
- **The permission to look isn't a wall between programs.** Your sessions on a computer use
  the same key, and the server tells them apart by their ids. It keeps sessions to what
  you chose; it doesn't stop a hostile program on your computer.
- **Votes and comments on files are for the server's page.** With an older server,
  or none, you choose a file as an option, or answer in words.
- **Files are opened on the server's page, not in the pane.** The pane shows their
  names, where they are, and how the upload stands. They are uploaded only
  while the session is running.
- **Questions for stakeholders are on the server's page, not in the pane.** The
  pane only counts those waiting for you to send, and only with Eponine 0.6.0 or
  later.
- **Decisions on them aren't signed.** They come on the server's word and are
  marked `[unsigned]`, even when you decide on a device you trust.
- **Feedback on documents needs a GitHub repository** as the project's `origin`, and an
  Eponine newer than 0.8.0. Without both, Claude isn't offered the tool that answers it.
- **The names of documents Git ignores reach your server too.** A session names each Markdown,
  text or HTML file that Claude writes in the repository, and doesn't ask Git. Only the
  path goes, never what is in it.
- **Where you let someone's comments straight through, so are Claude's answers to them.** You
  don't see those first. Claude is told to say nothing private, and nothing enforces that.
  Its answers to anyone else wait for you on the server's page.
- **Several computers don't know of each other's feedback.** A server gives each message to
  one session. If that one ends before it answers, another gets it, marked as had before, and
  Claude asks you before it acts on it. A server that was taken over could leave the mark
  out, and so give the same request of yours to a session on each computer that trusts your
  device. On one computer, only the first takes it for a request.
- **A remark can still sway Claude.** A well-written one from someone else is a remark all
  the same, but Claude may agree with it. Look at what it changed, as with any change.
- **Files for stakeholders need Eponine 0.5.0 or later.** An older one refuses
  the question, and Claude is told why.
- **Files from stakeholders need Eponine 0.6.0 or later.** Nothing scans them for viruses.
  Claude is told never to run them, but nothing stops it. A file you open yourself is as
  safe as whoever sent it.
- **Files from stakeholders can stay a while after the server has deleted them.** They go
  when a session of that project next connects, or after 90 days. A copy Claude or you
  made elsewhere isn't touched.
- **Only votes and comments on files reach a later session.** Any other answer given after
  its session has ended waits for that session to come back. A vote on a question that an
  older CC-Docket asked is refused, since there is no note of it, and the server shows
  you why.
- **Claude keeps the stakeholder tool until the session ends.** After
  `/docket server off` it is still listed, and refuses.
- **A scripted session can take a minute to exit.** With a server linked,
  `claude -p` fed more than one prompt may wait for the open request to end.
- **A server address must be `https`,** or plain `http` only to the same
  computer. A server on your network by plain IP is refused: put https in
  front of it.
- **A server key can't be emptied from the settings.** Claude Code keeps a
  secret setting when its box is left blank. To stop using a server, turn it
  off, empty the address, and revoke the key on the server.
- **Trust is per computer.** Each computer you link keeps its own list of
  trusted devices, so a second computer asks about each device once.
- **Who answered isn't signed.** In a shared project, an answer from someone
  else names them. For a signed answer that name is the person you trusted the
  device as; for an unsigned one it is the server's word.
- **A change made in one session reaches the others within a minute.**
  Trusting a device, turning one away or leaving a project out is kept for the
  whole computer, and other sessions pick it up on their next check.
- **A changed address or key needs a reload.** A session reads them when it
  starts: `/reload-plugins`, or a restart.
- **Your server sees your questions.** Each linked session sends its questions
  and tasks in full, with the folder, the project and the computer's name.
  Signatures stop the server changing your answers; they don't hide your
  questions from it. Leave a project out with `/docket server off here`.
