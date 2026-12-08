---
name: anti-ai-fatigue
description: Use before starting a new ticket, branch, side task or pull request while other work may be open, when the user asks about their WIP, open PRs/MRs, review load or what to finish first, and when a new finding comes up in the middle of a task. Checks the user's open work against their WIP and review limits and asks "replace or backlog?" before adding more.
---

# Anti AI fatigue: WIP and review limits

With an agent it takes one prompt to start another ticket or open another PR. The
user pays later in context switches and in a review queue that grows faster than
they read it. This skill keeps two limits:

- Active tickets: 3 by default. Tickets in a blocked status count too, so moving
  work to "Blocked" does not free room for new work.
- The user's open, non-draft PRs/MRs waiting for review, all repositories
  together: 5 by default.

Tickets in review have no limit, but each needs a due date.

The user can set other limits or status names in their CLAUDE.md, for example
"anti-ai-fatigue: 2 active tickets, 4 open PRs, active statuses In Progress and
Doing". Use those when they are there.

## Count before you add work

Before you start a new ticket, branch or side task, or open a PR/MR, count what
is open. Use the tools this session has:

- Tickets: a Jira, Linear or GitHub Issues tool, searching for issues assigned to
  the user in an active, blocked or review status.
- PRs/MRs: a GitHub or GitLab tool, or the gh or glab command line, listing the
  user's own open pull or merge requests and leaving out drafts.

If no tool can read a tracker, ask the user for the numbers. Do not guess them,
and do not count from your memory of the conversation.

Say the result in one line, for example "WIP 3/3 (1 blocked), review 2, PR/MR 4/5".

## Rules

1. At or over a limit, ask first. State the count, ask the user "replace or
   backlog?" and wait for the answer.
   - Replace: the user picks which open item to finish, close, pause or hand over first.
   - Backlog: the new item is written down as a ticket or a note and not started now.
2. Under the limit, go ahead, and mention the new count once.
3. Put side findings in the backlog. Something new found during a task becomes a
   backlog item linked to the current work, and you do not start it in the same session.
4. Point out review tickets with no due date or past their due date, once per session.
5. When the user says to go over a limit for this one item, do it, and say the
   count that results.

## How the user can free a slot

These are the user's choices, not yours:

- Get a PR/MR reviewed and merged, or close it.
- Mark a PR/MR as draft while it waits on something else. Drafts do not count.
- Finish a ticket or move it back to the backlog.

Never close, draft or move the user's PRs or tickets yourself to get under a limit.

## The full plugin

This skill relies on Claude following the rules. The full anti-ai-fatigue plugin
on GitHub adds a live count before every prompt and blocks a new PR or MR over the
limit: https://github.com/devops01ua/anti-ai-fatigue
