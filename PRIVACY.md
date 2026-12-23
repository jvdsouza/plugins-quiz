# Privacy

plugins-quiz collects no data. It has no server, no analytics and no
tracking, and it sends nothing about you, your machine or your quiz answers
to anyone, including its maker.

**What stays on your machine.** To list your tools it reads Claude Code's own
config files (installed plugins, settings, `~/.claude.json`, `.mcp.json`, and
your skill, command and agent folders). That information goes only into your
own Claude Code session. Secret values are never read out or printed.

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

**Questions:** open an issue at https://github.com/jvdsouza/plugins-quiz/issues.
