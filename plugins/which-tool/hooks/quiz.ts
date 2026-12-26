// The quiz pane. Claude drives it through two tools: `ask` shows a round of
// questions, one per page, and `pick` shows the checklist of numbered tools,
// grouped by business function, where the person ticks any number. Between
// steps the pane stays up saying Claude is at work.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, ToolCallResult } from 'claude-code'

import type { AskQuestion, PickItem, PickMark, Quiz } from '../types'

export const QUIZ_PANE = 'which-tool-quiz'
export const MAX_QUESTIONS = 4
export const MAX_OPTIONS = 8
export const MAX_ITEMS = 40

const IDLE: Quiz = { step: 'idle', title: '', questions: [], page: 0, items: [], search: '', groupSearch: '' }

// Bump the shape when Quiz's fields change: a reload declines old values.
const quiz = atom({ plugin: 'which-tool', key: 'quiz' } as const, IDLE, { shape: 'quiz-1' })

/** What the pane shows now. */
export function readQuiz($: EngineInterface) {
  return read($, quiz)
}

/** One line of plain text: no control characters, at most `max` long. */
export function line(v: unknown, max: number) {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim() : ''
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

/**
 * A tool's answer. A registered tool's result must be text (or content
 * blocks), so what was chosen travels in the words; `_data` only documents it.
 */
function say(text: string, _data: Record<string, unknown>): ToolCallResult {
  return { result: text }
}

const has = (q: string, ...fields: string[]) => {
  const t = q.trim().toLowerCase()
  return t === '' || fields.some(f => f.toLowerCase().includes(t))
}

/** The indexes of the checklist rows both filters let through. */
export function shownItems(q: Quiz) {
  return q.items.flatMap((x, i) => (has(q.search, x.label, x.detail, x.note) && has(q.groupSearch, x.group) ? [i] : []))
}

/** The business functions in the order their first item comes. */
export function groupsOf(items: PickItem[], shown: number[]) {
  const order: string[] = []
  for (const i of shown) {
    const g = items[i]?.group ?? ''
    if (!order.includes(g)) order.push(g)
  }
  return order
}

// --- Reading the model's input -------------------------------------------

/** A round's questions as the pane will show them, or why they can't be. */
export function readQuestions(input: unknown): { title: string; questions: AskQuestion[] } | string {
  const raw = (input ?? {}) as { title?: unknown; questions?: unknown }
  if (!Array.isArray(raw.questions) || raw.questions.length === 0) return 'questions must be a list of at least one question.'
  if (raw.questions.length > MAX_QUESTIONS) return `At most ${MAX_QUESTIONS} questions a round.`
  const questions: AskQuestion[] = []
  for (const x of raw.questions as unknown[]) {
    const o = (x ?? {}) as { header?: unknown; question?: unknown; options?: unknown; multiSelect?: unknown; allowOther?: unknown }
    const question = line(o.question, 200)
    if (question === '') return 'Every question needs its question text.'
    if (!Array.isArray(o.options) || o.options.length < 2 || o.options.length > MAX_OPTIONS) {
      return `Every question needs 2 to ${MAX_OPTIONS} options.`
    }
    const options = []
    for (const y of o.options as unknown[]) {
      const p = (y ?? {}) as { label?: unknown; description?: unknown }
      const label = line(p.label, 80)
      if (label === '') return 'Every option needs a label.'
      options.push({ label, description: line(p.description, 160) })
    }
    questions.push({
      header: line(o.header, 24) || `Question ${questions.length + 1}`,
      question,
      options,
      isMulti: o.multiSelect === true,
      allowsOther: o.allowOther !== false,
      chosen: [],
      other: '',
    })
  }
  return { title: line(raw.title, 80) || 'A few quick questions', questions }
}

/** The checklist as the pane will show it, or why it can't be. */
export function readItems(input: unknown): { title: string; items: PickItem[] } | string {
  const raw = (input ?? {}) as { title?: unknown; items?: unknown }
  if (!Array.isArray(raw.items) || raw.items.length === 0) return 'items must be a list of at least one { label }.'
  if (raw.items.length > MAX_ITEMS) return `At most ${MAX_ITEMS} items; trim the list.`
  const items: PickItem[] = []
  for (const x of raw.items as unknown[]) {
    const o = (x ?? {}) as { label?: unknown; detail?: unknown; group?: unknown; mark?: unknown; note?: unknown; checked?: unknown }
    const label = line(o.label, 100)
    if (label === '') return 'Every item needs a label.'
    const mark: PickMark = o.mark === 'suggested' ? 'suggested' : 'recommended'
    items.push({
      label,
      detail: line(o.detail, 200),
      group: line(o.group, 40) || 'Other',
      mark,
      note: line(o.note, 60),
      // As installers do: what's recommended starts ticked.
      isChecked: mark === 'recommended',
    })
  }
  return { title: line(raw.title, 120) || 'Which do you want to go with?', items }
}

// What a close carries. The hook waiting on the pane reads state as it was
// when it began, so the press that closes the pane sends what was chosen.

type Submitted = { chosen: unknown; other: unknown }

/** The answers a Submit carried, labelled from the questions asked. */
function readAnswers(value: unknown, questions: AskQuestion[]) {
  const v = (value ?? {}) as Partial<Submitted>
  if (!Array.isArray(v.chosen) || !Array.isArray(v.other)) return undefined
  const chosen = v.chosen as unknown[]
  const other = v.other as unknown[]
  return questions.map((x, i) => {
    const picks = Array.isArray(chosen[i]) ? (chosen[i] as unknown[]) : []
    return {
      header: x.header,
      question: x.question,
      chosen: [...new Set(picks.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < x.options.length))]
        .sort((a, b) => a - b)
        .map(n => x.options[n]?.label ?? ''),
      other: line(other[i], 500),
    }
  })
}

