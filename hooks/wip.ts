// Pure logic: config, parsing of the three APIs, the context line, PR/MR command detection.
// No engine calls here, so all of it is unit-tested; register.tsx wires it to the engine.

import type { Group, Pr, Ticket, Wip } from '../types'

export type Config = {
  ticketLimit: number
  prLimit: number
  jiraSite: string
  active: string[]
  blocked: string[]
  review: string[]
  github: boolean
  githubApi: string
  gitlabHost: string
  ignore: string[]
  onlyUnder: string
  /** From userConfig; empty means fall back to the environment. */
  jiraEmail: string
  jiraToken: string
  githubToken: string
  gitlabToken: string
}

export const splitList = (s: unknown): string[] =>
  typeof s === 'string'
    ? s
        .split(',')
        .map(x => x.trim())
        .filter(x => x !== '')
    : []

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : d)
const str = (v: unknown, d: string): string => (typeof v === 'string' ? v.trim() : d)
const noSlash = (s: string): string => s.replace(/\/+$/, '')

export const parseConfig = (o: Readonly<Record<string, unknown>>): Config => ({
  ticketLimit: num(o.ticket_limit, 3),
  prLimit: num(o.pr_limit, 5),
  jiraSite: noSlash(str(o.jira_site, '')),
  active: splitList(o.jira_active_statuses ?? 'In Progress'),
  blocked: splitList(o.jira_blocked_statuses ?? 'Blocked'),
  review: splitList(o.jira_review_statuses ?? 'In Review, On Review, Code Review'),
  github: o.github !== false,
  githubApi: noSlash(str(o.github_api, 'https://api.github.com')) || 'https://api.github.com',
  gitlabHost: str(o.gitlab_host, '')
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, ''),
  ignore: splitList(o.ignore),
  onlyUnder: noSlash(str(o.only_under, '')),
  jiraEmail: str(o.jira_email, ''),
  jiraToken: str(o.jira_api_token, ''),
  githubToken: str(o.github_token, ''),
  gitlabToken: str(o.gitlab_token, ''),
})

/** Whether a configured URL uses https; tokens are only ever sent over https. */
export const isHttps = (url: string): boolean => /^https:\/\/[^/\s]+/i.test(url)

/** A bare host name, optionally with a port: no scheme, path, user info or spaces. */
export const isHostName = (h: string): boolean => /^[a-z0-9.-]+(:\d+)?$/i.test(h)

/** The host of the GitHub API URL: api.github.com means github.com, anything else is GitHub Enterprise Server. */
export const githubHost = (c: Config): string => {
  const host = (c.githubApi.match(/^https?:\/\/([^/:\s]+)/i)?.[1] ?? '').toLowerCase()
  return host === 'api.github.com' ? 'github.com' : host
}

export const isUnder = (cwd: string | undefined, root: string): boolean =>
  root === '' || (cwd !== undefined && (cwd === root || cwd.startsWith(root + '/')))

// --- Jira

/** The status group a Jira status falls in; case and spacing ignored. */
export const groupOf = (status: string, c: Config): Group | null => {
  const s = status.trim().toLowerCase()
  const has = (list: string[]) => list.some(x => x.toLowerCase() === s)
  if (has(c.blocked)) return 'blocked'
  if (has(c.active)) return 'active'
  if (has(c.review)) return 'review'

  return null
}

/** Query string without URLSearchParams, which a hooks module may not have. */
export const query = (params: Record<string, string>): string =>
  Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&')

const jqlQuote = (s: string): string => `"${s.replace(/["\\]/g, '\\$&')}"`

export const jiraJql = (c: Config): string =>
  `assignee = currentUser() AND status in (${[...c.active, ...c.blocked, ...c.review].map(jqlQuote).join(', ')}) ORDER BY updated DESC`

export const jiraUrl = (c: Config): string =>
  `${c.jiraSite}/rest/api/3/search/jql?` +
  query({ jql: jiraJql(c), fields: 'status,duedate', maxResults: '100' })

export const parseJira = (text: string, c: Config): Ticket[] | null => {
  try {
    const body = JSON.parse(text) as {
      issues?: { key?: string; fields?: { status?: { name?: string }; duedate?: string | null } }[]
    }
    if (!Array.isArray(body.issues)) return null
    const out: Ticket[] = []
    for (const i of body.issues) {
      const status = i.fields?.status?.name ?? ''
      const group = groupOf(status, c)
      if (!i.key || group === null) continue
      out.push({ key: i.key, status, group, due: i.fields?.duedate ?? null, url: `${c.jiraSite}/browse/${i.key}` })
    }

    return out
  } catch {
    return null
  }
}

// --- GitHub and GitLab

export const githubUrl = (c: Config): string =>
  `${c.githubApi}/search/issues?` + query({ q: 'is:pr is:open author:@me draft:false', per_page: '100' })

export const parseGithub = (text: string): Pr[] | null => {
  try {
    const body = JSON.parse(text) as {
      items?: { number?: number; html_url?: string; repository_url?: string; draft?: boolean }[]
    }
    if (!Array.isArray(body.items)) return null

    return body.items
      .filter(i => i.draft !== true && typeof i.number === 'number' && typeof i.html_url === 'string')
      .map(i => {
        const repo = (i.repository_url ?? '').split('/repos/')[1] ?? ''
        return { ref: `${repo}#${i.number}`, url: i.html_url as string, source: 'github' as const }
      })
  } catch {
    return null
  }
}

