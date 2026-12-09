# Road map

Nothing here is promised. It is what I would look at next, and what stands in
the way of each.

## A count across machines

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

## Smaller things

- Updating from inside the desktop app, which I haven't found the steps for.
- A light theme and the VS Code panel, which haven't been looked at.
