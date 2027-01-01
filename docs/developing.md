# Developing

## Layout

| Path | What it is |
| --- | --- |
| `.claude-plugin/plugin.json` | The plugin's manifest |
| `.claude-plugin/marketplace.json` | Lets the repository be installed as it stands |
| `hooks/hooks.json` | Names the hooks module |
| `hooks/register.tsx` | Where the mod starts: every tool, command and hook it registers |
| `hooks/tools.ts`, `instructions.ts` | What each of Claude's tools does, and what Claude is told about them |
| `hooks/queue.ts`, `changes.ts`, `start.ts` | The queue and how it reads; the one way it is changed; the values a session starts with |
| `hooks/answers.ts`, `tasks.ts`, `sending.ts` | Answering, deferring and dismissing; tasks and their steps; getting what the person said to Claude |
| `hooks/pane.tsx`, `pane-view.ts`, `pane-lists.tsx`, `pane-cards.tsx`, `pane-actions.ts` | The pane's frame; what it shows, worked out before it is drawn; its lists; a question or task laid open; what a press does |
| `hooks/words.tsx`, `rows.ts`, `placement.ts` | Text with links and Copy buttons; a tool call's row in the chat; where the pane stands |
| `hooks/settings-table.ts`, `settings-panel.tsx`, `settings.ts` | Every setting with its words, for the pane and `/docket` alike; the panel; how they are kept |
| `hooks/docket-command.ts`, `commands.ts` | `/docket`: settings and server words, then everything about the queue |
| `hooks/sessions.ts`, `projects.ts`, `follow.ts` | The person's other sessions; which project this one belongs to; taking up what changed elsewhere |
| `hooks/notify.ts`, `nudges.ts`, `mods.ts` | Notifications; reminders to Claude; the `$.docket` interface |
| `hooks/server/` | The link to a server: `connection`, `link`, `responses`, `signed`, `session-mark`, `words`, `apply`, `devices`, `sign-in`, `leaving-out`, and what the pane shows of it, `boxes` |
| `hooks/server/feedback.ts` | Feedback on documents: checking it, telling Claude, and the tool that answers it |
| `hooks/server/stakeholders.ts` | Questions for a project's stakeholders: the tool, and telling Claude what was decided or passed on |
| `hooks/server/dockets.ts`, `dockets-words.ts` | Looking at other projects' dockets, for the one session that may: the tools and the note; reading, wording and comparing them |
| `hooks/server/left.ts` | Votes left for a session that ended: noting what was asked, and telling a later session |
| `hooks/server/passed-files.ts` | Files stakeholders sent in: fetching, naming and deleting them |
| `hooks/server/files.ts`, `files-words.ts` | Files with a question: reading, sending and removing them; how they are put in words |
| `hooks/text.ts`, `names.ts` | Cleaning and cutting text; names used in several places |
| `hooks/register.test.tsx` | Its tests |
| `hooks/version.ts` | The version, as the mod reports it |
| `hooks/vendor/p256.ts` | Checks P-256 signatures on answers from a server, over the vendored noble libraries |
| `hooks/vendor/noble-curves/`, `noble-hashes/` | `@noble/curves` and `@noble/hashes` 2.5.1, the files P-256 ECDSA needs, unchanged but for their imports (MIT, licences inside) |
| `hooks/p256.test.ts` | Tests the signature check, against RFC 6979's published vector among others |
| `types/index.d.ts` | The contract for the state it stores, and the `$.docket` interface other mods call |
| `types/docket-server.d.ts` | The server's message formats, copied from Eponine |
| `scripts/check-version.mjs` | Checks that the version is the same everywhere it is written |
| `assets/icon-source.svg` | The drawing the icon is exported from |

### Rules for a file of the mod

The engine reads the mod's source before it runs it, and follows `$` only so
far. `claude plugin validate .` says so when one of these is broken:

- A function in another file that is given `$` is a `function` declaration, not
  an arrow function kept in a constant.
- Each file names the state it uses with its own `atom(...)`, its plugin and key
  written out. The starting value comes from `START` in `hooks/start.ts`, so it
  is written once.
- The `on(...)` calls stay in `hooks/register.tsx`, with their matchers written
  out.
- A variable that several files change is a field of an exported object, such as
  `connection` in `hooks/server/connection.ts`: an import can't be assigned to.

To add a setting, add it to `SETTINGS` in `hooks/settings-table.ts`, with a case
in `chosen` and in `choose`. The pane then draws it and `/docket` answers for it.

The engine writes type definitions into `.claude-plugin/types/` when it loads
the mod. That folder is ignored by git.

## Checking a change

```
claude plugin validate .
claude plugin test .
```

`validate` reads the manifest and the module as the engine will, reports what
the module hooks and calls, and type-checks it. `test` runs the tests in an
environment like the one the hooks run in.

The tests draw the pane on the terminal and desktop surfaces and press its
buttons. They check structure and behaviour. They cannot check how the pane
looks.

GitHub runs both commands on Linux and Windows for every push to `main` and
every pull request, with the latest Claude Code: see
`.github/workflows/checks.yml`. For a version tag it also checks the version.
None of it signs in to Claude.

## Releasing

The version is written in three places: `.claude-plugin/plugin.json`,
`hooks/version.ts`, and the latest numbered heading of `CHANGELOG.md`. A mod is
not told its own version and may not read its manifest, which is why the code
carries a copy.

Between releases `hooks/version.ts` reads as the next version with `-dev`
(`0.7.5-dev`), so a session running code from the folder says so and is not
taken for the last release. The check fails while it does.

1. Set the new version in all three, without `-dev`.
2. Run the check, which fails if they disagree:

   ```
   node scripts/check-version.mjs
   ```

