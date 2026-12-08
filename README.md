# anti-ai-fatigue

A Claude Code mod, with a skill, that keeps your WIP and review limits while you
work with AI agents.

With an agent it takes one prompt to start another ticket or open another pull
request. You pay for it later in context switches and in a review queue that
grows faster than you read it. This plugin reads your Jira, GitHub and GitLab in
every session and holds the limits you set:

- Active tickets in Jira, 3 by default. A blocked ticket keeps its slot, so moving
  work to "Blocked" does not free room for new work.
- Your open PRs and MRs waiting for review, GitHub and GitLab together, 5 by
  default. Drafts and PRs you mark as paused do not count.
- Tickets in review have no limit, but each needs a due date. The plugin flags the
  ones without one and the overdue ones.

## What it does

Before each prompt it adds a line with the live counts, so Claude knows what you
already have open. At or over a limit, Claude asks "replace or backlog?" before it
starts anything new.

It blocks a new PR or MR over the limit. That covers `gh pr create`,
`glab mr create`, `hub pull-request`, `git push -o merge_request.create` and the
create tools of the GitHub and GitLab MCP servers. The check reads the forges at
the moment of the call, not from a cache.

A band above the prompt shows the counts, for example
`WIP 3/3 (1 blocked) · review 2 · PR/MR 4/5   /wip`, and `/wip` opens a pane with
every ticket, review due date and PR/MR, plus the state of each source.

The skill gives Claude the rules: ask before starting more work, never open a
blocked PR some other way, and put side findings in the backlog.

If Jira, GitHub or GitLab does not answer, the plugin blocks nothing and shows the
count as unknown or partial.

## Requirements

The plugin is a mod: its hooks are a TypeScript module (`hooks/register.tsx`), not
shell scripts, so it needs a Claude Code version that loads mods. It was built and
tested on Claude Code 2.1.339 in the terminal.

The prompt line, the PR/MR block and the skill work wherever the plugin loads. The
band and the `/wip` pane appear only where Claude Code draws mod UI; elsewhere the
counts still reach Claude through the prompt line.

If you already run another WIP hook or mod, turn one of them off or limit this one
with "Only under this folder". Otherwise you see the counts twice.

## Install

```
/plugin install anti-ai-fatigue --marketplace devops01ua/anti-ai-fatigue
```

Answer `y` to add the marketplace, pick a scope, then set the options.

In the desktop app, click + next to the prompt box, then Plugins, Add marketplace
with `devops01ua/anti-ai-fatigue`, then Add plugin.

## Setup

You set the options on install and can change them later in `/config`.

| Option | Default | Notes |
| --- | --- | --- |
| Active ticket limit | 3 | active and blocked tickets |
| Open PR/MR limit | 5 | GitHub and GitLab together |
| Jira site | empty (off) | `https://your-team.atlassian.net` |
| Active / Blocked / Review statuses | `In Progress` / `Blocked` / `In Review, On Review, Code Review` | comma-separated, case ignored |
| Count GitHub PRs | on | |
| GitHub API URL | `https://api.github.com` | `https://<host>/api/v3` for Enterprise Server |
| GitLab host | empty (off) | `gitlab.com` or your own host |
| Paused PRs/MRs | empty | `owner/repo#12, group/project!34` |
| Only under this folder | empty (everywhere) | keeps the plugin to your work folder |

The plugin reads credentials from the environment and does not store them:

- Jira: `JIRA_EMAIL` and `JIRA_API_TOKEN` (an Atlassian API token).
- GitHub: `GITHUB_TOKEN` or `GH_TOKEN`, else the token from `gh auth login`. For
  GitHub Enterprise Server: `GH_ENTERPRISE_TOKEN` or `GITHUB_ENTERPRISE_TOKEN`, else
  `gh auth token --hostname <host>`. A github.com token is never sent to another host.
- GitLab: `GITLAB_TOKEN` with the `read_api` scope.

Read-only tokens are enough, because the plugin only reads. It sends tokens only
over https, and the Jira site and GitHub API URL must use https.

## How it counts

- Tickets: `assignee = currentUser()` in the configured statuses.
- GitHub: your open, non-draft PRs (`is:pr is:open author:@me draft:false`).
- GitLab: your open, non-draft MRs (`scope=created_by_me`).
- The counts refresh at session start and every 5 minutes; `/wip` refreshes them at once.

## Related work

- [wip-nudge](https://dev.to/tompahoward/making-work-in-progress-visible-to-your-ai-agent-5hjn)
  reminds you of open PRs and uncommitted work. This plugin also counts tickets and
  blocks the next PR.
- GitHub's pull request limits cap how many PRs contributors without write access
  can open in one repository. This plugin caps your own open work across all
  repositories.

## License

MIT
