import { expect, test } from 'claude-code/testing'

const TOOL = 'mcp__plugin-shelf__pick'

const PANE = {
  plugin: 'plugin-shelf',
  component: 'Pane',
  requestId: 'plugin-shelf-pick',
  props: { title: 'Pick', isFocused: true, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

const ITEMS = [
  { label: '/superpowers:brainstorming', detail: 'Shapes the idea first' },
  { label: '/expo:expo-router', detail: 'Screens and navigation', checked: true },
  { label: 'qmd MCP server', detail: 'Searches your notes' },
  { label: '/sentry-skills:security-review' },
  { label: '/sentry-skills:code-review' },
]

type On = Parameters<Parameters<typeof test>[1]>[1]

/** An engine whose pane stays open until the plugin closes it, as a session's does. */
type Seen = { closes: unknown[]; isPlaced?: boolean; personCloses?: () => void }

function fakeEngine(on: On, seen: Seen) {
  let release: ((v: unknown) => void) | undefined
  let isOpen = false
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'shelf' } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__plugin-shelf__${e.name}` } }) as never)
  on('ui.panes', () => ({ value: isOpen ? [{ id: 'plugin-shelf-pick' }] : [] }) as never)
  on('ui.open', () => {
    if (seen.isPlaced === false) return { value: { isPlaced: false, reason: 'no-surface' } }
    isOpen = true
    return new Promise(resolve => {
      seen.personCloses = () => { isOpen = false; release?.(undefined); release = undefined }
      release = value => resolve({ value: value === undefined ? { isPlaced: true } : { isPlaced: true, value } } as never)
    })
  })
  on('ui.close', (_, e) => {
    seen.closes.push(e.value)
    isOpen = false
    release?.(e.value)
    release = undefined
    return { value: undefined } as never
  })
}

const textOf = (r: { content?: unknown }) =>
  ((r.content ?? []) as { type: string; text?: string }[]).map(b => b.text ?? '').join('')

for (const surface of ['terminal', 'desktop'] as const) {
  test(`the person ticks several and the model gets their numbers (${surface})`, async ($, on) => {
    const seen: Seen = { closes: [] }
    fakeEngine(on, seen)
    await $.session.start({ cwd: 'C:/work/proj', surface, isInteractive: true })

    const call = $.tool.call({ tool: TOOL, title: 'Which do you want?', items: ITEMS } as never)
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /Which do you want/ }))?.text).toBe('Which do you want?')
    expect((await ui.find({ key: 'i-2' }))?.text).toContain('[x] 2. /expo:expo-router')
    expect((await ui.find({ key: 'i-1' }))?.text).toContain('[ ] 1. /superpowers:brainstorming')

    await ui.press({ key: 'i-1' })
    await ui.press({ key: 'i-2' })
    await ui.press({ key: 'i-5' })
    expect((await ui.find({ key: 'done' }))?.text).toContain('2 picked')
    await ui.press({ key: 'done' })

    const r = await call
    expect(seen.closes).toEqual([[1, 5]])
    expect(textOf(r)).toBe('The person picked 1. /superpowers:brainstorming, 5. /sentry-skills:code-review.')
    expect(r.result).toEqual({
      isClosed: false,
      picked: [{ number: 1, label: '/superpowers:brainstorming' }, { number: 5, label: '/sentry-skills:code-review' }],
    })
    await ui.unmount()
  })
}

test('Tick all, then Done, picks every one; Esc picks none', async ($, on) => {
  const seen: Seen = { closes: [] }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })

  const first = $.tool.call({ tool: TOOL, items: ITEMS } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'all' })
  await ui.press({ key: 'done' })
  expect(textOf(await first)).toContain('1. /superpowers:brainstorming, 2. /expo:expo-router, 3. qmd MCP server')
  await ui.unmount()

  // The person's own close (Esc) carries no value.
  const second = $.tool.call({ tool: TOOL, items: ITEMS } as never)
  const ui2 = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui2.find({ key: 'done' })
  seen.personCloses?.()
  const r = await second
  expect(textOf(r)).toContain('closed the picker without choosing')
  await ui2.unmount()
})

test('where no pane can open, the model is told to ask in text', async ($, on) => {
  const seen: Seen = { closes: [], isPlaced: false }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: false })
  const r = await $.tool.call({ tool: TOOL, items: ITEMS } as never)
  expect(textOf(r)).toContain("can't open here (no-surface)")
  expect(seen.closes.length).toBe(1)
})

test('bad lists are refused and odd text is cleaned', async ($, on) => {
  const seen: Seen = { closes: [] }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })

  const tooMany = await $.tool.call({ tool: TOOL, items: Array.from({ length: 31 }, (_, i) => ({ label: `t${i}` })) } as never)
  expect(String(tooMany.text)).toContain('At most 30')
  const noLabel = await $.tool.call({ tool: TOOL, items: [{ detail: 'x' }] } as never)
  expect(String(noLabel.text)).toContain('needs a label')

  const call = $.tool.call({ tool: TOOL, items: [{ label: 'a\u001b[31mred\nline', detail: 'x'.repeat(500) }] } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const row = (await ui.find({ key: 'i-1' }))?.text ?? ''
  expect(row).not.toContain('\u001b')
  expect(row).toContain('a [31mred line')
  expect(row.length).toBeLessThan(330)
  await ui.press({ key: 'done' })
  expect(textOf(await call)).toBe('The person picked none of them.')
  await ui.unmount()
})
