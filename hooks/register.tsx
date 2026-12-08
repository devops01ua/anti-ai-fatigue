import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Pr, SourceState, Ticket, Wip } from '../types'
import * as W from './wip'

// anti-ai-fatigue: live WIP from Jira, GitHub and GitLab beside every prompt, a block on
// opening a PR/MR over the limit, a band above the prompt and a /wip pane.
// Every source fails open: a source that does not answer never blocks anything.

const PANE = 'anti-ai-fatigue'
const REFRESH_MS = 5 * 60 * 1000
const TIMEOUT_MS = 10000

// Change the tag when Wip's fields change: it declines what an earlier version stored.
const wip = atom({ plugin: 'anti-ai-fatigue', key: 'wip' } as const, null, { shape: 'wip-1' })

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** Base64 of a UTF-8 string, without btoa or Buffer, which a hooks module may not have. */
export const base64 = (s: string): string => {
  const bytes: number[] = []
  for (const ch of s) {
    const p = ch.codePointAt(0) ?? 0
    if (p < 0x80) bytes.push(p)
    else if (p < 0x800) bytes.push(0xc0 | (p >> 6), 0x80 | (p & 63))
    else if (p < 0x10000) bytes.push(0xe0 | (p >> 12), 0x80 | ((p >> 6) & 63), 0x80 | (p & 63))
    else bytes.push(0xf0 | (p >> 18), 0x80 | ((p >> 12) & 63), 0x80 | ((p >> 6) & 63), 0x80 | (p & 63))
  }
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b, c] = [bytes[i] ?? 0, bytes[i + 1], bytes[i + 2]]
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0)
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!
    out += b === undefined ? '=' : B64[(n >> 6) & 63]!
    out += c === undefined ? '=' : B64[n & 63]!
  }

  return out
}

/**
 * A token for the configured GitHub host only. The plugin setting wins; then github.com takes GITHUB_TOKEN or GH_TOKEN;
 * an Enterprise Server host takes GH_ENTERPRISE_TOKEN or GITHUB_ENTERPRISE_TOKEN; both fall
 * back to `gh auth token --hostname <host>`. A github.com token never goes to another host.
 */
async function githubToken($: EngineInterface, c: W.Config, host: string): Promise<string> {
  if (c.githubToken) return c.githubToken
  const fromEnv =
    host === 'github.com'
      ? (await $.env.get('GITHUB_TOKEN')) || (await $.env.get('GH_TOKEN'))
      : (await $.env.get('GH_ENTERPRISE_TOKEN')) || (await $.env.get('GITHUB_ENTERPRISE_TOKEN'))
  if (fromEnv) return fromEnv
  try {
    const ran = await $.process.run(['gh', 'auth', 'token', '--hostname', host], { timeoutMs: 5000 })
    return ran.exitCode === 0 ? ran.stdout.trim() : ''
  } catch {
    return ''
  }
}

type Got<T> = { items: T[] | null; source: SourceState }

async function getJson<T>(
  $: EngineInterface,
  name: SourceState['name'],
  url: string,
  headers: Record<string, string>,
  parse: (text: string) => T[] | null,
): Promise<Got<T>> {
  try {
    const res = await $.http.fetch(url, { headers, timeoutMs: TIMEOUT_MS })
    if (!res.ok) return { items: null, source: { name, state: 'error', detail: `HTTP ${res.status}` } }
    const items = parse(res.text)
    return items === null
      ? { items: null, source: { name, state: 'error', detail: 'unexpected answer' } }
      : { items, source: { name, state: 'ok' } }
  } catch (err) {
    return { items: null, source: { name, state: 'error', detail: err instanceof Error ? err.message : 'request failed' } }
  }
}

const off = <T,>(name: SourceState['name'], detail?: string): Got<T> => ({ items: null, source: { name, state: 'off', detail } })

