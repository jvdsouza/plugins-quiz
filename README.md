# plugins-quiz

A Claude Code plugin that asks you a few quick questions about what you want
to do, then recommends which of **your installed** plugins, skills, agents and
MCP servers to use, and exactly how to invoke each one.

By default it only recommends what you already have. Installed-but-disabled
plugins are suggested when they fit better, with the command to enable them,
and goals that nothing installed covers are called out. If you want, it also
looks at plugin or skill pages you paste, Anthropic's official catalog on
GitHub and the web, and suggests what's worth installing.

A Markdown-only edition, [which-tool](plugins/which-tool), runs no scripts
and looks only at what you have. It's the edition for Anthropic's plugin
directory. Install one or the other, not both.

A third plugin, [plugin-shelf](plugins/plugin-shelf), is a mod: a pane you
toggle with `/shelf` that shows what every installed plugin holds, plus a
checklist picker that `/plugins-quiz:quiz` uses, when it's installed, so you
can tick any number of its recommendations (which-tool's quiz keeps asking
for numbers in the chat). It runs code inside Claude Code, so it isn't for
the directory either.

## Why

There are a lot of Claude Code plugins, and more are made every day:
thousands of community plugins and skills on GitHub alongside Anthropic's
catalog. I got tired of sifting through them on my own. Claude picks an
installed skill when your request matches its description, but once you have
a lot installed, you still have to remember what's there to ask for it.
Disabled and uninstalled tools never come up, and finding new ones means
browsing the catalog in the CLI.

This plugin does that sifting for you. You say what you want to get done, and
it works out which of your tools fit, how to use each one, what else the work
will need, and what's worth adding.

