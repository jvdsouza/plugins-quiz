# Privacy

which-tool collects no data. It has no server, no analytics and no
tracking, and it sends nothing about you, your machine or your quiz answers
to anyone, including its maker.

**What it reads.** To list your tools, Claude uses what is
already in your session (loaded skills, agents and MCP tools), the ids,
scopes and folders that `claude plugin list --json` prints for installed
plugins, the descriptions in those plugins' skill, command and agent files,
your own skill, command and agent folders, the names of files at the top of
your current folder, and the dependency names in its `package.json`. When
you look up a plugin with `/which-tool:docs`, it also reads that plugin's
README, its hooks file and the homepage and repo in its manifest. That
information goes only into your own Claude Code session, which your model
provider processes as it does the rest of your conversation. The skill tells
Claude never to read Claude Code's config files that hold secrets
(`~/.claude.json`, `settings.json`, `.mcp.json`, `.env` files) and
never to run `claude mcp list` or `claude mcp get`. In the turn a skill runs,
Claude Code itself also blocks those reads, and during the docs skill Claude
has no shell at all.

**What it fetches.** Nothing. It doesn't search the web or download
anything.

**Feedback.** At the end of a quiz it can show a link to a pre-filled feedback
form on this repo's GitHub issues. Tools from plugins outside Anthropic's
official marketplace appear as `other-plugin`, and your own skills, commands,
agents and MCP servers as `own-skill`, `own-command`, `own-agent` or
`own-mcp`, not by name. Nothing is sent unless you open the link
and submit the issue yourself. The issue is public and you can edit or remove
any field first. If you submit one, it stays on GitHub like any other issue,
and the maintainer counts goal areas and chosen tools across issues to see
what people use the quiz for. You can edit your issue at any time, and the
maintainer will delete it if you ask in a comment on it.

**Questions:** open an issue at https://github.com/jvdsouza/plugins-quiz/issues.
