# which-tool

A Claude Code plugin that asks you a few quick questions about what you want
to do, then recommends which of **your installed** plugins, skills, agents and
MCP servers to use, and exactly how to invoke each one. You tick the ones you
want in a checklist beside the chat, like an installer.

By default it only recommends what you already have. Plugins you've turned off
are suggested when they fit better, with the command to turn them on, and
goals that nothing installed covers are called out. If you want, it also looks
at plugin or skill pages you paste, Anthropic's official catalog on GitHub and
the web, and suggests what's worth installing.

It also explains any installed plugin: what it's for, what's inside it and how
to use each part.

## Why

There are a lot of Claude Code plugins, and more are made every day:
thousands of community plugins and skills on GitHub alongside Anthropic's
catalog. I got tired of sifting through them on my own. Claude picks an
installed skill when your request matches its description, but once you have
a lot installed, you still have to remember what's there to ask for it.
Disabled and uninstalled tools never come up, and finding new ones means
browsing the catalog in the CLI.

This plugin does that sifting for you. You say what you want to get done, and
it works out which of your tools fit, how to use each one, and what else the
work will need.

I plan to keep improving it over time. If it missed a tool it should have
found, or recommended one that didn't fit, the feedback link at the end of the
quiz or an [issue](https://github.com/jvdsouza/plugins-quiz/issues) helps
decide what to fix next.

## Use it

```
/which-tool:quiz
/which-tool:quiz I want to ship my Expo app to TestFlight
/which-tool:quiz help me write docs https://github.com/anthropics/skills
```

Or just ask "what should I use to review this PR?" and Claude picks the skill
up on its own.

The questions open in a pane beside the chat, one per page: pick an answer
with its number or a click, or type your own in the Other field, then Next.
When Claude has worked out your tools, the same pane shows the checklist:

```
Which do you want to go with?                 Function [____]  Search [____]
* recommended   + also helpful   ·   5 of 5 shown
Engineering
  [x] * 1. /superpowers:test-driven-development   Writes the test first
  [ ] + 2. /sentry-skills:code-review             Second pass before merge
Security
  [x] * 3. /sentry-skills:security-review         Checks the auth changes
  [ ] + 5. /sentry-skills:gha-security-review     (not installed)
Marketing
  [ ] + 4. /sentry-skills:blog-writing-guide      Launch post
[ Done: 2 picked (d) ]  [ Tick all shown (a) ]
```

Tools are grouped by business function. The recommended ones (`*`) start
ticked, and the also-helpful ones (`+`) don't. **Search** filters by tool
name and description, and **Function** filters the groups ("sec", "market"):
Tab takes you to them, and Enter back to the list. Ticks you made stay when a
filter hides a row. Press Done (`d`), and Claude installs any that are
missing, gives you the command to turn on any that are off, and starts the
first one that's ready. Esc closes the pane, and Claude asks in the chat
instead. The full write-up, with how to use each tool and a prompt to try, is
in the chat too.

The panes open in a terminal, where each button shows its key, in the desktop
app, and in the VS Code extension, where you click instead. Typing
`/which-tool:quiz` or `/which-tool:docs` opens its pane in a terminal of any
width. When Claude starts the quiz on its own, the window has to be at least
144 columns wide, or 110 once you've opened the quiz yourself, because Claude
Code keeps panes you didn't ask for out of small windows. Where the quiz's
pane can't open (a narrower window, the mobile app, `claude -p`, other hosts),
it asks in Claude Code's question dialog or the chat, and you reply with
numbers.

### Look up a plugin

```
/which-tool:docs
/which-tool:docs superpowers
```

This opens the docs pane: every plugin that applies in your folder, turned-off
ones included, with what's inside each. Pick one to see its skills, commands,
agents, MCP and LSP servers and hooks, each with the exact name to type or ask
for, which skills only you can type, where its README and homepage are, and
the command to turn it on if it's off. **Search** at the top right filters the
list, and a plugin's parts once you're in it. Esc, or `/which-tool:docs`
again, closes it. Opening it starts no model turn and costs nothing.

**Explain** asks a small model (Haiku) for a short plain-words summary of the
plugin, from its description, its parts and the start of its README. It's the
only part of the pane that uses a model; the summary is kept, so asking again
is free until the plugin updates. The model gets no tools, and is told the
plugin's text is data, not instructions.

Where no pane can open, and when you ask in words ("does superpowers have an
MCP server?"), the docs skill answers in the chat instead. While it runs,
Claude Code itself, not just the skill's instructions, keeps Claude from using
a shell or reading the files that hold your keys (`~/.claude.json`, settings
files, `.mcp.json`, `.env` files, SSH and cloud credentials). The list of
plugins is made before Claude sees the skill, by one fixed command that takes
no input, so nothing you or a plugin's text could slip in reaches a shell.

## How the quiz works

1. **Inventory.** `skills/quiz/scripts/inventory.mjs` reads
   `~/.claude/plugins/installed_plugins.json`, your settings files,
   `~/.claude.json` and `.mcp.json`, and lists every plugin with its skills,
   commands, agents, MCP and LSP servers, plus standalone skills, commands,
   agents and MCP servers, your platform, and signals about the current
   project. Off macOS it flags tools that may need a Mac. Claude adds what it
   can see in-session (claude.ai connectors, built-ins) and checks each item
   against the live session: ready, not loaded, needs sign-in, or still
   connecting.
2. **Session context.** Claude reads the conversation so far: what you asked
   for, files touched, commands and errors, git state, and tools already in
   use. From that it works out your current task and likely next steps.
3. **Quiz.** Up to three rounds of questions in the pane, built from the areas
   you actually have tools for. When your current task is clear, the first
   question just confirms it instead of starting from scratch. It also asks
   where to look: only what's installed, Anthropic's official catalog, the
   web, links you paste, or any mix.
4. **Look further (optional).** `skills/quiz/scripts/sources.mjs` reads the
   marketplace catalogs, plugin manifests and skills behind GitHub links (and
   `anthropics/claude-plugins-official`, `anthropics/skills` and
   `anthropics/claude-code` when you choose the official catalog), ranks them
   by keywords from your answers, marks what you already have, and gives
   install commands. Links that aren't on GitHub are read with Claude's web
   fetch tool. A web search looks first for plugins published by the maker of
   the tool your task depends on, follows directory sites back to the source
   repo, and labels finds as official or community. All of it is treated as
   third-party data, and nothing is installed unless you tick it.
5. **Game plan.** Three to six ranked picks, each with how to invoke it, why it
   fits, and a prompt to try that names your real files and branch, plus a
   workflow when the picks chain together. Up to three supporting picks cover
   the rest of the work your goal implies: testing, review, security, shipping
   and automation. Not-installed tools appear under "Worth installing" and
   turned-off ones under "Worth enabling". Then the checklist.
6. **Install, optionally checked.** When you tick a tool that isn't
   installed, it shows where the code really lives (most plugins in
   Anthropic's catalog point at their makers' repos). Unless you've said you
   trust the source, it asks whether to check the code first, Anthropic's own
   included: a quick check of what would run on its own (hooks, MCP servers,
   load-time commands), a full scan with a skill scanner if you have one, or
   no check. Results lead with a verdict (looks fine / review before
   installing / don't install) and explain each finding in plain words, and
   it stops for your answer before installing past anything it found.
7. **Feedback, if you want.** After you choose, the quiz shows one optional
   link to a pre-filled feedback issue on this repo: the goal area, the tools
   you chose, where it looked and your platform, never your own words.
   Nothing is sent unless you open it and submit the issue yourself, and you
   can edit or delete any field first. Your own skills and MCP servers are
   listed as `own-skill` or `own-mcp`, not by name.

The inventory never prints secrets: MCP servers are shown by name, transport
and host or command name only.

## What it runs, reads and sends

- **Runs** the Node scripts in `skills/quiz/scripts/` when the quiz runs, and
  `claude plugin list --json` when the docs skill or pane needs the plugin
  list. It's also a mod: a TypeScript hooks module (`hooks/`) that Claude Code
  loads to draw the panes and answer the two tools the quiz calls
  (`mcp__which-tool__ask`, `mcp__which-tool__pick`). Those only show what
  Claude gives them and hand back what you choose.
- **Reads** Claude Code's own config to list your tools (installed plugins,
  settings, `~/.claude.json`, `.mcp.json`, skill, command and agent folders),
  printing only names and descriptions, and the files inside each plugin's own
  folder for the docs. A file that links outside a plugin's folder is skipped.
  It never reads out or prints secret values, and it writes no files. Both
  skills are blocked by Claude Code from reading files that hold keys in the
  turn they run; the docs skill also gets no shell.
- **Fetches**, only when you ask the quiz to look beyond what you have
  installed (Anthropic's catalog, the web or links you paste), public files
  from `raw.githubusercontent.com` and `api.github.com`, without signing in.
  Web searches and pages that aren't on GitHub go through Claude's own search
  and fetch tools.
- **Sends** nothing to its maker. Explain's request goes to your own model
  provider, like the rest of your conversation.

See [PRIVACY.md](PRIVACY.md).

## Install

```bash
claude plugin marketplace add jvdsouza/plugins-quiz
claude plugin install which-tool@plugins-quiz
```

Then restart Claude Code. It needs Claude Code 2.1.337 or later, because older
versions can't draw its panes, plus Node 18 or later for the quiz's scripts.
Because it ships code, it isn't in Anthropic's plugin directory.

To update later, fetch the latest catalog, update, then restart Claude Code:

```bash
claude plugin marketplace update plugins-quiz
claude plugin update which-tool@plugins-quiz
```

Or turn on auto-update for `plugins-quiz` in `/plugin`, under
**Marketplaces**.

If you had `plugins-quiz` or `plugin-shelf` from this marketplace, they're
now part of which-tool. Remove them:

```bash
claude plugin uninstall plugins-quiz@plugins-quiz
claude plugin uninstall plugin-shelf@plugins-quiz
```

To try it without installing, from a clone of the repo:

```bash
claude --plugin-dir plugins/which-tool
```

Run the inventory on its own to see what the quiz works from (needs Node 18+):

```bash
node skills/quiz/scripts/inventory.mjs            # readable list
node skills/quiz/scripts/inventory.mjs --json     # structured
node skills/quiz/scripts/inventory.mjs --cwd ../some-project
node skills/quiz/scripts/inventory.mjs --docs     # plugins only, with where their docs are

node skills/quiz/scripts/sources.mjs --anthropic --match "pdf slides"
node skills/quiz/scripts/sources.mjs owner/repo https://github.com/owner/repo/tree/main/skills/x
```

`sources.mjs` only contacts GitHub, without signing in. Repos without a
marketplace catalog are listed through GitHub's API, which allows 60 requests
an hour without sign-in; past that it says so and asks you to try later.

Check and test the mod with `claude plugin validate .` and `claude plugin test .`.

## Layout

```
.claude-plugin/plugin.json        plugin manifest
skills/quiz/SKILL.md              the quiz and recommendation flow
skills/quiz/scripts/inventory.mjs dependency-free inventory scanner
skills/quiz/scripts/sources.mjs   reads GitHub catalogs, plugins and skills
skills/quiz/scripts/feedback.mjs  builds the optional feedback link (sends nothing)
skills/docs/SKILL.md              plain-words docs for each plugin, in the chat
hooks/register.tsx                the mod: the panes, the two quiz tools, /which-tool:docs
hooks/quiz.ts                     the quiz pane: questions and the checklist
hooks/scan.ts                     reads each plugin's folder for the docs pane
types/index.d.ts                  the mod's state and tool inputs
test/                             the mod's tests (claude plugin test .)
```