async function fetchJira($: EngineInterface, c: W.Config): Promise<Got<Ticket>> {
  if (c.jiraSite === '') return off('jira')
  if (!W.isHttps(c.jiraSite)) return { items: null, source: { name: 'jira', state: 'error', detail: 'Jira site must use https' } }
  const email = c.jiraEmail || (await $.env.get('JIRA_EMAIL'))
  const token = c.jiraToken || (await $.env.get('JIRA_API_TOKEN'))
  if (!email || !token) return { items: null, source: { name: 'jira', state: 'error', detail: 'no Jira email or API token (settings or JIRA_EMAIL / JIRA_API_TOKEN)' } }

  return getJson($, 'jira', W.jiraUrl(c), { Authorization: `Basic ${base64(`${email}:${token}`)}`, Accept: 'application/json' }, t =>
    W.parseJira(t, c),
  )
}

async function fetchGithub($: EngineInterface, c: W.Config): Promise<Got<Pr>> {
  if (!c.github) return off('github')
  if (!W.isHttps(c.githubApi)) return { items: null, source: { name: 'github', state: 'error', detail: 'GitHub API URL must use https' } }
  const host = W.githubHost(c)
  const token = await githubToken($, c, host)
  // No token and no gh login: GitHub is simply not used here, not an error.
  if (!token) return off('github', `no token and no gh login for ${host}`)

  return getJson(
    $,
    'github',
    W.githubUrl(c),
    { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'anti-ai-fatigue' },
    W.parseGithub,
  )
}

async function fetchGitlab($: EngineInterface, c: W.Config): Promise<Got<Pr>> {
  if (c.gitlabHost === '') return off('gitlab')
  if (!W.isHostName(c.gitlabHost)) return { items: null, source: { name: 'gitlab', state: 'error', detail: 'GitLab host must be a plain host name' } }
  const token = c.gitlabToken || (await $.env.get('GITLAB_TOKEN'))
  if (!token) return { items: null, source: { name: 'gitlab', state: 'error', detail: 'no GitLab token (settings or GITLAB_TOKEN)' } }

  return getJson($, 'gitlab', W.gitlabUrl(c), { 'PRIVATE-TOKEN': token }, W.parseGitlab)
}

/** Open PRs/MRs from both forges; null when no forge is on or none answered. */
async function fetchPrs($: EngineInterface, c: W.Config): Promise<{ prs: Pr[] | null; sources: SourceState[] }> {
  const [gh, gl] = await Promise.all([fetchGithub($, c), fetchGitlab($, c)])
  const got = [gh, gl].filter(g => g.items !== null)
  const prs = got.length === 0 ? null : W.withoutIgnored(got.flatMap(g => g.items ?? []), c.ignore)

  return { prs, sources: [gh.source, gl.source] }
}

async function refresh($: EngineInterface, c: W.Config): Promise<Wip> {
  const [jira, forge] = await Promise.all([fetchJira($, c), fetchPrs($, c)])
  const at = await $.clock.now()
  const next: Wip = {
    tickets: jira.items,
    prs: forge.prs,
    sources: [jira.source, ...forge.sources],
    today: new Date(at).toISOString().slice(0, 10),
    at,
  }
  await update($, wip, () => next)

  return next
}

/** Runs work in the background; one that outlives its session has nothing left to update. */
const bg = (p: Promise<unknown>): void => {
  p.catch(() => undefined)
}

const color = (n: number, limit: number) => (n > limit ? 'error' : n === limit ? 'warning' : 'success')

