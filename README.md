# which-tool

**Find the right Claude Code tool for what you're doing, from what you
already have.**

which-tool is a Claude Code plugin. It asks you a few quick questions about
what you want to get done, then recommends which of your installed plugins,
skills, agents and MCP servers to use, and exactly how to use each one. You
tick the ones you want in a checklist beside the chat, the way you would in
an installer. Claude then installs any that are missing, gives you the command
to turn on any that are off, and starts the first one that's ready.

It also explains any plugin you have installed: what it's for, what's inside
it, and how to use each part.

## What it's for

There are a lot of Claude Code plugins, and more are made every day:
thousands of community plugins and skills on GitHub alongside Anthropic's
own catalog. Once you have a few installed, it gets hard to remember what's
there, and a plugin's name doesn't tell you much ("superpowers"?). Claude
picks an installed skill when your request matches its description, but you
still have to know to ask for it. Tools you've turned off never come up, and
finding new ones means browsing catalogs by hand.

which-tool does that sifting for you. You say what you want to get done, and
it works out:

- which of your tools fit, ranked, with what to type and a prompt to try;
- what else the work will need (testing, review, security, shipping);
- which of your turned-off plugins would help, and how to turn them on;
- if you want, what's worth installing from Anthropic's catalog, the web, or
  plugin and skill pages you paste;
- what nothing you have covers yet.

