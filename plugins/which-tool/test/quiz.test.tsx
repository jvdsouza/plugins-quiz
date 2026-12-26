import { expect, test } from 'claude-code/testing'

const ASK = 'mcp__which-tool__ask'
const PICK = 'mcp__which-tool__pick'

const PANE = {
  plugin: 'which-tool',
  component: 'Pane',
  requestId: 'which-tool-quiz',
  props: { title: 'Quiz', isFocused: true, bodyColumns: 120, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} },
} as const

const QUESTIONS = [
  {
    header: 'Goal',
    question: 'What do you want to get done with Claude Code?',
    options: [{ label: 'Ship my app' }, { label: 'Review my code', description: 'Before a PR' }, { label: 'Write docs' }],
  },
  {
    header: 'Style',
    question: 'How do you like to work with Claude?',
    multiSelect: true,
    options: [{ label: 'Plan it with me first' }, { label: 'Just get it done' }, { label: 'Teach me as we go' }],
  },
]

const ITEMS = [
  { label: '/superpowers:test-driven-development', detail: 'Writes the test first', group: 'Engineering', mark: 'recommended' },
  { label: '/sentry-skills:code-review', detail: 'Second pass before merge', group: 'Engineering', mark: 'suggested' },
  { label: '/sentry-skills:security-review', detail: 'Checks the auth changes', group: 'Security', mark: 'recommended' },
  { label: '/sentry-skills:blog-writing-guide', detail: 'Launch post', group: 'Marketing', mark: 'suggested', note: 'not installed' },
  { label: '/sentry-skills:gha-security-review', group: 'Security', mark: 'suggested' },
]

type On = Parameters<Parameters<typeof test>[1]>[1]
type Seen = { closes: unknown[]; opens: number; isPlaced?: boolean; personCloses?: () => void }