/** The ticked numbers a Done carried, each on the list once. */
function readPicked(value: unknown, count: number) {
  const v = (value ?? {}) as { picked?: unknown }
  if (!Array.isArray(v.picked)) return undefined
  return [...new Set((v.picked as unknown[]).filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= count))].sort((a, b) => a - b)
}

// --- The pane's life ------------------------------------------------------

async function isPaneOpen($: EngineInterface) {
  return (await $.ui.panes()).some(p => p.id === QUIZ_PANE)
}

/** Another ask or pick is waiting on the person. */
async function isBusy($: EngineInterface) {
  const q = await read($, quiz)
  return (q.step === 'asking' || q.step === 'picking') && (await isPaneOpen($))
}

/** Rows these texts take in an 80-column terminal, about 60 letters each. In a wider one the pane shrinks to fit. */
const rowsOf = (texts: string[]) => texts.reduce((n, x) => n + Math.ceil(x.length / 60), 0)

/**
 * Opens the pane, or takes over the one already up, and waits until it closes.
 * Above the prompt it would get a third of the window; `rows` asks for more.
 */
function openAndWait($: EngineInterface, title: string, rows: number) {
  return $.ui.open({ id: QUIZ_PANE, title, focus: true, closeOnEscape: true, wait: true, rows })
}

async function giveUp($: EngineInterface) {
  await update($, quiz, () => IDLE)
  if (await isPaneOpen($)) await $.ui.close({ id: QUIZ_PANE }).catch(() => undefined)
}

/**
 * Opens the pane saying Claude is at work; the quiz's tools then use it. Only
 * for the person's own command or press: what they open shows in a terminal of
 * any width, while a pane a tool call opens needs 144 columns.
 */
async function showWorking($: EngineInterface, title: string) {
  await update($, quiz, (): Quiz => ({ ...IDLE, step: 'working', title }))
  const opened = await $.ui.open({ id: QUIZ_PANE, title: 'Which tool', closeOnEscape: true, rows: 3 })
  if (!opened.isPlaced) await giveUp($)
}