I plan to keep improving it. If it missed a tool it should have found, or
recommended one that didn't fit, use the feedback link at the end of the quiz
or open an [issue](https://github.com/jvdsouza/plugins-quiz/issues).

## Usage

### Get recommendations

```
/which-tool:quiz
/which-tool:quiz I want to ship my Expo app to TestFlight
/which-tool:quiz help me write docs https://github.com/anthropics/skills
```

Or just ask Claude "what should I use to review this PR?" and it runs the
quiz on its own.

1. **Questions.** A pane opens beside the chat with up to three short rounds
   of questions, one per page. Pick an answer with its number key or a click,
   or type your own in the Other field, then press Next. If Claude can already
   tell what you're working on, the first question just confirms it.
2. **Your game plan.** Claude writes up the tools that fit in the chat: what
   each does for your goal, how to use it, why it fits, and a prompt to try.
3. **The checklist.** The pane shows every recommended tool, grouped by
   business function (Engineering, Security, Marketing...):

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

   - `*` items are recommended and start ticked; `+` items are also helpful
     and start unticked.
   - **Search** filters by tool name and description; **Function** filters
     the groups (type "sec" or "market"). Tab takes you to them, and Enter
     back to the list.
   - Keys 1-9 tick the tool with that number, `a` ticks everything shown,
     `d` is Done, and Esc closes the pane without choosing.
4. **Claude acts on your ticks.** It starts the first ready tool, gives the
   command to turn on any that are off, and installs any that aren't
   installed. Before installing, it shows where the code really lives,
   offers to check it first, and explains anything it finds in plain words.

### Look up a plugin

```
/which-tool:docs
/which-tool:docs superpowers
```

This opens a docs pane listing every plugin that applies in your current
folder, turned-off ones included. Pick one to see:

- its skills, commands, agents, MCP and LSP servers and hooks;
- the exact name to type or ask for, for each one;
- which skills only you can type;
- where its README and homepage are;
- how to turn it on, if it's off.

**Search** at the top right filters the list, and a plugin's parts once
you're in it. **Explain** gives a short plain-words summary from a small
model (Haiku); it's the only part of the pane that uses a model. Opening the
pane costs nothing. You can also just ask in the chat: "what does
superpowers do?", "does qmd have an MCP server?"

### Where the panes work

The panes open in Claude Code in a terminal, in the desktop app, and in the
VS Code extension, where you click instead of using keys. In a terminal, each
button shows the key that presses it, Tab moves to the next button or field,
and Enter presses the one you're on. Clicking works there only in
[fullscreen mode](https://code.claude.com/docs/en/fullscreen).

Typing `/which-tool:quiz` or `/which-tool:docs` opens its pane in a terminal
of any width. When Claude starts the quiz on its own, the window has to be at
least 144 columns wide, or 110 once you've opened the quiz yourself, because
Claude Code keeps panes you didn't ask for out of small windows. In a narrower
one the quiz asks in the chat instead, and you reply with numbers.

Elsewhere (the mobile app, `claude -p`, other hosts), both work in the chat.

## Installation

You need Claude Code 2.1.337 or later, because older versions can't draw
which-tool's panes, and Node 18 or later for the quiz's scripts. It's tested
on Claude Code 2.1.358. `claude --version` shows yours, and `claude update`
gets the latest.

From a terminal:

```bash
claude plugin marketplace add jvdsouza/plugins-quiz
claude plugin install which-tool@plugins-quiz
```

Or inside Claude Code:

```
/plugin marketplace add jvdsouza/plugins-quiz
/plugin install which-tool@plugins-quiz
```

Then restart Claude Code. It installs for you (user scope) in every project.
To install it for one project only, run the terminal install command from
that project's folder with `--scope local` (just you) or `--scope project`
(turned on for everyone in the repo, though each person still installs it).

As a mod, it includes code that runs inside Claude Code (to draw the panes),
plus Node scripts (to list your tools). Because of that, it isn't in
Anthropic's plugin directory. See what it runs, reads and sends below.

### Try it without installing

```bash
git clone https://github.com/jvdsouza/plugins-quiz
claude --plugin-dir plugins-quiz/plugins/which-tool
```

## Updating

Fetch the latest catalog, then update the plugin:

```bash
claude plugin marketplace update plugins-quiz
claude plugin update which-tool@plugins-quiz
```

Then restart Claude Code. If you installed it for one project, run the update
from that project's folder with the same `--scope` you installed it with.

Or inside Claude Code, run `/plugin`, open the **Marketplaces** tab, select
`plugins-quiz` and choose **Update marketplace**. To get new versions
automatically, turn on auto-update in the same menu; it's off by default for
marketplaces like this one.

`claude plugin list` shows which version you have; the latest is in
[plugins/which-tool/.claude-plugin/plugin.json](plugins/which-tool/.claude-plugin/plugin.json).

### Coming from plugins-quiz or plugin-shelf

Both are now part of which-tool and no longer get updates. Remove them, then
install which-tool as above:

```bash
claude plugin uninstall plugins-quiz@plugins-quiz
claude plugin uninstall plugin-shelf@plugins-quiz
```

### Uninstalling

```bash
claude plugin uninstall which-tool@plugins-quiz
claude plugin marketplace remove plugins-quiz    # optional
```

## What it runs, reads and sends

- **Runs** its Node scripts when the quiz runs, `claude plugin list` for the
  docs, and the pane code, which Claude Code loads with each session. It
  starts no background processes.
- **Reads** your Claude Code setup to list your tools (names and descriptions
  only, never secret values) and the files inside each plugin's own folder.
  While its skills run, Claude Code itself blocks Claude from reading the
  files that hold your keys.
- **Fetches** public files from GitHub, without signing in, only when you ask
  the quiz to look beyond what you have installed (Anthropic's catalog, the
  web or links you paste). Web searches and pages that aren't on GitHub go
  through Claude's own search and fetch tools.
- **Sends** nothing to its maker. Explain's request goes to your own model
  provider, like the rest of your conversation. The feedback link is only a
  link: nothing is sent unless you submit the issue yourself.

Details: [plugins/which-tool/README.md](plugins/which-tool/README.md) (how
the quiz works, the scripts, the layout) and
[plugins/which-tool/PRIVACY.md](plugins/which-tool/PRIVACY.md).

## This repo

```
.claude-plugin/marketplace.json   lets this repo be added as a marketplace (named plugins-quiz)
plugins/which-tool/               the plugin
.github/ISSUE_TEMPLATE/           the feedback issue form
.github/workflows/traffic.yml     repo upkeep: saves traffic weekly (not part of the plugin)
```

MIT licensed.
