import { expect, test } from 'claude-code/testing'

// The engine side: each hook here answers what the plugin asks of `$`.
const prsJson = (n: number) =>
  JSON.stringify({
    items: Array.from({ length: n }, (_, i) => ({
      number: i + 1,
      html_url: `https://github.com/o/r/pull/${i + 1}`,
      repository_url: 'https://api.github.com/repos/o/r',
    })),
  })

const seat = (on: any, open: number | 'down') => {
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'wip' } }))
  on('env.get', (_: unknown, e: { name: string }) => ({ value: e.name === 'GITHUB_TOKEN' ? 'tok' : undefined }))
  on('http.fetch', () =>
    open === 'down'
      ? { value: { status: 503, ok: false, headers: {}, text: '' } }
      : { value: { status: 200, ok: true, headers: {}, text: prsJson(open) } },
  )
  on('clock.every', () => ({ deny: 'no timers in tests' }))
  on('clock.now', () => ({ value: Date.UTC(2026, 5, 1) }))
  on('ui.toast', () => ({ value: undefined }))
  on('tool.call', () => ({ result: {} }))
}

test('opening a PR at the limit is denied', async ($, on) => {
  seat(on, 5)
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  const ran = await $.tool.call({ tool: 'Bash', command: 'gh pr create --fill' })
  // A plugin's deny reaches the caller as `{ deny }`.
  expect(String((ran as { deny?: string }).deny)).toContain('5 open PRs/MRs')
})

test('under the limit the PR goes through', async ($, on) => {
  seat(on, 4)
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  const ran = await $.tool.call({ tool: 'Bash', command: 'gh pr create --fill' })
  expect((ran as { deny?: string }).deny).toBe(undefined)
})

test('a forge that does not answer never blocks', async ($, on) => {
  seat(on, 'down')
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  const ran = await $.tool.call({ tool: 'Bash', command: 'gh pr create --fill' })
  expect((ran as { deny?: string }).deny).toBe(undefined)
})

test('outside only_under the plugin stays out of the way', { options: { only_under: '/work' } }, async ($, on) => {
  seat(on, 9)
  await $.session.start({ cwd: '/home/me/hobby', surface: 'terminal', isInteractive: true })
  const ran = await $.tool.call({ tool: 'Bash', command: 'gh pr create --fill' })
  expect((ran as { deny?: string }).deny).toBe(undefined)
})

test('a github.com token never goes to a GitHub Enterprise host', { options: { github_api: 'https://ghe.example.com/api/v3' } }, async ($, on) => {
  const fetched: string[] = []
  const ran: string[][] = []
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'wip' } }))
  on('env.get', (_: unknown, e: { name: string }) => ({ value: e.name === 'GITHUB_TOKEN' ? 'dotcom-token' : undefined }))
  on('process.run', (_: unknown, e: { argv: readonly string[] }) => {
    ran.push([...e.argv])
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('http.fetch', (_: unknown, e: { url: string }) => {
    fetched.push(e.url)
    return { value: { status: 200, ok: true, headers: {}, text: prsJson(9) } }
  })
  on('clock.every', () => ({ deny: 'no timers in tests' }))
  on('clock.now', () => ({ value: Date.UTC(2026, 5, 1) }))
  on('ui.toast', () => ({ value: undefined }))
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  const res = await $.tool.call({ tool: 'Bash', command: 'gh pr create --fill' })
  expect((res as { deny?: string }).deny).toBe(undefined)
  expect(fetched.some(u => u.includes('ghe.example.com'))).toBe(false)
  expect(ran.some(a => a.join(' ') === 'gh auth token --hostname ghe.example.com')).toBe(true)
})

test('the token from the plugin settings wins over the environment', { options: { github_token: 'from-settings' } }, async ($, on) => {
  const auth: string[] = []
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'wip' } }))
  on('env.get', (_: unknown, e: { name: string }) => ({ value: e.name === 'GITHUB_TOKEN' ? 'from-env' : undefined }))
  on('http.fetch', (_: unknown, e: { init?: { headers?: Record<string, string> } }) => {
    auth.push(e.init?.headers?.Authorization ?? '')
    return { value: { status: 200, ok: true, headers: {}, text: prsJson(1) } }
  })
  on('clock.every', () => ({ deny: 'no timers in tests' }))
  on('clock.now', () => ({ value: Date.UTC(2026, 5, 1) }))
  on('ui.toast', () => ({ value: undefined }))
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'Bash', command: 'gh pr create --fill' })
  expect(auth.length > 0).toBe(true)
  expect(auth.every(a => a === 'Bearer from-settings')).toBe(true)
})
