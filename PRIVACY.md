# Privacy

plugins-quiz collects no data. It has no server, no analytics and no
tracking, and it sends nothing about you, your machine or your quiz answers
to anyone, including its maker.

**What it reads.** To list your tools, its script reads Claude Code's own
config files (installed plugins, settings, `~/.claude.json`, `.mcp.json`, and
your skill, command and agent folders) and prints only names and
descriptions. When you look up a plugin with `/plugins-quiz:docs`, Claude also
reads that plugin's README, hooks file and skill descriptions. While the quiz
or docs skill runs, Claude Code itself blocks Claude from reading the files
that hold keys, and during the docs skill from using a shell at all. That
information goes only into your own Claude Code session, which your model
provider processes as it does the rest of your conversation. Secret values
are never read out or printed.

**What it fetches.** Only when you choose Anthropic's catalog or paste GitHub
links, it downloads public files from GitHub (`raw.githubusercontent.com` and
`api.github.com`), without signing in. GitHub sees an ordinary request from
your network, as it does when you browse a repo, under
[GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).
When you choose the web, Claude's own search and fetch tools are used.

**Feedback.** At the end of a quiz it can show a link to a pre-filled feedback
form on this repo's GitHub issues. Nothing is sent unless you open the link
and submit the issue yourself. The issue is public and you can edit or remove
any field first. If you submit one, it stays on GitHub like any other issue,
and the maintainer counts goal areas and chosen tools across issues to see
what people use the quiz for. You can edit your issue at any time, and the
maintainer will delete it if you ask in a comment on it.

**plugin-shelf** (a separate plugin in this repo) reads the same plugin list and
the files inside each plugin's own folder, never your settings, `~/.claude.json`,
`.env` files or credentials. Its picker only shows the list Claude gives it and
hands back the numbers you tick. The one thing it sends is the Explain button's
request, which goes to your own model provider (Haiku) with the plugin's
description, parts and the start of its README. It stores those summaries in
Claude Code's plugin store and writes no files.

**Questions:** open an issue at https://github.com/jvdsouza/plugins-quiz/issues.
