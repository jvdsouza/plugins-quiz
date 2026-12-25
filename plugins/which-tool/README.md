# which-tool

A Claude Code plugin that asks you a few quick questions about what you want
to do, then recommends which of the plugins, skills, agents and MCP servers
**you already have** to use, and exactly how to invoke each one.

It's made only of Markdown: no scripts, hooks or MCP servers. It's the
directory edition of [plugins-quiz](https://github.com/jvdsouza/plugins-quiz),
which can also search Anthropic's catalog, the web and links you paste.

## Why

There are a lot of Claude Code plugins, and more are made every day. Claude
picks an installed skill when your request matches its description, but once
you have a lot installed, you still have to remember what's there to ask for
it, and plugins you've turned off never come up. This plugin does the sifting
for you: you say what you want to get done, and it works out which of your
tools fit, how to use each one, and what else the work will need.

I plan to keep improving it over time. If it missed a tool it should have
found, or recommended one that didn't fit, the feedback link at the end of the
quiz or an [issue](https://github.com/jvdsouza/plugins-quiz/issues) helps
decide what to fix next.

## Use it

```
/which-tool:quiz
/which-tool:quiz I want to ship my Expo app to TestFlight
```

Or just ask "which of my tools should I use to review this PR?" and Claude
picks the skill up on its own.

### Look up a plugin

```
/which-tool:docs
/which-tool:docs superpowers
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
credentials). The list of plugins is made before Claude sees the skill, by
one fixed command that takes no input, so nothing you or a plugin's text
could slip in reaches a shell. The block covers the turn the skill runs in;
follow-up questions after it go by the skill's instructions.

How it works:

1. **Inventory.** Claude starts from what's loaded in your session: skills,
   agents, MCP tools and built-ins. It runs `claude plugin list --json`,
   filtered to each plugin's id, scope, state and folder, to find plugins
   that are turned off, and reads the descriptions in their skill, command
   and agent files. It also finds your own skills that only you can type.
   Each tool is marked ready, disabled, not loaded, needs sign-in, or still
   connecting.
2. **Session context.** Claude reads the conversation so far (what you asked
   for, files touched, errors, git state, tools already in use) to work out
   your current task and likely next steps.
3. **Quiz.** Up to three rounds of multiple-choice questions, built from the
   areas you actually have tools for. When your current task is clear, the
   first question just confirms it.
4. **Game plan.** Three to six ranked picks, each with how to invoke it, why it
   fits, and a prompt to try that names your real files and branch, plus a
   workflow when the picks chain together. Up to three supporting picks cover
   the rest of the work your goal implies: testing, review, security, shipping
   and automation. Plugins that are turned off are listed with the command to
   enable them.
5. **Feedback, if you want.** After you choose, the quiz shows one optional
   link to a pre-filled feedback issue: the goal area, the tools you chose and
   your platform, never your own words. Tools from plugins outside
   Anthropic's official marketplace are listed as `other-plugin`, and your
   own skills and MCP servers as `own-skill` or `own-mcp`, not by name.
   Nothing is sent unless you open the link and submit the issue yourself.

## What it runs, reads and sends

- **Runs** `claude plugin list --json`, filtered, and `claude plugin enable`
  only when you ask it to turn a plugin on. Nothing runs on its own.
- **Reads** what's in your session, the descriptions in installed plugins'
  skill, command and agent files, and, when you look one up, its README,
  hooks file and manifest links, your own skill, command and agent folders,
  the file names at the top of your current folder, and the dependency names
  in its `package.json`. It's told never to read the config files that
  hold secrets (`~/.claude.json`, settings files, `.mcp.json`, `.env`), and
  in the turn a skill runs, Claude Code itself blocks those reads. The docs
  skill also gets no shell.
- **Fetches** nothing, and **sends** nothing.

See [PRIVACY.md](PRIVACY.md).

## Install

```
/plugin install which-tool --marketplace jvdsouza/plugins-quiz
```

Or with the CLI:

```bash
claude plugin marketplace add jvdsouza/plugins-quiz
claude plugin install which-tool@plugins-quiz
```

Then restart Claude Code. Install this or plugins-quiz, not both: they answer
the same questions.

To try it without installing, from a clone of the repo:

```bash
claude --plugin-dir plugins/which-tool
```