/** An engine whose pane stays up until it is closed, as a session's does. */
function fakeEngine(on: On, seen: Seen) {
  let release: ((v: { value?: unknown; kind: 'plugin' | 'person' }) => void) | undefined
  let isOpen = false
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__which-tool__${e.name}` } }) as never)
  on('ui.panes', () => ({ value: isOpen ? [{ id: 'which-tool-quiz' }] : [] }) as never)
  on('ui.open', (_, e) => {
    seen.opens++
    if (seen.isPlaced === false) return { value: { isPlaced: false, reason: 'no-surface' } }
    isOpen = true
    if (e.wait !== true) return { value: { isPlaced: true } }
    return new Promise(resolve => {
      seen.personCloses = () => {
        isOpen = false
        release?.({ kind: 'person' })
      }
      release = ({ value, kind }) => {
        release = undefined
        resolve({ value: value === undefined ? { isPlaced: true, origin: { kind } } : { isPlaced: true, origin: { kind }, value } } as never)
      }
    })
  })
  on('ui.close', (_, e) => {
    seen.closes.push(e.value)
    isOpen = false
    release?.({ value: e.value, kind: 'plugin' })
    return { value: undefined } as never
  })
}

/** Waits for the plugin to draw what `get` looks for: a tool call's state lands a moment later. */
async function until<T>(get: () => Promise<T | undefined>) {
  for (let i = 0; i < 200; i++) {
    const got = await get()
    if (got !== undefined) return got
    await new Promise(r => setTimeout(r, 5))
  }
  return undefined
}

const textOf = (r: { result?: unknown; text?: unknown }) => (typeof r.result === 'string' ? r.result : String(r.text ?? ''))

for (const surface of ['terminal', 'desktop'] as const) {
  test(`a round of questions, page by page (${surface})`, async ($, on) => {
    const seen: Seen = { closes: [], opens: 0 }
    fakeEngine(on, seen)
    await $.session.start({ cwd: 'C:/work/proj', surface, isInteractive: true })

    const call = $.tool.call({ tool: ASK, questions: QUESTIONS } as never)
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await until(() => ui.find({ type: 'Text', text: /Question 1 of 2/ })))?.text).toContain('Goal')
    expect((await ui.find({ key: 'o-2' }))?.text).toContain('( ) Review my code')

    // Next does nothing until something is chosen.
    await ui.press({ key: 'next' })
    expect((await ui.find({ type: 'Text', text: /Question 1 of 2/ }))).toBeDefined()

    // One choice only: the second press replaces the first.
    await ui.press({ key: 'o-1' })
    await ui.press({ key: 'o-2' })
    expect((await ui.find({ key: 'o-2' }))?.text).toContain('(•) Review my code')
    expect((await ui.find({ key: 'o-1' }))?.text).toContain('( ) Ship my app')
    await ui.press({ key: 'next' })

    expect((await ui.find({ type: 'Text', text: /Question 2 of 2/ }))?.text).toContain('Style')
    await ui.press({ key: 'o-1' })
    await ui.press({ key: 'o-3' })
    expect((await ui.find({ key: 'o-3' }))?.text).toContain('[x] Teach me as we go')
    await ui.press({ key: 'back' })
    expect((await ui.find({ key: 'o-2' }))?.text).toContain('(•)')
    await ui.press({ key: 'next' })
    await ui.input({ key: 'other-1', text: 'and keep it short', kind: 'change' })
    await ui.press({ key: 'next' })

    const r = await call
    expect(textOf(r)).toBe(
      'The person answered:\nGoal: Review my code\nStyle: Plan it with me first, Teach me as we go; in their own words: "and keep it short"',
    )
    expect(seen.closes).toEqual([{ chosen: [[1], [0, 2]], other: ['', 'and keep it short'] }])
    // The pane stays up while Claude works.
    expect(await until(() => ui.find({ type: 'Text', text: /finding your tools/ }))).toBeDefined()
    await ui.unmount()
  })

  test(`the checklist: groups, marks, filters and ticks (${surface})`, async ($, on) => {
    const seen: Seen = { closes: [], opens: 0 }
    fakeEngine(on, seen)
    await $.session.start({ cwd: 'C:/work/proj', surface, isInteractive: true })

    const call = $.tool.call({ tool: PICK, title: 'Which do you want to go with?', items: ITEMS } as never)
    const ui = await $.ui.mount({ ...PANE, surface })
    const all = async () => (await ui.findAll({})).map(x => x.text).join('\n')
    await until(() => ui.find({ key: 'done' }))

    let page = await all()
    expect(page).toContain('Which do you want to go with?')
    expect(page).toContain('* recommended')
    expect(page).toContain('+ also helpful')
    expect(page).toContain('5 of 5 shown')
    // Business functions in the order their first item comes.
    expect(page.indexOf('Engineering')).toBeLessThan(page.indexOf('Security'))
    expect(page.indexOf('Security')).toBeLessThan(page.indexOf('Marketing'))
    // Recommended start ticked, as an installer does.
    expect((await ui.find({ key: 'i-1' }))?.text).toContain('[x] * 1. /superpowers:test-driven-development')
    expect((await ui.find({ key: 'i-2' }))?.text).toContain('[ ] + 2. /sentry-skills:code-review')
    expect((await ui.find({ key: 'i-4' }))?.text).toContain('(not installed)')
    expect((await ui.find({ key: 'done' }))?.text).toContain('2 picked')

    // The tool search.
    await ui.input({ key: 'search', text: 'REVIEW', kind: 'change' })
    expect(await all()).toContain('3 of 5 shown')
    expect(await ui.find({ key: 'i-1' })).toBeUndefined()

    // Both filters at once: the business function too.
    await ui.input({ key: 'group-search', text: 'sec', kind: 'change' })
    page = await all()
    expect(page).toContain('2 of 5 shown')
    expect(page).not.toContain('Engineering')
    expect(await ui.find({ key: 'i-2' })).toBeUndefined()

    // Tick all shown ticks the two security reviews and nothing hidden.
    await ui.press({ key: 'all' })
    expect((await ui.find({ key: 'i-5' }))?.text).toContain('[x]')

    // A filter that matches nothing says so.
    await ui.input({ key: 'group-search', text: 'zzz', kind: 'change' })
    expect(await all()).toContain('Nothing matches')

    // Cleared, the hidden ticks are still there.
    await ui.input({ key: 'group-search', text: '', kind: 'change' })
    await ui.input({ key: 'search', text: '', kind: 'change' })
    expect((await ui.find({ key: 'i-1' }))?.text).toContain('[x]')
    await ui.press({ key: 'i-1' })
    await ui.press({ key: 'i-2' })
    await ui.press({ key: 'done' })

    const r = await call
    expect(textOf(r)).toBe('The person picked 2. /sentry-skills:code-review, 3. /sentry-skills:security-review, 5. /sentry-skills:gha-security-review.')
    await ui.unmount()
  })
}

test('questions, then Claude at work, then the checklist in the same pane', async ($, on) => {
  const seen: Seen = { closes: [], opens: 0 }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })

  const ask = $.tool.call({ tool: ASK, questions: [QUESTIONS[0]] } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await until(() => ui.find({ key: 'o-3' }))
  await ui.press({ key: 'o-3' })
  await ui.press({ key: 'next' })
  expect(textOf(await ask)).toContain('Goal: Write docs')
  expect(await until(() => ui.find({ type: 'Text', text: /finding your tools/ }))).toBeDefined()

  const pick = $.tool.call({ tool: PICK, items: ITEMS } as never)
  expect((await until(() => ui.find({ key: 'i-3' })))?.text).toContain('/sentry-skills:security-review')
  await ui.press({ key: 'done' })
  expect(textOf(await pick)).toBe('The person picked 1. /superpowers:test-driven-development, 3. /sentry-skills:security-review.')
  await ui.unmount()
})

test('Esc, or no pane, sends Claude back to the chat', async ($, on) => {
  const seen: Seen = { closes: [], opens: 0 }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })

  const ask = $.tool.call({ tool: ASK, questions: QUESTIONS } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await until(() => ui.find({ key: 'o-1' }))
  seen.personCloses?.()
  expect(textOf(await ask)).toContain('closed the questions without answering')

  const pick = $.tool.call({ tool: PICK, items: ITEMS } as never)
  await until(() => ui.find({ key: 'done' }))
  seen.personCloses?.()
  expect(textOf(await pick)).toContain('closed the checklist without choosing')
  await ui.unmount()

  seen.isPlaced = false
  expect(textOf(await $.tool.call({ tool: ASK, questions: QUESTIONS } as never))).toContain("can't open here (no-surface)")
  expect(textOf(await $.tool.call({ tool: PICK, items: ITEMS } as never))).toContain("can't open here (no-surface)")
})

test('bad input is refused and odd text is cleaned', async ($, on) => {
  const seen: Seen = { closes: [], opens: 0 }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })

  const five = Array.from({ length: 5 }, () => QUESTIONS[0])
  expect(textOf(await $.tool.call({ tool: ASK, questions: five } as never))).toContain('At most 4 questions')
  expect(textOf(await $.tool.call({ tool: ASK, questions: [{ question: 'Q?', options: [{ label: 'one' }] }] } as never))).toContain('2 to 8 options')
  const many = Array.from({ length: 41 }, (_, i) => ({ label: `t${i}`, group: 'Other', mark: 'suggested' }))
  expect(textOf(await $.tool.call({ tool: PICK, items: many } as never))).toContain('At most 40')
  expect(textOf(await $.tool.call({ tool: PICK, items: [{ detail: 'x' }] } as never))).toContain('needs a label')
  expect(seen.opens).toBe(0)

  const pick = $.tool.call({ tool: PICK, items: [{ label: 'a\u001b[31mred\nline', detail: 'x'.repeat(500) }] } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const row = (await until(() => ui.find({ key: 'i-1' })))?.text ?? ''
  expect(row).not.toContain('\u001b')
  expect(row).toContain('a [31mred line')
  expect(row.length).toBeLessThan(330)
  // No group given: it goes under Other. No mark: recommended, so ticked.
  expect(row).toContain('[x] *')
  expect((await ui.findAll({})).map(x => x.text).join('\n')).toContain('Other')
  await ui.press({ key: 'done' })
  expect(textOf(await pick)).toBe('The person picked 1. a [31mred line.')
  await ui.unmount()
})
