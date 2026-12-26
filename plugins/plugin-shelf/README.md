# plugin-shelf

A pane beside the chat that shows every Claude Code plugin that applies in
your current folder, turned-off ones included, and what each one holds. It
also gives Claude a checklist picker, so you can choose any number of items
from a list instead of two to four.

```
/plugin marketplace add jvdsouza/plugins-quiz
/plugin install plugin-shelf@plugins-quiz
```

Then restart Claude Code. plugin-shelf is a mod: it runs TypeScript inside
Claude Code (a hooks module), so it needs a Claude Code version with mods, and
it isn't in Anthropic's plugin directory, which doesn't take code like this.

```
/shelf              open or close the pane
/shelf superpowers  open it at one plugin
```

Pick a plugin to see its skills, commands, agents, MCP and LSP servers and
hooks, each with the exact name to type or ask for, which skills only you can
type, where its README and homepage are, and the command to turn it on if it's
off. Esc closes the pane.

**Explain** asks a small model (Haiku) for a short plain-words summary of the
plugin, from its description, its parts and the start of its README. That's
the only part that uses the model, and so the only part that costs anything;
the summary is kept, so asking again is free until the plugin updates. The model
gets no tools, and is told the plugin's text is data, not instructions.

## The picker

Claude can open a checklist pane (the tool `mcp__plugin-shelf__pick`) when you
should choose several items from a numbered list: tick any number with the
number keys or a click, then press Done. Claude gets back the numbers you
picked; Esc closes it without choosing, and Claude asks you in the chat
instead. The plugins-quiz quiz uses it for its recommendations when it's
installed. Claude asks your permission before calling it the first time,
as for any tool, except where a skill pre-approves it, as the quiz does.

## What it reads

- `claude plugin list --json`, run in your current folder. It keeps each
  plugin's id, scope, on/off state, folders and MCP server names, and drops
  the rest, MCP server settings included, without showing them.
- Files inside each plugin's install folder. A file or folder that is a link
  pointing outside it is skipped, and of `.mcp.json` and `.lsp.json` only
  server names are kept.

It never reads `~/.claude.json`, your settings files, `.env` files or
credentials, writes no files, and sends nothing anywhere except the Explain
request to your own model provider.
