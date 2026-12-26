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
type Seen = {
  opens: { title?: string; rows?: number }[]
  closes: unknown[]
  /** The terminal's width: wide, unless a test says otherwise. */
  columns?: number
  /** False: no surface places panes, as under `claude -p`. */
  isPlaced?: boolean
  /** The person's own command is running. */
  isTyping?: boolean
  /** How many milliseconds the person's own open takes to land. */
  openTakes?: number
  pane?: 'placed' | 'undrawn'
  /** The controls the plugin moved the keyboard to. */
  focused?: (string | undefined)[]
  skillRan?: string
  personCloses?: () => void
}

/**
 * An engine whose pane does what a real terminal's was seen to do. One the
 * person's own command or press opens is placed at any width; one a tool call
 * opens needs 144 columns, or a pane already up. It stays up until closed.
 */
function fakeEngine(on: On, seen: Seen) {
  let release: ((v: { value?: unknown; kind: 'plugin' | 'person' }) => void) | undefined
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__which-tool__${e.name}` } }) as never)
  // The quiz skill, beneath the plugin.
  on('command.run', (_, e) => {
    seen.skillRan = e.args
    return { text: 'the quiz skill ran' }
  })
  on('ui.panes', () => ({ value: seen.pane ? [{ id: 'which-tool-quiz' }] : [] }) as never)
  on('ui.focus', { plugin: '*' }, (_, e) => {
    seen.focused = [...(seen.focused ?? []), e.element]
    return {}
  })
  on('ui.open', async (_, e, next) => {
    seen.opens.push(e)
    const columns = seen.columns ?? 160
    const isAsked = seen.isTyping === true || next.origin.isByPerson === true
    const isTooNarrow = seen.pane !== 'placed' && !isAsked && columns < 144
    if (seen.isPlaced === false || isTooNarrow) {
      seen.pane = 'undrawn'
      return { value: { isPlaced: false, reason: isTooNarrow ? `unasked below 144 columns (${columns} now)` : 'no-surface' } }
    }
    if (seen.openTakes !== undefined && isAsked) await new Promise(r => setTimeout(r, seen.openTakes))
    seen.pane = 'placed'
    if (e.wait !== true) return { value: { isPlaced: true } }
    return new Promise(resolve => {
      seen.personCloses = () => {
        seen.pane = undefined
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
    seen.pane = undefined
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
    const seen: Seen = { closes: [], opens: [] }
    fakeEngine(on, seen)
    await $.session.start({ cwd: 'C:/work/proj', surface, isInteractive: true })

    const call = $.tool.call({ tool: ASK, questions: QUESTIONS } as never)
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await until(() => ui.find({ type: 'Text', text: /Question 1 of 2/ })))?.text).toContain('Goal')
    expect((await ui.find({ key: 'o-2' }))?.text).toContain('( ) 2. Review my code')
    // How many there are: in a short window some are scrolled out of sight.
    expect(await ui.find({ type: 'Text', text: /Choose one of these 3\./ })).toBeDefined()
    // A terminal doesn't show a button's key, so the button says it; other apps draw it beside.
    expect((await ui.find({ key: 'next' }))?.text).toBe(surface === 'terminal' ? 'Next (n)' : 'Next')
    // The app puts a colon after a field's label.
    expect((await ui.find({ key: 'other-0' }))?.props.label).toBe('Other')

    // Next does nothing until something is chosen.
    await ui.press({ key: 'next' })
    expect((await ui.find({ type: 'Text', text: /Question 1 of 2/ }))).toBeDefined()

    // One choice only: the second press replaces the first.
    await ui.press({ key: 'o-1' })
    await ui.press({ key: 'o-2' })
    expect((await ui.find({ key: 'o-2' }))?.text).toContain('(•) 2. Review my code')
    expect((await ui.find({ key: 'o-1' }))?.text).toContain('( ) 1. Ship my app')
    await ui.press({ key: 'next' })

    expect((await ui.find({ type: 'Text', text: /Question 2 of 2/ }))?.text).toContain('Style')
    await ui.press({ key: 'o-1' })
    await ui.press({ key: 'o-3' })
    expect((await ui.find({ key: 'o-3' }))?.text).toContain('[x] 3. Teach me as we go')
    expect((await ui.find({ key: 'next' }))?.text).toBe(surface === 'terminal' ? 'Submit (n)' : 'Submit')
    expect(await ui.find({ type: 'Text', text: /Choose any of these 3\./ })).toBeDefined()
    expect((await ui.find({ key: 'back' }))?.text).toBe(surface === 'terminal' ? 'Back (b)' : 'Back')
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
    // The pane stays up while Claude works. Esc would stop Claude then, not close it.
    expect(await until(() => ui.find({ type: 'Text', text: /finding your tools/ }))).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Esc/ })).toBeUndefined()
    await ui.unmount()
  })

  test(`the checklist: groups, marks, filters and ticks (${surface})`, async ($, on) => {
    const seen: Seen = { closes: [], opens: [] }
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
    expect((await ui.find({ key: 'done' }))?.text).toBe(surface === 'terminal' ? 'Done: 2 picked (d)' : 'Done: 2 picked')
    expect((await ui.find({ key: 'all' }))?.text).toBe(surface === 'terminal' ? 'Tick all shown (a)' : 'Tick all shown')
    expect((await ui.find({ key: 'search' }))?.props.label).toBe('Search')
    expect((await ui.find({ key: 'group-search' }))?.props.label).toBe('Function')
    // A field says what Enter does while it has the keyboard; that fits on its line.
    const [groupBox, searchBox] = (await ui.findAll({ type: 'Box' })).filter(x => x.props.width !== undefined)
    for (const [key, box] of [['group-search', groupBox], ['search', searchBox]] as const) {
      const p = (await ui.find({ key }))?.props
      expect(`${p?.label}: ${p?.placeholder} ⏎ ${p?.submitLabel}`.length).toBeLessThanOrEqual(Number(box?.props.width))
    }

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

test('Enter in a search keeps its words and moves to the first tool shown, where the number keys work', async ($, on) => {
  const seen: Seen = { closes: [], opens: [] }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })
  const pick = $.tool.call({ tool: PICK, items: ITEMS } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await until(() => ui.find({ key: 'done' }))
  const words = async (key: string) => String((await ui.find({ key }))?.props.value)
  const enter = async (key: string, text: string) => {
    await ui.input({ key, text, kind: 'change' })
    await ui.input({ key, text })
  }

  // The app empties a field on Enter. Drawing the same words again leaves it empty.
  await enter('group-search', 'sec')
  const kept = await words('group-search')
  expect(kept).not.toBe('sec')
  expect(kept.trim()).toBe('sec')
  expect(await ui.find({ type: 'Text', text: /2 of 5 shown/ })).toBeDefined()
  expect(seen.focused).toEqual(['i-3'])
  await ui.input({ key: 'group-search', text: kept })
  expect(await words('group-search')).not.toBe(kept)
  expect((await words('group-search')).trim()).toBe('sec')

  await enter('search', 'gha')
  expect(seen.focused?.at(-1)).toBe('i-5')

  // Nothing shown: the keyboard stays in the field.
  const moves = seen.focused?.length ?? 0
  await enter('search', 'zzz')
  expect(seen.focused).toHaveLength(moves)
  // Emptied, the field shows its placeholder again.
  await enter('search', '')
  expect(await words('search')).toBe('')

  seen.personCloses?.()
  await pick
  await ui.unmount()
})

test('each question starts at its first option, not in a field the last answer was typed in', async ($, on) => {
  const seen: Seen = { closes: [], opens: [] }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })
  const ask = $.tool.call({ tool: ASK, questions: QUESTIONS } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await until(() => ui.find({ key: 'other-0' }))

  await ui.input({ key: 'other-0', text: 'tidy the tests', kind: 'change' })
  await ui.input({ key: 'other-0', text: 'tidy the tests' })
  expect(await ui.find({ type: 'Text', text: /Question 2 of 2/ })).toBeDefined()
  expect(seen.focused).toEqual(['o-1'])
  await ui.press({ key: 'back' })
  expect(await ui.find({ type: 'Text', text: /Question 1 of 2/ })).toBeDefined()
  expect(seen.focused).toEqual(['o-1', 'o-1'])

  seen.personCloses?.()
  await ask
  await ui.unmount()
})

test('questions, then Claude at work, then the checklist in the same pane', async ($, on) => {
  const seen: Seen = { closes: [], opens: [] }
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
  const seen: Seen = { closes: [], opens: [] }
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
  const seen: Seen = { closes: [], opens: [] }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })

  const five = Array.from({ length: 5 }, () => QUESTIONS[0])
  expect(textOf(await $.tool.call({ tool: ASK, questions: five } as never))).toContain('At most 4 questions')
  expect(textOf(await $.tool.call({ tool: ASK, questions: [{ question: 'Q?', options: [{ label: 'one' }] }] } as never))).toContain('2 to 8 options')
  const many = Array.from({ length: 41 }, (_, i) => ({ label: `t${i}`, group: 'Other', mark: 'suggested' }))
  expect(textOf(await $.tool.call({ tool: PICK, items: many } as never))).toContain('At most 40')
  expect(textOf(await $.tool.call({ tool: PICK, items: [{ detail: 'x' }] } as never))).toContain('needs a label')
  expect(seen.opens).toHaveLength(0)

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

type Kit = Parameters<Parameters<typeof test>[1]>[0]

/** Types /which-tool:quiz, as the person does: what it opens, they asked for. */
async function typeQuiz($: Kit, seen: Seen, args = '') {
  seen.isTyping = true
  const r = await $.command.run({ command: 'which-tool:quiz', args } as never)
  seen.isTyping = false
  return r
}

test('typed in a narrow terminal, the command opens the pane and the questions show in it', async ($, on) => {
  const seen: Seen = { closes: [], opens: [], columns: 100 }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })

  // The quiz itself still runs, with what was typed.
  expect((await typeQuiz($, seen, 'ship my app')).text).toBe('the quiz skill ran')
  expect(seen.skillRan).toBe('ship my app')
  expect(seen.pane).toBe('placed')
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /looking at your tools/ })).toBeDefined()

  const ask = $.tool.call({ tool: ASK, questions: QUESTIONS } as never)
  expect((await until(() => ui.find({ key: 'o-1' })))?.text).toContain('Ship my app')
  seen.personCloses?.()
  await ask
  await ui.unmount()
})

test('where no pane can open, the typed command leaves none behind and the quiz runs in the chat', async ($, on) => {
  const seen: Seen = { closes: [], opens: [], isPlaced: false }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: false })

  expect((await typeQuiz($, seen)).text).toBe('the quiz skill ran')
  expect(seen.opens).toHaveLength(1)
  expect(seen.pane).toBeUndefined()
})

test('a quiz that asks nothing takes its pane away when the turn ends', async ($, on) => {
  const seen: Seen = { closes: [], opens: [] }
  fakeEngine(on, seen)
  on('turn.complete', (_, e) => ({ text: e.answer }))
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })

  await typeQuiz($, seen, 'list my plugins')
  expect(seen.pane).toBe('placed')
  await $.turn.complete({ answer: 'Here they are.', reason: 'answer', durationMs: 1000, isAborted: false, turnId: 't1' })
  expect(seen.pane).toBeUndefined()
})

test('in a narrow terminal, the checklist follows the questions', async ($, on) => {
  const seen: Seen = { closes: [], opens: [], columns: 100 }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })
  await typeQuiz($, seen)

  const ask = $.tool.call({ tool: ASK, questions: [QUESTIONS[0]] } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await until(() => ui.find({ key: 'o-3' }))
  await ui.press({ key: 'o-3' })
  await ui.press({ key: 'next' })
  expect(textOf(await ask)).toContain('Goal: Write docs')
  expect(seen.pane).toBe('placed')
  expect(await until(() => ui.find({ type: 'Text', text: /finding your tools/ }))).toBeDefined()

  const pick = $.tool.call({ tool: PICK, items: ITEMS } as never)
  expect((await until(() => ui.find({ key: 'i-3' })))?.text).toContain('/sentry-skills:security-review')
  await ui.press({ key: 'done' })
  expect(textOf(await pick)).toContain('The person picked 1.')
  await ui.unmount()
})

test('the answers come back only once the pane has, so a checklist asked for at once finds it', async ($, on) => {
  const seen: Seen = { closes: [], opens: [], columns: 100, openTakes: 30 }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })
  await typeQuiz($, seen)

  const ask = $.tool.call({ tool: ASK, questions: [QUESTIONS[0]] } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await until(() => ui.find({ key: 'o-1' }))
  await ui.press({ key: 'o-1' })
  const press = ui.press({ key: 'next' })
  expect(textOf(await ask)).toContain('Goal: Ship my app')
  expect(seen.pane).toBe('placed')
  await press
  await ui.unmount()
})

test('the pane asks for every row it needs in an 80-column terminal', async ($, on) => {
  const seen: Seen = { closes: [], opens: [] }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })
  await typeQuiz($, seen)
  // A line, a gap, a line.
  expect(seen.opens.at(-1)?.rows).toBe(3)

  // Its number, the longest question (two rows), how many to choose, its options (one of them three rows), Other, the buttons.
  const long = {
    ...QUESTIONS[1],
    question: 'Besides what you already have installed, where should I look for testing tools?',
    options: [...(QUESTIONS[1]?.options ?? []), { label: 'Quick answers only', description: 'x'.repeat(120) }],
  }
  const ask = $.tool.call({ tool: ASK, questions: [QUESTIONS[0], long] } as never)
  await until(async () => (seen.opens.length === 2 ? true : undefined))
  expect(seen.opens.at(-1)?.rows).toBe(1 + 2 + 1 + (3 + 3) + 1 + 1)
  seen.personCloses?.()
  await ask

  // The title beside the searches (two rows), the legend, three functions, five tools, the buttons.
  const pick = $.tool.call({ tool: PICK, items: ITEMS } as never)
  await until(async () => (seen.opens.length === 3 ? true : undefined))
  expect(seen.opens.at(-1)?.rows).toBe(2 + 1 + 3 + 5 + 1)
  seen.personCloses?.()
  await pick
})

test('in a short window the options scroll, and Other and Next stay in sight', async ($, on) => {
  const seen: Seen = { closes: [], opens: [] }
  fakeEngine(on, seen)
  await $.session.start({ cwd: 'C:/work/proj', surface: 'terminal', isInteractive: true })

  const ask = $.tool.call({ tool: ASK, questions: QUESTIONS } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await until(() => ui.find({ key: 'o-1' }))
  const scrolls = (await ui.findAll({ type: 'Box' })).filter(x => x.props.overflowY === 'scroll')
  expect(scrolls).toHaveLength(1)
  const inside = JSON.stringify(scrolls[0]?.children)
  expect(inside).toContain('Write docs')
  expect(inside).not.toContain('other-0')
  expect(inside).not.toContain('Next')
  seen.personCloses?.()
  await ask
  await ui.unmount()
})
