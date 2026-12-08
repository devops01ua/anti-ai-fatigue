# anti-ai-fatigue-lite

A Claude Code skill that keeps your WIP and review limits while you work with AI
agents.

With an agent it takes one prompt to start another ticket or open another pull
request. You pay for it later in context switches and in a review queue that
grows faster than you read it. With this skill, before Claude starts new work or
opens a PR/MR, it counts what you already have open:

- Active tickets, 3 by default. Blocked tickets count too.
- Your open, non-draft PRs/MRs waiting for review, 5 by default.
- Tickets in review, with no limit, but flagged when they have no due date or are overdue.

At or over a limit, Claude asks "replace or backlog?" and waits. Side findings go
to the backlog instead of being started in the same session.

## Install

```
/plugin install anti-ai-fatigue-lite --marketplace devops01ua/anti-ai-fatigue
```

## How it counts

The skill uses the tools your session already has: a Jira, Linear, GitHub or
GitLab connector, or the gh and glab command lines. If none can read your tracker,
Claude asks you for the numbers. The skill itself contacts no service, sends
nothing anywhere and runs no programs of its own.

## Your own limits

Write them in your CLAUDE.md, for example:

```
anti-ai-fatigue: 2 active tickets, 4 open PRs, active statuses In Progress and Doing
```

## Lite and full

This is the skill alone, so the limits hold as long as Claude follows them. The
full plugin, installed from GitHub, adds a live count of your Jira tickets and
GitHub/GitLab PRs before every prompt, a band above the prompt, a `/wip` pane and
a hard block on opening a PR or MR over the limit:
https://github.com/devops01ua/anti-ai-fatigue

## Privacy

The plugin is one skill: text that tells Claude how to keep your limits. It has
no code, contacts no service and collects nothing. To count your tickets and
PRs, Claude uses the connectors and command lines you already set up, and those
send data under their own terms.

## Support

Open an issue at https://github.com/devops01ua/anti-ai-fatigue/issues

## License

MIT