I plan to keep improving it over time. If it missed a tool it should have
found, or recommended one that didn't fit, the feedback link at the end of the
quiz or an [issue](https://github.com/jvdsouza/plugins-quiz/issues) helps
decide what to fix next.

## Use it

```
/plugins-quiz:quiz
/plugins-quiz:quiz I want to ship my Expo app to TestFlight
/plugins-quiz:quiz help me write docs https://github.com/anthropics/skills
```

Or just ask "what should I use to review this PR?" and Claude picks the skill
up on its own.

### Look up a plugin

```
/plugins-quiz:docs
/plugins-quiz:docs superpowers
```

With no name, you get one line per plugin in the project, turned-off ones
included: what's inside (skills, commands, agents, hooks, MCP server), what
it's for, and where to start. With a name, you get what the plugin is for,
a table of each part with what it does and how to use it, what runs on its
own, where its README and homepage are, and how to turn it on if it's off.
It answers in the chat and writes no files. Or just ask "does superpowers
have an MCP server?"

While it runs, Claude Code itself, not just the skill's instructions, keeps
Claude from using a shell or reading the files that hold your keys
(`~/.claude.json`, settings files, `.mcp.json`, `.env` files, SSH and cloud
credentials). The list of plugins is made before Claude sees the skill, by a
command that takes no input, so nothing you or a plugin's text could slip in
reaches a shell. The block covers the turn the skill runs in; follow-up
questions after it go by the skill's instructions.

How it works:

1. **Inventory.** `skills/quiz/scripts/inventory.mjs` reads
   `~/.claude/plugins/installed_plugins.json`, your settings files,
   `~/.claude.json` and `.mcp.json`, and lists every plugin with its skills,
   commands, agents, MCP and LSP servers, plus standalone skills, commands,
   agents and MCP servers, your platform, and signals about the current
   project. Off macOS it flags tools that may need a Mac. Claude adds
   what it can see in-session (claude.ai connectors, built-ins) and checks
   each item against the live session: ready, not loaded (failed to connect,
   or needs a restart), needs sign-in, or still connecting.
2. **Session context.** Claude reads the conversation so far: what you asked
   for, files touched, commands and errors, git state, and tools already in
   use. From that it works out your current task and likely next steps.
3. **Quiz.** Up to three rounds of multiple-choice questions, built from the
   areas you actually have tools for. When your current task is clear, the
   first question just confirms it ("It looks like you're fixing X. Help with
   that, or that plus what comes after?") instead of starting from scratch.
   It also asks where to look: only what's installed, Anthropic's official
   catalog, the web, links you paste, or any mix.
4. **Look further (optional).** `skills/quiz/scripts/sources.mjs` reads the
   marketplace catalogs, plugin manifests and skills behind GitHub links (and
   `anthropics/claude-plugins-official`, `anthropics/skills` and
   `anthropics/claude-code` when you choose the official catalog), ranks them
   by keywords from your answers, marks what you already have, and gives
   install commands. Links that aren't on GitHub are read with Claude's web
   fetch tool. A web search looks first for plugins published by the maker of
   the tool your task depends on, follows directory sites back to the source
   repo, and labels finds as official or community. All of it is treated as third-party data, and nothing is
   installed unless you ask.
5. **Game plan.** Three to six ranked picks, each with how to invoke it, why it
   fits, and a prompt to try that names your real files and branch, plus a
   workflow when the picks chain together. Tools you're already using aren't
   presented as new, good fits that don't work right now are listed with
   their fix, and up to three not-installed tools appear under "Worth
   installing". Up to three supporting picks cover the rest of the work your
   goal implies but you didn't ask about: testing, review, security (when it
   handles keys, user data or outside content), shipping and automation.
6. **Install, optionally checked.** When you ask it to install a pick, it
   shows where the code really lives (most plugins in Anthropic's catalog
   point at their makers' repos). For third-party code it asks whether to
   check it first: a quick check of what would run on its own (hooks, MCP
   servers, load-time commands), a full scan with a skill scanner if you have
   one, or no check if you trust the source. Results lead with a verdict
   (looks fine / review before installing / don't install) and explain each
   finding in plain words, with what it could reach on your machine, and it
   stops for your answer before installing past anything it found.

7. **Feedback, if you want.** After you choose, the quiz shows one optional
   link to a pre-filled feedback issue on this repo: the goal area, the tools
   you chose, where it looked and your platform, never your own words. It is
   only a link: nothing is sent unless you open it and submit the issue
   yourself, and you can edit or delete any field first. Your own skills and
   MCP servers are listed as `own-skill` or `own-mcp`, not by name.

The inventory never prints secrets: MCP servers are shown by name, transport and
host or command name only.

## What it runs, reads and sends

- **Runs** three Node scripts from `skills/quiz/scripts/`, only when the quiz
  or docs skill is used. Nothing runs on its own: there are no hooks, MCP
  servers or background tasks.
- **Reads** Claude Code's own config to list your tools:
  `~/.claude/plugins/installed_plugins.json`, your settings files,
  `~/.claude.json`, `.mcp.json`, and the skill, command and agent folders.
  When you look up a plugin, it also reads that plugin's README, hooks file
  and skill descriptions, and the homepage and repo in its manifest. It never
  reads or prints secret values, and it writes nothing. Both skills are
  blocked by Claude Code from reading files that hold keys (`~/.claude.json`,
  settings files, `.mcp.json`, `.env` files, SSH and cloud credentials) in
  the turn they run; the docs skill also gets no shell.
- **Fetches**, only when you choose Anthropic's catalog or paste GitHub links:
  public files from `raw.githubusercontent.com` and `api.github.com`,
  without signing in. No token or other secret is read or sent. If you choose
  the web or paste other links, Claude uses its own web search and fetch
  tools.
- **Sends** nothing. No data about you or your quiz leaves your machine. The
  feedback link only opens a GitHub page, and you decide whether to submit it.

See [PRIVACY.md](PRIVACY.md).

## Install

```bash
claude plugin marketplace add jvdsouza/plugins-quiz
claude plugin install plugins-quiz@plugins-quiz
```

Then restart Claude Code. Or from a local clone:

```bash
claude plugin marketplace add /path/to/plugins-quiz
claude plugin install plugins-quiz@plugins-quiz
```

Add the pane and picker (optional):

```bash
claude plugin install plugin-shelf@plugins-quiz
```

Or try it without installing:

```bash
claude --plugin-dir /path/to/plugins-quiz
```

Run the inventory on its own to see what the quiz works from (needs Node 18+):

```bash
node skills/quiz/scripts/inventory.mjs            # readable list
node skills/quiz/scripts/inventory.mjs --json     # structured
node skills/quiz/scripts/inventory.mjs --cwd ../some-project
node skills/quiz/scripts/inventory.mjs --docs   # plugins only, with where their docs are

node skills/quiz/scripts/sources.mjs --anthropic --match "pdf slides"
node skills/quiz/scripts/sources.mjs owner/repo https://github.com/owner/repo/tree/main/skills/x
```

`sources.mjs` only contacts GitHub, without signing in. Repos without a
marketplace catalog are listed through GitHub's API, which allows 60 requests
an hour without sign-in; past that it says so and asks you to try later.

## Layout

```
.claude-plugin/plugin.json        plugin manifest
.claude-plugin/marketplace.json   lets this repo be added as a marketplace
skills/quiz/SKILL.md              the quiz and recommendation flow
skills/docs/SKILL.md              plain-words docs for each installed plugin
skills/quiz/scripts/inventory.mjs dependency-free inventory scanner
skills/quiz/scripts/sources.mjs   reads GitHub catalogs, plugins and skills
skills/quiz/scripts/feedback.mjs  builds the optional feedback link (sends nothing)
.github/ISSUE_TEMPLATE/           the feedback issue form
plugins/which-tool/               the Markdown-only edition (its own plugin)
plugins/plugin-shelf/             the /shelf pane and the quiz's picker (a mod)
.github/workflows/traffic.yml     repo upkeep: saves traffic weekly (not part of the plugin)
```
