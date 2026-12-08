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

The same marketplace has `anti-ai-fatigue-lite`, the skill alone with no hooks and
no code. It gives Claude the same rules but no live count and no block. Use it
where mods are not allowed; its files are in `directory/`.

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

### Credentials

Give each token in the plugin settings. Claude Code keeps settings marked
sensitive in secure storage, and the plugin sends each token only to its own host.
If a setting is empty, the plugin falls back to the environment:

| Setting | Sent to | Fallback |
| --- | --- | --- |
| Jira email and Jira API token | the Jira site | `JIRA_EMAIL`, `JIRA_API_TOKEN` |
| GitHub token | the GitHub API URL | github.com: `GITHUB_TOKEN` or `GH_TOKEN`; Enterprise Server: `GH_ENTERPRISE_TOKEN` or `GITHUB_ENTERPRISE_TOKEN`; then `gh auth token --hostname <host>` |
| GitLab token (`read_api`) | the GitLab host | `GITLAB_TOKEN` |

Read-only tokens are enough, because the plugin only reads. The Jira site and the
GitHub API URL must use https, the GitLab host must be a plain host name, and a
github.com token is never sent to an Enterprise Server host.

## What it sends and where

The plugin makes GET requests only, over https, to the three hosts you configure:

- Jira site: `GET /rest/api/3/search/jql` with the JQL
  `assignee = currentUser() AND status in (<your statuses>)`, fields `status` and
  `duedate`, using basic auth with your email and API token.
- GitHub API URL (`https://api.github.com` by default): `GET /search/issues` with
  `is:pr is:open author:@me draft:false`, using your token as a bearer token.
- GitLab host: `GET /api/v4/merge_requests?state=opened&scope=created_by_me`, using
  your token in the `PRIVATE-TOKEN` header.

Nothing else leaves your machine. The plugin sends no telemetry and writes
nothing to these services. A source you leave empty is never contacted.

## Programs it runs

One, and only when no GitHub token is set in the settings or the environment:
`gh auth token --hostname <host>`, to reuse the login of the GitHub CLI for the
configured host. If `gh` is not installed, GitHub counts are off.

## What the hooks do

- `session.start`: registers `/wip`, reads the counts, and reads them again every
  5 minutes.
- `prompt.submit`: adds one line with the current counts to the context of your
  prompt. It does not change your text.
- `tool.call`: looks at every tool call. For a shell command or an MCP tool that
  opens a PR or MR (the list is under "What it does"), it reads your open PRs/MRs
  at once and, at or over the limit, denies the call with the list. Every other
  call passes unchanged; the plugin does not log or keep them.
- `ui.render`: draws the band above the prompt and the `/wip` pane.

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
