import { expect, test } from 'claude-code/testing'

import type { Wip } from '../types'
import { base64 } from '../hooks/register'
import * as W from '../hooks/wip'

const C = W.parseConfig({ jira_site: 'https://acme.atlassian.net/', gitlab_host: 'https://gitlab.com/', ignore: 'o/r#9, g/p!1' })

test('config: defaults, lists and trimmed hosts', async () => {
  expect(C.ticketLimit).toBe(3)
  expect(C.prLimit).toBe(5)
  expect(C.jiraSite).toBe('https://acme.atlassian.net')
  expect(C.gitlabHost).toBe('gitlab.com')
  expect(C.review).toEqual(['In Review', 'On Review', 'Code Review'])
  expect(C.ignore).toEqual(['o/r#9', 'g/p!1'])
  expect(W.parseConfig({ github: false, pr_limit: 2 }).github).toBe(false)
  expect(W.parseConfig({ pr_limit: -1 }).prLimit).toBe(5)
})

test('status groups ignore case; blocked counts toward the limit', async () => {
  expect(W.groupOf('on review', C)).toBe('review')
  expect(W.groupOf('BLOCKED', C)).toBe('blocked')
  expect(W.groupOf('Done', C)).toBe(null)

  const text = JSON.stringify({
    issues: [
      { key: 'A-1', fields: { status: { name: 'In Progress' }, duedate: null } },
      { key: 'A-2', fields: { status: { name: 'Blocked' }, duedate: null } },
      { key: 'A-3', fields: { status: { name: 'on review' }, duedate: '2026-01-01' } },
      { key: 'A-4', fields: { status: { name: 'Done' }, duedate: null } },
    ],
  })
  const tickets = W.parseJira(text, C)
  expect(tickets?.map(t => `${t.key}:${t.group}`)).toEqual(['A-1:active', 'A-2:blocked', 'A-3:review'])

  const w: Wip = { tickets, prs: [], sources: [{ name: 'jira', state: 'ok' }], today: '2026-06-01', at: 0 }
  expect(W.counted(w)?.length).toBe(2)
  expect(W.contextLine(w, C)).toContain('active tickets 2/3: A-1, A-2 [blocked]')
  expect(W.contextLine(w, C)).toContain('A-3 (OVERDUE, due 2026-01-01)')
  expect(W.parseJira('not json', C)).toBe(null)
})

test('JQL quotes every status', async () => {
  expect(W.jiraJql(C)).toBe(
    'assignee = currentUser() AND status in ("In Progress", "Blocked", "In Review", "On Review", "Code Review") ORDER BY updated DESC',
  )
  expect(W.jiraUrl(C)).toContain('https://acme.atlassian.net/rest/api/3/search/jql?jql=assignee%20%3D')
})

test('GitHub and GitLab parsing skips drafts; ignore list drops paused ones', async () => {
  const gh = W.parseGithub(
    JSON.stringify({
      items: [
        { number: 9, html_url: 'https://github.com/o/r/pull/9', repository_url: 'https://api.github.com/repos/o/r' },
        { number: 10, html_url: 'https://github.com/o/r/pull/10', repository_url: 'https://api.github.com/repos/o/r' },
        { number: 11, html_url: 'https://github.com/o/r/pull/11', repository_url: 'https://api.github.com/repos/o/r', draft: true },
      ],
    }),
  )
  expect(gh?.map(p => p.ref)).toEqual(['o/r#9', 'o/r#10'])

  const gl = W.parseGitlab(
    JSON.stringify([
      { web_url: 'https://gitlab.com/g/p/-/merge_requests/1', references: { full: 'g/p!1' } },
      { web_url: 'https://gitlab.com/g/p/-/merge_requests/2', references: { full: 'g/p!2' } },
      { web_url: 'https://gitlab.com/g/p/-/merge_requests/3', references: { full: 'g/p!3' }, draft: true },
    ]),
  )
  expect(gl?.map(p => p.ref)).toEqual(['g/p!1', 'g/p!2'])
  expect(W.withoutIgnored([...(gh ?? []), ...(gl ?? [])], C.ignore).map(p => p.ref)).toEqual(['o/r#10', 'g/p!2'])
  expect(W.parseGitlab('{}')).toBe(null)
})

test('PR/MR creation is recognised in shell commands and MCP tools', async () => {
  for (const cmd of [
    'gh pr create --fill',
    'cd repo && gh pr create -t x',
    'glab mr create',
    'git push -o merge_request.create origin feat',
    'git -C /tmp/x push origin feat --push-option=merge_request.create',
  ]) {
    expect(W.opensPrCommand(cmd)).toBe(true)
  }
  for (const cmd of ['gh pr list', 'git push origin feat', 'echo gh pr create-ish', 'git push -o ci.skip origin x']) {
    expect(W.opensPrCommand(cmd)).toBe(false)
  }
  expect(W.opensPrTool('mcp__github__create_pull_request')).toBe(true)
  expect(W.opensPrTool('mcp__gitlab__create_merge_request')).toBe(true)
  expect(W.opensPrTool('mcp__github__list_pull_requests')).toBe(false)
})

test('the context line: limits, partial forges, nothing configured', async () => {
  const prs = ['a#1', 'a#2', 'a#3', 'a#4', 'a#5'].map(ref => ({ ref, url: ref, source: 'github' as const }))
  const w: Wip = {
    tickets: null,
    prs,
    sources: [
      { name: 'jira', state: 'off' },
      { name: 'github', state: 'ok' },
      { name: 'gitlab', state: 'error', detail: 'HTTP 401' },
    ],
    today: '2026-06-01',
    at: 0,
  }
  const line = W.contextLine(w, C) ?? ''
  expect(line).toContain('5/5 AT LIMIT (partial, gitlab did not answer)')
  expect(line).not.toContain('active tickets')
  expect(line).toContain('"replace or backlog?"')

  const none: Wip = { ...w, prs: null, sources: [{ name: 'jira', state: 'off' }, { name: 'github', state: 'off' }, { name: 'gitlab', state: 'off' }] }
  expect(W.contextLine(none, C)).toBe(undefined)
})

test('base64 matches the standard alphabet and padding', async () => {
  expect(base64('me@x.io:t0k')).toBe('bWVAeC5pbzp0MGs=')
  expect(base64('ab')).toBe('YWI=')
  expect(base64('abc')).toBe('YWJj')
  expect(base64('é')).toBe('w6k=')
})

test('tokens only go over https and to their own host', async () => {
  expect(W.isHttps('https://acme.atlassian.net')).toBe(true)
  expect(W.isHttps('http://acme.atlassian.net')).toBe(false)
  expect(W.githubHost(W.parseConfig({}))).toBe('github.com')
  expect(W.githubHost(W.parseConfig({ github_api: 'https://ghe.example.com/api/v3' }))).toBe('ghe.example.com')
  expect(W.isHostName('gitlab.com')).toBe(true)
  expect(W.isHostName('gitlab.example.com:8443')).toBe(true)
  expect(W.isHostName('gitlab.com@evil.example')).toBe(false)
  expect(W.isHostName('gitlab.com/x')).toBe(false)
})