export const register: Register = (on, options) => {
  const c = W.parseConfig(options as Readonly<Record<string, unknown>>)
  let cwd: string | undefined
  let timer: { cancel: () => void } | undefined

  const active = () => W.isUnder(cwd, c.onlyUnder)

  on('session.start', async ($, e, next) => {
    cwd = e.cwd
    const started = await next(e)
    if (!active()) return started

    await $.command.register({ name: 'wip', description: 'Open the WIP pane: tickets, reviews, open PRs/MRs' })
    bg(refresh($, c))
    timer?.cancel()
    timer = $.clock.every(REFRESH_MS, () => bg(refresh($, c)))

    return started
  })

  on('command.run', { command: 'wip' }, async $ => {
    bg(refresh($, c))
    await $.ui.open({ id: PANE, title: 'WIP' })

    return { text: 'WIP pane opened; refreshing.' }
  })

  on('prompt.submit', async ($, e, next) => {
    if (!active()) return next(e)
    const w = await read($, wip)
    const line = w === null ? undefined : W.contextLine(w, c)
    if (line === undefined) return next(e)

    return next({ ...e, context: [...(e.context ?? []), line] })
  }).catch(($, e, next) => next(e))

  // The block reads the forges live, never the cache. Fails open.
  on('tool.call', async ($, e, next) => {
    if (!active()) return next(e)
    const opens = e.tool === 'Bash' ? W.opensPrCommand(e.command) : W.opensPrTool(e.tool)
    if (!opens) return next(e)

    const { prs } = await fetchPrs($, c)
    if (prs === null || prs.length < c.prLimit) return next(e)

    $.ui.toast(`anti-ai-fatigue: ${prs.length}/${c.prLimit} PRs/MRs open, new one blocked`)
    return { deny: W.denyText(prs, c) }
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (!active() || e.props.hasSurvey) return next(e)
    const w = await read($, wip)
    if (w === null || w.sources.every(s => s.state === 'off')) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const act = W.counted(w)
    const blocked = act?.filter(t => t.group === 'blocked').length ?? 0
    const rev = W.inReview(w) ?? []
    const late = rev.filter(t => t.due === null || t.due < w.today).length
    const jiraOn = w.sources.some(s => s.name === 'jira' && s.state !== 'off')
    const forgeOn = w.sources.some(s => s.name !== 'jira' && s.state !== 'off')

    return (
      <Box>
        <Text dimColor>WIP </Text>
        {jiraOn &&
          (act === null ? (
            <Text dimColor>?</Text>
          ) : (
            <Text bold color={color(act.length, c.ticketLimit)}>
              {act.length}/{c.ticketLimit}
            </Text>
          ))}
        {blocked > 0 && <Text dimColor> ({blocked} blocked)</Text>}
        {rev.length > 0 && <Text dimColor> · review {rev.length}</Text>}
        {late > 0 && <Text color="warning"> ⚠ {late} no due/overdue</Text>}
        {forgeOn && <Text dimColor> · PR/MR </Text>}
        {forgeOn &&
          (w.prs === null ? (
            <Text dimColor>?</Text>
          ) : (
            <Text bold color={color(w.prs.length, c.prLimit)}>
              {w.prs.length}/{c.prLimit}
            </Text>
          ))}
        <Text dimColor>   /wip</Text>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const w = await read($, wip)
    if (w === null) return <Text dimColor>Reading Jira, GitHub and GitLab…</Text>

    const act = W.counted(w)
    const rev = W.inReview(w) ?? []
    const when = new Date(w.at).toISOString().slice(11, 16)

    return (
      <Box flexDirection="column">
        <Text bold>
          Active tickets {act === null ? '?' : `${act.length}/${c.ticketLimit}`}
        </Text>
        {(act ?? []).map(t => (
          <Text color={t.group === 'blocked' ? 'warning' : undefined}>
            {'  '}
            {t.key} {t.status}
          </Text>
        ))}
        <Text bold>In review {rev.length}</Text>
        {rev.map(t => (
          <Text color={t.due === null || t.due < w.today ? 'warning' : undefined}>
            {'  '}
            {t.key} {W.dueLabel(t, w.today)}
          </Text>
        ))}
        <Text bold>
          Open PRs/MRs {w.prs === null ? '?' : `${w.prs.length}/${c.prLimit}`}
        </Text>
        {(w.prs ?? []).map(p => (
          <Text>
            {'  '}
            {p.ref}
          </Text>
        ))}
        {w.sources
          .filter(s => s.state !== 'ok')
          .map(s => (
            <Text dimColor>
              {s.name}: {s.state}
              {s.detail ? ` (${s.detail})` : ''}
            </Text>
          ))}
        <Text dimColor>read {when} UTC · every 5 min · /wip refreshes</Text>
      </Box>
    )
  })
}