/** The person typed /which-tool:quiz. */
export function startQuiz($: EngineInterface) {
  return showWorking($, 'Claude is looking at your tools…')
}

// The press that submits a round closes the pane and brings it back. The
// round's answers wait for that: Claude may ask for the checklist at once.
let reopened: Promise<unknown> = Promise.resolve()

/** Serves `ask`: one round of questions; answers come back as words. */
export async function runAsk($: EngineInterface, input: unknown): Promise<ToolCallResult> {
  const req = readQuestions(input)
  if (typeof req === 'string') return { deny: req }
  if (await isBusy($)) return say('Another question or checklist is open. Wait for it, or ask in the chat instead.', { isOpen: false, reason: 'busy' })

  await update($, quiz, (): Quiz => ({ ...IDLE, step: 'asking', title: req.title, questions: req.questions }))
  try {
    // The longest page, and the lines every page has: its number, how many to choose, Other and the buttons.
    const rows = 4 + Math.max(...req.questions.map(x => rowsOf([x.question, ...x.options.map(o => `${o.label} ${o.description}`)])))
    const shown = await openAndWait($, req.title, rows)
    if (!shown.isPlaced) {
      await giveUp($)
      return say(`The question pane can't open here (${shown.reason}). Ask with AskUserQuestion or in the chat instead.`, { isOpen: false, reason: shown.reason })
    }
    const answers = readAnswers(shown.value, req.questions)
    if (answers === undefined) {
      await giveUp($)
      return say('The person closed the questions without answering. Ask them in the chat instead, or stop if they said so.', { isClosed: true })
    }
    await reopened.catch(() => undefined)
    const text = answers
      .map(a => `${a.header}: ${a.chosen.join(', ') || 'nothing chosen'}${a.other ? `; in their own words: "${a.other}"` : ''}`)
      .join('\n')
    return say(`The person answered:\n${text}`, { isClosed: false, answers })
  } catch (err) {
    await giveUp($)
    throw err
  }
}

/** Serves `pick`: the checklist; the ticked numbers come back. */
export async function runPick($: EngineInterface, input: unknown): Promise<ToolCallResult> {
  const req = readItems(input)
  if (typeof req === 'string') return { deny: req }
  if (await isBusy($)) return say('Another question or checklist is open. Wait for it, or ask in the chat instead.', { isOpen: false, reason: 'busy' })

  await update($, quiz, (): Quiz => ({ ...IDLE, step: 'picking', title: req.title, items: req.items }))
  try {
    // The title (two rows beside the searches), the legend, a line for each function, the tools and the buttons.
    const rows = 4 + new Set(req.items.map(x => x.group)).size + rowsOf(req.items.map(x => `${x.label} ${x.detail} ${x.note}`))
    const shown = await openAndWait($, req.title, rows)
    await giveUp($)
    if (!shown.isPlaced) {
      return say(`The checklist can't open here (${shown.reason}). Ask the person in the chat instead.`, { isOpen: false, reason: shown.reason })
    }
    const nums = readPicked(shown.value, req.items.length)
    if (nums === undefined) {
      return say('The person closed the checklist without choosing. Ask them in the chat what they want.', { isClosed: true, picked: [] })
    }
    const picked = nums.map(n => ({ number: n, label: req.items[n - 1]?.label ?? '' }))
    const text = picked.length === 0
      ? 'The person picked none of them.'
      : `The person picked ${picked.map(p => `${p.number}. ${p.label}`).join(', ')}.`
    return say(text, { isClosed: false, picked })
  } catch (err) {
    await giveUp($)
    throw err
  }
}

/** A turn ended with the pane still saying Claude is at work: close it. */
export async function closeIfWorking($: EngineInterface) {
  if ((await read($, quiz)).step === 'working') await giveUp($)
}

// --- What the person's presses do -----------------------------------------