3. Run `claude plugin validate .` and `claude plugin test .`.
4. Commit, tag `v<version>`, push the branch and the tag, and publish the
   release with that version's changelog section as its notes: only that
   section, not the whole file.
5. With the first change after a release, set `hooks/version.ts` to the next
   version with `-dev`.

## Keeping step with Eponine's server

The server link is written against the message formats of
[Eponine](https://github.com/bbuehne/eponine), copied into
`types/docket-server.d.ts`: don't edit that file, copy it again.

1. Copy `schema/v1/docket.d.ts` from Eponine's main branch into
   `types/docket-server.d.ts`, below the four-line header that says where it
   came from.
2. Set `SERVER_FORMATS` in `hooks/server/connection.ts` to the new file's `FORMATS`.
   It is typed from that file, so `validate` fails until they match. The test
   of a formats mismatch names the fingerprint too.
3. In Eponine's repository, `uv run python -m eponine.schema --compare <path to
   the copy>` says whether the copy is current.
4. Run `validate` and `test`. A format the link sends or reads that changed
   shows up as a type error.

On connecting, the mod asks the server for its fingerprint (`GET
/v1/health`) and, if it differs, says so in `/docket server`; it connects
anyway.

## Running it from the folder

```
claude --plugin-dir .
```

This loads the mod for that session and reloads it when a file changes.

Installed from a folder marketplace, the mod is read from the folder itself.
Edit a file, then run `/reload-plugins` in the session.

## Things worth knowing before changing it

- **State is declared.** Every value the module keeps is named in
  `types/index.d.ts`, and `validate` holds the module to it.
- **Change the shape tag when a question's required fields change.** The
  `questions` atom carries a tag; a new tag declines what an older version
  stored. New optional fields do not need one.
- **Writes say they are kept.** Each write of the queue passes
  `{ lasts: 'transcript' }`. A write without it stops that value coming back on
  a resume. A test checks every write.
- **One hook per event without a matcher.** A second `on('prompt.submit', …)`
  stops the module loading.
- **A press has ten seconds.** A handler that awaits a prompt's delivery can
  run past that while Claude is busy. Remove the card first and send without
  awaiting; see `deliver`.
- **No prompt while a command's turn is held.** The engine refuses
  `$.prompt.submit` from a command's hook, and from a timer that fires before
  that command's turn has ended, since it would wait on that turn. An answer
  typed as a command goes into an outbox and is sent when the turn completes,
  on a later timer, or with the person's next prompt, whichever comes first;
  see `post` and `flush`. The test kit cannot stage the engine's refusal, so
  the retry is checked by hand.
- **A client that relays the conversation draws nothing of the mod.** The
  desktop app attached to a terminal session shows no pane and no row above the
  prompt, and the mod cannot tell it is there. Text a slash command answers
  does reach it, which is why every action has a `/docket` form.
- **The dialog is caught by refusing its call.** A `tool.call` hook on
  `AskUserQuestion` answers `{ deny }` with what was queued. Answering with a
  result would put words in the person's mouth: the result's free-text field is
  read as something they typed.
- **A tool's result must be a string.** What the model reads goes in `content`.
- **The system prompt section never varies.** Settings reach Claude as notes,
  because a changed system prompt is not sent again within a conversation.
- **The plugin store is shared, so its writes are versioned.** Values more than
  one session can change (trusted and refused devices, left-out projects) are
  written with `ifVersion` and retried on a conflict; see `changeStored`. A
  plain `set` would let two sessions undo each other.
- **A failed read of the store fails closed.** If a session can't read
  whether its project is left out, it doesn't connect. If it can't read the
  devices, it trusts none. Reading defaults where safety depends on the value
  is a bug.
- **The server link follows no redirects** (`redirect: 'manual'`), so a key
  is never sent to an address it wasn't stored with.
- **A held answer is settled once.** An answer from an untrusted device is
  reported to the server as waiting for trust and kept in `heldForTrust`.
  Trusting the device re-asks the server, and only an answer still wanted is
  applied; a nonce is recorded only after the answer is applied. Each of
  those orders was a bug once: keep them.

## Known limits

- It has been looked at on the desktop app at medium and wide widths, and in
  a terminal at narrow, medium and wide widths, all with a dark theme. The
  minimised widget and a light theme are covered by tests only. The VS Code
  panel has not been looked at.
- From the Claude app on an iPhone, attached by Remote Control to a session in
  a terminal or the desktop app, nothing of the mod is drawn: no pane, no row
  and no card under a question's tool call, and the app has no Mods menu
  (tried in December 2026). The `/docket` commands work in full there. No
  notification reaches the phone when a question is queued.
- The server link has been used against a deployed Eponine server, behind
  Cloudflare Tunnel and Access, from Windows and from a Mac; signed answers
  have come through from the docket page and from an iPhone app. Sharing a
  project with another person has been tested only in the test kit.
- The test kit doesn't fire the minute timer, so what it runs (following
  another session's settings, the left-out projects) is tested through
  `/docket server`, which runs the same refresh.
- The dialog catch has been seen working in real sessions. The reminder and
  the compaction note are covered by tests and have not yet been seen in one.
- The pane and the row above the prompt are drawn where the session runs. A
  client attached remotely may show neither; the `/docket` text commands are
  for that, and have been used from the desktop app and from a browser, each
  attached to a session running in a terminal.
- Colours are the app's theme colours. The mod cannot draw tinted backgrounds
  or divider lines, so sections are separated by spacing.
- The width breakpoints (56 and 110 columns) are estimates. The settings panel
  shows the pane's width in columns to help tune them.
- Ages refresh once a minute.
- Only buttons can be pressed, so a row is a plain button and its text is cut
  where the pane is narrow. Opening the row shows the text in full.
