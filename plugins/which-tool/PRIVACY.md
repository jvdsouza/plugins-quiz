# Privacy

which-tool collects no data. It has no server, no analytics and no
tracking, and it sends nothing about you, your machine or your quiz answers
to its maker. Your answers go to Claude, like anything else you tell it.

**What it reads.** To list your tools, the quiz's script reads Claude Code's
own config files (installed plugins, settings, `~/.claude.json`, `.mcp.json`,
and your skill, command and agent folders) and prints only names and
descriptions; secret values are never read out or printed. The docs, in the
chat or the pane, use the ids, scopes and folders that
`claude plugin list --json` prints, and the files inside each plugin's own
folder: its manifest, skill, command and agent files, hooks file and README.
The docs pane skips any file that links outside a plugin's folder, and keeps
only server names from `.mcp.json` and `.lsp.json`. While the quiz or docs
skill runs, Claude Code itself blocks Claude from reading the files that hold
keys (`~/.claude.json`, settings files, `.mcp.json`, `.env` files, SSH and
cloud credentials), and during the docs skill from using a shell at all. What
it reads goes only into your own Claude Code session, which your model
provider processes as it does the rest of your conversation.

**The panes.** The quiz and docs panes run inside Claude Code as a mod. The
quiz pane shows only the questions and tools Claude gives it and hands back
what you choose. The docs pane's **Explain** button sends the plugin's
description, parts and the start of its README to your own model provider
(Haiku) for a short summary, which is kept in Claude Code's plugin store on
your machine. Nothing else in the panes uses a model or the network, and
they write no files.

**What it fetches.** Only when you ask the quiz to look beyond what you have
installed (Anthropic's catalog, the web or links you paste), it downloads
public files from GitHub (`raw.githubusercontent.com` and `api.github.com`),
without signing in. GitHub sees an ordinary request from your network, as it
does when you browse a repo, under
[GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).
If you choose the web, Claude also searches it with its own search tool, using
a few words about your task, such as the framework you're working with. Pages
that aren't on GitHub are read with Claude's own fetch tool.

**Feedback.** At the end of a quiz it can show a link to a pre-filled feedback
form on this repo's GitHub issues. Tools from plugins outside Anthropic's
official marketplace appear as `other-plugin`, and your own skills, commands,
agents and MCP servers as `own-skill`, `own-command`, `own-agent` or
`own-mcp`, not by name. Nothing is sent unless you open the link and submit
the issue yourself. The issue is public and you can edit or remove any field
first. If you submit one, it stays on GitHub like any other issue, and the
maintainer counts goal areas and chosen tools across issues to see what
people use the quiz for. You can edit your issue at any time, and the
maintainer will delete it if you ask in a comment on it.

**Questions:** open an issue at https://github.com/jvdsouza/plugins-quiz/issues.