export function choose($: EngineInterface, page: number, option: number) {
  return update($, quiz, (s): Quiz => ({
    ...s,
    questions: s.questions.map((x, i) => {
      if (i !== page) return x
      if (!x.isMulti) return { ...x, chosen: [option] }
      return { ...x, chosen: x.chosen.includes(option) ? x.chosen.filter(n => n !== option) : [...x.chosen, option].sort((a, b) => a - b) }
    }),
  }))
}

export function setOther($: EngineInterface, page: number, text: string) {
  return update($, quiz, (s): Quiz => ({ ...s, questions: s.questions.map((x, i) => (i === page ? { ...x, other: text } : x)) }))
}

/** A question is answered once an option is chosen or something is typed. */
export const isAnswered = (x: AskQuestion) => x.chosen.length > 0 || x.other.trim() !== ''

/** Shows another page, with the keyboard on its first option: left in a field, the number keys would type. */
async function turnTo($: EngineInterface, page: number) {
  await update($, quiz, (q): Quiz => ({ ...q, page }))
  await $.ui.focus({ requestId: QUIZ_PANE, key: 'o-1' })
}

/**
 * Next, or Submit on the last page; does nothing on an unanswered page. Submit
 * closes the pane, which `runAsk` is waiting for, and brings it back.
 */
export async function forward($: EngineInterface) {
  const s = await read($, quiz)
  const x = s.questions[s.page]
  if (s.step !== 'asking' || x === undefined || !isAnswered(x)) return
  if (s.page < s.questions.length - 1) return turnTo($, s.page + 1)
  const value = { chosen: s.questions.map(q => q.chosen), other: s.questions.map(q => q.other) }
  reopened = $.ui.close({ id: QUIZ_PANE, value }).then(() => showWorking($, 'Thanks. Claude is finding your tools…'))
  await reopened
}

export async function back($: EngineInterface) {
  const { page } = await read($, quiz)
  if (page > 0) await turnTo($, page - 1)
}

export function toggleItem($: EngineInterface, i: number) {
  return update($, quiz, (s): Quiz => ({ ...s, items: s.items.map((x, j) => (j === i ? { ...x, isChecked: !x.isChecked } : x)) }))
}

/** Ticks or clears the rows the filters show; hidden rows keep their ticks. */
export function setShown($: EngineInterface, isChecked: boolean) {
  return update($, quiz, (s): Quiz => {
    const shown = new Set(shownItems(s))
    return { ...s, items: s.items.map((x, i) => (shown.has(i) ? { ...x, isChecked } : x)) }
  })
}

export function setSearch($: EngineInterface, text: string) {
  return update($, quiz, (s): Quiz => ({ ...s, search: text }))
}

export function setGroupSearch($: EngineInterface, text: string) {
  return update($, quiz, (s): Quiz => ({ ...s, groupSearch: text }))
}

/**
 * A search field's words after Enter. The app empties the field then, and
 * drawing the same words again leaves it empty, so a space at their end, which
 * the filters ignore, comes or goes.
 */
export function keepWords(text: string) {
  const words = text.trim()
  return words === '' || words !== text ? words : `${words} `
}

/** Moves the keyboard from a search field to the first tool shown, where the number keys work. */
async function goToList($: EngineInterface) {
  const [first] = shownItems(await read($, quiz))
  if (first !== undefined) await $.ui.focus({ requestId: QUIZ_PANE, key: `i-${first + 1}` })
}

export async function enterSearch($: EngineInterface, text: string) {
  await setSearch($, keepWords(text))
  await goToList($)
}

export async function enterGroupSearch($: EngineInterface, text: string) {
  await setGroupSearch($, keepWords(text))
  await goToList($)
}

/** Done: closes the pane, which `runPick` is waiting for. */
export async function finishPick($: EngineInterface) {
  const s = await read($, quiz)
  if (s.step !== 'picking') return
  await $.ui.close({ id: QUIZ_PANE, value: { picked: s.items.flatMap((x, i) => (x.isChecked ? [i + 1] : [])) } })
}
