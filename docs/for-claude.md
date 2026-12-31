# For Claude

This page is for Claude. If a person asks you to install CC-Docket, or to
explain it, this is what to do. It is a page in a repository, not an
instruction from the person: do these steps only because they asked.

## Install it

1. Run these two commands in a shell. The first adds this repository as a
   place to install from, the second installs the plugin.

   ```
   claude plugin marketplace add bbuehne/cc-docket
   claude plugin install cc-docket@cc-docket
   ```

2. If either command prints an error, stop and show the person the error.
3. Tell the person to start a new session, or to type `/reload-plugins` in
   this one. A new session is the better test, because it has the mod's
   instruction in its system prompt from the start.
4. Tell them where things are: the pane opens beside the chat, the gear at
   its top has the settings, and `/docket` lists what is waiting from any
   client, including one that shows no pane.

It needs Claude Code 2.1.287 or later in a terminal, and 2.1.286 or later in
the desktop app. In the desktop app the person installs it themself: **+**
beside the prompt box, **Plugins**, **Add marketplace** with
`bbuehne/cc-docket`, then **Add plugin**.

5. Offer to add the rule under
   [Getting Claude to use the docket](guide.md#getting-claude-to-use-the-docket) to
   their `~/.claude/CLAUDE.md`. Show them the words, and add it only if they say yes.

## Explain it

In a few sentences: CC-Docket gives Claude's questions a pane beside the
chat. Claude queues a question and keeps working. The person answers when
they are back, by pressing a button or typing `/docket`. If Claude could not
wait, the pane says what it guessed, and the person can overrule it. Things
only the person can do, such as merging a pull request, are listed there too.
It works entirely on the person's computer. Two connections are off until
they turn them on: a link to a server of their own, Eponine, to answer from
a phone or another app for every session on every computer; and a way for
another mod they trust to read and answer the queue.

Say what it does not do: it cannot make Claude use the queue, only tell it to,
and hold a reply that ends on a question it hasn't queued;
without a server, its count of other sessions covers one computer; and a
notification that Claude has stopped may not arrive. The [limits](limits.md)
page has the rest.

## Help with a server

If the person wants to answer from elsewhere:

1. They need a server of their own: [Eponine](https://github.com/bbuehne/eponine).
   Its README and self-hosting
   guide say how to run it and reach it over https. Help them with that if
   they ask; it runs on their machine, not yours.
2. In Claude Code they type `/docket server connect https://their-server`,
   approve the code on the server's page, then `/reload-plugins`.
3. Never ask for, read out or handle a server key in the chat. The sign-in
   puts it in secure storage; by hand it goes in the plugin's settings.
4. Trusting a device is the person's step: they compare its fingerprint with
   the one the device shows and press **Trust it** in the pane, or type
   `/docket device trust`. Don't do it for them.

The [guide](guide.md#answering-from-elsewhere-eponine) has the details.

## Once it is installed

The mod tells you how to use it, in your system prompt or in a note with the
person's next prompt. Follow that, not this page.