export const gitlabUrl = (c: Config): string =>
  `https://${c.gitlabHost}/api/v4/merge_requests?` +
  query({ state: 'opened', scope: 'created_by_me', per_page: '100' })

export const parseGitlab = (text: string): Pr[] | null => {
  try {
    const list = JSON.parse(text) as {
      draft?: boolean
      work_in_progress?: boolean
      web_url?: string
      references?: { full?: string }
    }[]
    if (!Array.isArray(list)) return null

    return list
      .filter(m => m.draft !== true && m.work_in_progress !== true && typeof m.web_url === 'string')
      .map(m => ({ ref: m.references?.full ?? (m.web_url as string), url: m.web_url as string, source: 'gitlab' as const }))
  } catch {
    return null
  }
}

/** Drops paused PRs/MRs: an ignore entry matches the ref or the URL. */
export const withoutIgnored = (prs: Pr[], ignore: readonly string[]): Pr[] =>
  prs.filter(p => !ignore.some(x => x === p.ref || x === p.url))

// --- What counts

export const counted = (w: Wip): Ticket[] | null =>
  w.tickets === null ? null : w.tickets.filter(t => t.group === 'active' || t.group === 'blocked')

export const inReview = (w: Wip): Ticket[] | null => (w.tickets === null ? null : w.tickets.filter(t => t.group === 'review'))

export const dueLabel = (t: Ticket, today: string): string =>
  t.due === null ? 'no due date' : t.due < today ? `OVERDUE, due ${t.due}` : `due ${t.due}`

export const limitTag = (n: number, limit: number): string => (n > limit ? ' OVER LIMIT' : n === limit ? ' AT LIMIT' : '')

const failed = (w: Wip, names: string[]): string[] =>
  w.sources.filter(s => names.includes(s.name) && s.state === 'error').map(s => s.name)

const isOn = (w: Wip, names: string[]): boolean => w.sources.some(s => names.includes(s.name) && s.state !== 'off')

/** The line the model reads beside each prompt; undefined when nothing is configured. */
export const contextLine = (w: Wip, c: Config): string | undefined => {
  const parts: string[] = []
  if (isOn(w, ['jira'])) {
    const act = counted(w)
    const rev = inReview(w)
    parts.push(
      act === null
        ? 'active tickets: unknown (Jira did not answer)'
        : `active tickets ${act.length}/${c.ticketLimit}${limitTag(act.length, c.ticketLimit)}` +
            (act.length > 0 ? `: ${act.map(t => (t.group === 'blocked' ? `${t.key} [blocked]` : t.key)).join(', ')}` : ''),
    )
    if (rev !== null && rev.length > 0) {
      parts.push(`in review, no limit: ${rev.map(t => `${t.key} (${dueLabel(t, w.today)})`).join(', ')}`)
    }
  }
  if (isOn(w, ['github', 'gitlab'])) {
    const down = failed(w, ['github', 'gitlab'])
    parts.push(
      w.prs === null
        ? 'open PRs/MRs: unknown (did not answer)'
        : `open PRs/MRs waiting for review ${w.prs.length}/${c.prLimit}${limitTag(w.prs.length, c.prLimit)}` +
            (down.length > 0 ? ` (partial, ${down.join(' and ')} did not answer)` : '') +
            (w.prs.length > 0 ? `: ${w.prs.map(p => p.ref).join(', ')}` : ''),
    )
  }
  if (parts.length === 0) return undefined

  return (
    `Live WIP (anti-ai-fatigue): ${parts.join('; ')}. ` +
    'At or over a limit: before starting new work or opening a PR/MR, ask the user "replace or backlog?" and wait. ' +
    'Point out review tickets with no due date or past it.'
  )
}

// --- PR/MR creation

const CREATE_CMD = [
  /(^|[\s;&|(`])gh\s+pr\s+create(\s|$)/,
  /(^|[\s;&|(`])glab\s+mr\s+create(\s|$)/,
  /(^|[\s;&|(`])hub\s+pull-request(\s|$)/,
  /(^|[\s;&|(`])git(\s+-C\s+\S+)?\s+push\b[^;&|]*(-o\s*|--push-option[=\s])merge_request\.create/,
]

/** Whether a shell command opens a PR or an MR. */
export const opensPrCommand = (cmd: string): boolean => CREATE_CMD.some(re => re.test(cmd))

/** Whether an MCP tool opens a PR or an MR (GitHub and GitLab MCP servers). */
export const opensPrTool = (tool: string): boolean =>
  /^mcp__/.test(tool) && /(create_pull_request|create_merge_request|pull_request_create|merge_request_create)$/i.test(tool)

export const denyText = (prs: Pr[], c: Config): string =>
  `anti-ai-fatigue: ${prs.length} open PRs/MRs are waiting for review (limit ${c.prLimit}): ` +
  `${prs.map(p => p.ref).join(', ')}. Ask the user "replace or backlog?" before opening another one: ` +
  'get one merged or closed, mark one as draft, or list a paused one in the plugin\'s "Paused PRs/MRs" setting.'
