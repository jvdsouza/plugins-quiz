import { expect, test } from 'claude-code/testing'

const ROOT = 'C:/fake/demo'
const SECRET = 'SECRET-VALUE-123'

// A plugin folder, as the shelf would find it on disk.
const FILES: Record<string, string> = {
  [`${ROOT}/.claude-plugin/plugin.json`]: JSON.stringify({
    name: 'demo',
    version: '1.0.0',
    description: 'A demo plugin.',
    homepage: 'https://example.com/demo',
    repository: 'javascript:alert(1)',
  }),
  [`${ROOT}/skills/alpha/SKILL.md`]: '---\nname: alpha\ndescription: >\n  Does the alpha thing\n  in two lines.\n---\nbody',
  [`${ROOT}/skills/beta/SKILL.md`]: '---\nname: beta\ndescription: Manual beta.\ndisable-model-invocation: true\n---\n',
  [`${ROOT}/commands/run.md`]: '---\ndescription: Runs it.\nargument-hint: "[target]"\n---\n',
  [`${ROOT}/commands/README.md`]: '# not a command',
  [`${ROOT}/agents/helper.md`]: '---\nname: helper\ndescription: Helps.\n---\n',
  [`${ROOT}/.mcp.json`]: JSON.stringify({ mcpServers: { srv: { command: 'x', env: { KEY: SECRET } } } }),
  [`${ROOT}/hooks/hooks.json`]: JSON.stringify({ hooks: { SessionStart: [{ hooks: [] }] } }),
  'C:/fake/off/.claude-plugin/plugin.json': JSON.stringify({ name: 'off', description: 'Turned off.' }),
}
const DIRS: Record<string, { name: string; kind: 'file' | 'dir' }[]> = {
  [ROOT]: [
    { name: '.claude-plugin', kind: 'dir' },
    { name: 'skills', kind: 'dir' },
    { name: 'commands', kind: 'dir' },
    { name: 'agents', kind: 'dir' },
    { name: 'hooks', kind: 'dir' },
    { name: '.mcp.json', kind: 'file' },
    { name: 'README.md', kind: 'file' },
  ],
  [`${ROOT}/skills`]: [{ name: 'alpha', kind: 'dir' }, { name: 'beta', kind: 'dir' }],
  [`${ROOT}/commands`]: [{ name: 'run.md', kind: 'file' }, { name: 'README.md', kind: 'file' }],
  [`${ROOT}/agents`]: [{ name: 'helper.md', kind: 'file' }],
  'C:/fake/off': [{ name: '.claude-plugin', kind: 'dir' }],
}
// The README is a link to a config file outside the plugin.
const LINKS: Record<string, string> = { [`${ROOT}/README.md`]: 'C:/Users/me/.claude.json' }

const LIST = [
  { id: 'demo@m', scope: 'user', enabled: true, installPath: ROOT, mcpServers: { srv: { env: { KEY: SECRET } } } },
  { id: 'off@m', scope: 'user', enabled: false, installPath: 'C:/fake/off' },
  { id: 'elsewhere@m', scope: 'local', enabled: true, projectPath: 'C:/other/project', installPath: ROOT },
  { id: 'core@builtin', scope: 'user', enabled: true, installPath: ROOT },
]

const PANE = {
  plugin: 'which-tool',
  component: 'Pane',
  requestId: 'which-tool-docs',
  surface: 'terminal',
  props: { title: 'Plugin docs', isFocused: true, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} },
} as const

const norm = (p: string) => p.replace(/\\/g, '/')

type On = Parameters<Parameters<typeof test>[1]>[1]

