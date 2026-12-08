---
name: anti-ai-fatigue
description: Use when the anti-ai-fatigue WIP line shows a limit reached (AT LIMIT or OVER LIMIT), when the plugin blocked a PR or MR, before starting a new ticket, branch or side task while other work is open, or when the user asks about their WIP, open PRs/MRs, review load or what to finish first. Keeps the user's own work-in-progress and review limits and never works around them.
---

# Anti AI fatigue: WIP and review limits

With an agent it takes one prompt to start another ticket or open another PR. The
user pays later in context switches and in a review queue that grows faster than
they read it. This plugin holds two limits the user set:

- Active tickets: Jira statuses in the active and blocked groups. A blocked ticket
  keeps its slot, so moving work to "Blocked" does not free room for new work.
- Open PRs/MRs waiting for review, GitHub and GitLab together. Drafts and paused
  ones do not count.

Tickets in review have no limit, but each needs a due date.

## What you see

Each prompt comes with a line such as
`Live WIP (anti-ai-fatigue): active tickets 3/3 AT LIMIT: ...`. It is read from the
trackers every 5 minutes, so trust it over your own memory of what is open. The
PR/MR block reads the forges at the moment of the call.

## Rules

1. At or over a limit, ask first. Before starting new work or opening a PR/MR,
   state the count, ask the user "replace or backlog?" and wait for the answer.
   - Replace: the user picks which open item to finish, close, pause or hand over first.
   - Backlog: the new item is written down as a ticket or a note and not started now.
2. A blocked PR/MR stays blocked. When the plugin denies one, do not open it another
   way: no API call with curl, no other CLI or MCP tool, no other spelling of the
   push option. Tell the user, show the list and ask "replace or backlog?".
3. Put side findings in the backlog. Something new found during a task becomes a
   backlog item linked to the current work, and you do not start it in the same session.
4. Point out review tickets with no due date or past their due date, once per session.
5. A source that does not answer blocks nothing. Say the count is unknown or
   partial instead of guessing it.

## How the user can free a slot

These are the user's choices, not yours:

- Get a PR/MR reviewed and merged, or close it.
- Mark a PR/MR as draft while it waits on something else. Drafts do not count.
- Add a paused PR/MR to the plugin setting "Paused PRs/MRs" (`/config`).
- Finish a ticket or move it back to the backlog.

Never change the limits, the paused list or a ticket status yourself to get past a
limit.

## Commands

`/wip` opens the WIP pane with active and blocked tickets, review tickets and their
due dates, open PRs/MRs and the state of each source.
