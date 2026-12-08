export type Group = 'active' | 'blocked' | 'review'

export type Ticket = {
  key: string
  status: string
  group: Group
  /** YYYY-MM-DD or null */
  due: string | null
  url: string
}

export type Pr = {
  /** owner/repo#12 on GitHub, group/project!34 on GitLab */
  ref: string
  url: string
  source: 'github' | 'gitlab'
}

/** How one source answered: `off` when it is not configured. */
export type SourceState = { name: 'jira' | 'github' | 'gitlab'; state: 'ok' | 'off' | 'error'; detail?: string }

export type Wip = {
  /** null: Jira is off or did not answer */
  tickets: Ticket[] | null
  /** null: no PR source is on, or none answered. Partial when one of two failed. */
  prs: Pr[] | null
  sources: SourceState[]
  /** YYYY-MM-DD the data was read on, for the overdue check */
  today: string
  /** ms since epoch */
  at: number
}

declare module 'claude-code' {
  interface PluginState {
    'anti-ai-fatigue': { wip: Shaped<Wip | null> }
  }
}