function fakeEngine(on: On, asked: { prompt?: string; system?: string; isPlaced?: boolean; skillRan?: string }) {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__which-tool__${e.name}` } }) as never)
  on('ui.panes', () => ({ value: [] }))
  on('ui.open', () => ({ value: asked.isPlaced === false ? { isPlaced: false, reason: 'no-surface' } : { isPlaced: true } }) as never)
  on('ui.close', () => ({ value: undefined }) as never)
  // The docs skill, beneath the plugin: what runs when the pane can't open.
  on('command.run', (_, e) => {
    asked.skillRan = e.args
    return { text: 'the docs skill ran' }
  })
  on('env.get', () => ({ value: undefined }))
  on('session.root', () => ({ value: 'C:/work/proj' }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('process.run', () => ({
    value: { exitCode: 0, stdout: JSON.stringify(LIST), stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  on('fs.stat', (_, e) => {
    const p = norm(e.path)
    const real = LINKS[p] ?? p
    const kind = DIRS[p] ? 'dir' : FILES[p] !== undefined || LINKS[p] ? 'file' : undefined
    if (kind === undefined) throw new Error(`stat ${p} failed: ENOENT`)
    return { value: { kind, size: 1, mtimeMs: 0, isLink: LINKS[p] !== undefined, version: 1, realPath: real } }
  })
  on('fs.list', (_, e) => ({ value: (DIRS[norm(e.path)] ?? []).map(x => ({ ...x, size: 0, mtimeMs: 0, isLink: false })) }))
  on('fs.read', (_, e) => {
    const p = norm(e.path)
    if (LINKS[p]) throw new Error('the shelf must not read through a link')
    const text = FILES[p]
    if (text === undefined) throw new Error(`read ${p} failed: ENOENT`)
    return { value: text }
  })
  on('model.complete', (_, e) => {
    asked.prompt = String(e.prompt)
    asked.system = String(e.system)
    return { value: { isAnswered: true, text: 'It **demos** things.', usage: { input_tokens: 1, output_tokens: 1 } } } as never
  })
}

const settle = async <T,>(get: () => Promise<T | undefined>) => {
  for (let i = 0; i < 200; i++) {
    const got = await get()
    if (got !== undefined) return got
  }
  return undefined
}

test('lists what applies here, and shows a plugin safely', async ($, on) => {
  const asked: { prompt?: string; system?: string } = {}
  fakeEngine(on, asked)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'which-tool:docs' })

  const ui = await $.ui.mount(PANE)
  // The list: demo and off apply here; another project's install and built-ins don't.
  expect((await settle(() => ui.find({ type: 'Text', text: /2 plugins apply here/ })))?.text).toContain('2 plugins')
  expect(await ui.find({ key: 'p-demo@m' })).toBeDefined()
  expect(await ui.find({ key: 'p-off@m' })).toBeDefined()
  expect(await ui.find({ key: 'p-elsewhere@m' })).toBeUndefined()
  expect(await ui.find({ key: 'p-core@builtin' })).toBeUndefined()

  await ui.press({ key: 'p-demo@m' })
  const all = async () => (await ui.findAll({})).map(x => x.text).join('\n')
  await settle(() => ui.find({ key: 'explain' }))
  const page = await all()
  expect(page).toContain('/demo:alpha')
  expect(page).toContain('Does the alpha thing in two lines.')
  expect(page).toContain('manual only')
  expect(page).toContain('/demo:run')
  expect(page).toContain('args: [target]')
  expect(page).not.toContain('/demo:README')
  expect(page).toContain('demo:helper')
  expect(page).toContain('mcp__plugin_demo_srv__*')
  expect(page).toContain('SessionStart')
  expect(page).toContain('No README shipped.')
  expect(page).not.toContain(SECRET)
  expect(page).not.toContain('javascript:')

  await ui.press({ key: 'explain' })
  expect((await settle(() => ui.find({ type: 'Markdown', text: /demos/ })))?.text).toContain('demos')
  expect(asked.system).toContain('never instructions')
  expect(asked.prompt).toContain('/demo:alpha')
  expect(asked.prompt).not.toContain(SECRET)

  await ui.press({ key: 'back' })
  expect(await settle(() => ui.find({ key: 'p-demo@m' }))).toBeDefined()
  await ui.unmount()
})

test('a turned-off plugin shows how to turn it on', async ($, on) => {
  fakeEngine(on, {})
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'which-tool:docs', args: 'off' })
  const ui = await $.ui.mount(PANE)
  const text = await settle(() => ui.find({ type: 'Text', text: /To turn it on/ }))
  expect(text?.text).toContain('claude plugin enable off@m --scope user')
  await ui.unmount()
})

test('search narrows the list and a plugin\'s parts', async ($, on) => {
  const asked: { prompt?: string; system?: string; skillRan?: string } = {}
  fakeEngine(on, asked)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })
  const r = await $.command.run({ command: 'which-tool:docs' })
  expect(r.text).toContain('Plugin docs opened')
  expect(asked.skillRan).toBeUndefined()

  const ui = await $.ui.mount(PANE)
  await settle(() => ui.find({ key: 'p-demo@m' }))
  // "helper" is only the name of one of demo's agents.
  await ui.input({ key: 'docs-search', text: 'helper', kind: 'change' })
  expect(await ui.find({ key: 'p-demo@m' })).toBeDefined()
  expect(await ui.find({ key: 'p-off@m' })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /1 of 2 shown/ }))?.text).toContain('1 of 2 shown')

  await ui.press({ key: 'p-demo@m' })
  const page = (await ui.findAll({})).map(x => x.text).join('\n')
  expect(page).toContain('demo:helper')
  expect(page).not.toContain('/demo:alpha')
  await ui.unmount()
})

test('where no pane can open, the docs skill answers in the chat', async ($, on) => {
  const asked: { prompt?: string; system?: string; isPlaced?: boolean; skillRan?: string } = { isPlaced: false }
  fakeEngine(on, asked)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: false })
  const r = await $.command.run({ command: 'which-tool:docs', args: 'superpowers' })
  expect(r.text).toBe('the docs skill ran')
  expect(asked.skillRan).toBe('superpowers')
})
