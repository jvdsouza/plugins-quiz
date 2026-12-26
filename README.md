# which-tool

A Claude Code plugin that asks you a few quick questions about what you want
to do, then recommends which of **your installed** plugins, skills, agents and
MCP servers to use, and exactly how to invoke each one. You tick the ones you
want in a checklist beside the chat, grouped by business function, with the
recommended ones already ticked, like an installer. If you want, it also looks
at Anthropic's official catalog, the web and links you paste.

It also explains any installed plugin: what it's for, what's inside it and how
to use each part.

```
/which-tool:quiz I want to ship my Expo app to TestFlight
/which-tool:docs superpowers
```

## Why

There are a lot of Claude Code plugins, and more are made every day:
thousands of community plugins and skills on GitHub alongside Anthropic's
catalog. I got tired of sifting through them on my own. Claude picks an
installed skill when your request matches its description, but once you have
a lot installed, you still have to remember what's there to ask for it.
Disabled and uninstalled tools never come up, and finding new ones means
browsing the catalog in the CLI. which-tool does that sifting for you.

I plan to keep improving it over time. If it missed a tool it should have
found, or recommended one that didn't fit, the feedback link at the end of the
quiz or an [issue](https://github.com/jvdsouza/plugins-quiz/issues) helps
decide what to fix next.

## Install

```bash
claude plugin marketplace add jvdsouza/plugins-quiz
claude plugin install which-tool@plugins-quiz
```

Then restart Claude Code. It needs a Claude Code version with mods, and the
panes need Claude Code in a terminal or the desktop app; elsewhere it asks in
the chat.

If you had `plugins-quiz` or `plugin-shelf` from this marketplace, they're now
part of which-tool: uninstall them (`claude plugin uninstall
plugins-quiz@plugins-quiz`, `claude plugin uninstall plugin-shelf@plugins-quiz`).

**Everything else** (how it works, what it reads and sends, the scripts, the
layout) is in [plugins/which-tool/README.md](plugins/which-tool/README.md),
with privacy in [plugins/which-tool/PRIVACY.md](plugins/which-tool/PRIVACY.md).

## This repo

```
.claude-plugin/marketplace.json   lets this repo be added as a marketplace
plugins/which-tool/               the plugin
.github/ISSUE_TEMPLATE/           the feedback issue form
.github/workflows/traffic.yml     repo upkeep: saves traffic weekly (not part of the plugin)
```
