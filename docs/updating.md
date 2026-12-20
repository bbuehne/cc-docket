# Updating and removing

## Updating

In a Claude Code session in a terminal, type:

```
/plugin
```

There is no `/plugin update` command: `/plugin` alone opens the plugin
screen. Pick cc-docket there and choose to update it.
The session you did it in reloads its plugins by itself, so it's on the new
version straight away.

Or from a shell, two commands: the first fetches the list of what's
available, the second installs the new version.

```
claude plugin marketplace update cc-docket
claude plugin update cc-docket@cc-docket
```

Any other session that was already open keeps the version it loaded. Restart
it, or type `/reload-plugins` in it. `/docket version` says which one a
session is running, so you can tell whether the update has reached it.

Questions already queued are kept. They are stored with each conversation,
not with the plugin.

## Turning it off or removing it

`/docket off` stops new questions for the session.

If you linked a server, unlink it first: `/docket server off`, empty the
address in the plugin's settings (`/plugin`, then CC-Docket), and revoke the
key on your server, so it can't be used from anywhere. I haven't yet checked
whether uninstalling clears the key from Claude Code's secure storage, or the
plugin store that holds your trusted devices, so don't rely on it.

To disable or remove it:

```
claude plugin disable cc-docket
claude plugin uninstall cc-docket
```

Without the mod there's no instruction and no tools, and Claude behaves as it
did before.
