// The picker: a pane the model opens to let the person tick any number of
// numbered choices, which `$.ui.ask` can't do past four.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, ToolCallResult } from 'claude-code'

import type { PickItem, Picker } from '../types'

export const PICK_PANE = 'plugin-shelf-pick'
export const MAX_ITEMS = 30

const EMPTY: Picker = { title: '', items: [] }

const picker = atom({ plugin: 'plugin-shelf', key: 'picker' } as const, EMPTY, { shape: 'picker-1' })

/** One line of plain text: no control characters, at most `max` long. */
const line = (v: unknown, max: number) => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim() : ''
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

/** The request as the pane will show it, or why it can't be shown. */
export function readRequest(input: unknown): Picker | string {
  const raw = (input ?? {}) as { title?: unknown; items?: unknown }
  if (!Array.isArray(raw.items) || raw.items.length === 0) return 'items must be a list of at least one { label }.'
  if (raw.items.length > MAX_ITEMS) return `At most ${MAX_ITEMS} items; split the list or trim it.`
  const items: PickItem[] = []
  for (const x of raw.items as unknown[]) {
    const o = (x ?? {}) as { label?: unknown; detail?: unknown; checked?: unknown }
    const label = line(o.label, 100)
    if (label === '') return 'Every item needs a label.'
    items.push({ label, detail: line(o.detail, 200), isChecked: o.checked === true })
  }
  return { title: line(raw.title, 120) || 'Pick any number', items }
}

function say(text: string, result: Record<string, unknown>): ToolCallResult {
  return { result, content: [{ type: 'text', text }] }
}

/** What the pane shows now. */
export function readPicker($: EngineInterface) {
  return read($, picker)
}

/** Serves the tool: opens the pane, waits for Done or a close, says what was picked. */
export async function runPick($: EngineInterface, input: unknown): Promise<ToolCallResult> {
  const req = readRequest(input)
  if (typeof req === 'string') return { deny: req }
  if ((await $.ui.panes()).some(p => p.id === PICK_PANE)) {
    return say('Another pick is already open. Wait for it, or ask the person in text.', { isOpen: false, reason: 'busy' })
  }

  await update($, picker, () => req)
  try {
    const shown = await $.ui.open({ id: PICK_PANE, title: req.title, focus: true, closeOnEscape: true, wait: true })
    if (!shown.isPlaced) {
      await $.ui.close({ id: PICK_PANE }).catch(() => undefined)
      return say(`The picker can't open here (${shown.reason}). Ask the person in text instead.`, { isOpen: false, reason: shown.reason })
    }
    const nums = Array.isArray(shown.value)
      ? [...new Set(shown.value.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= req.items.length))].sort((a, b) => a - b)
      : undefined
    if (nums === undefined) {
      return say('The person closed the picker without choosing. Ask them in text what they want.', { isClosed: true, picked: [] })
    }
    const picked = nums.map(n => ({ number: n, label: req.items[n - 1]?.label ?? '' }))
    const text = picked.length === 0
      ? 'The person picked none of them.'
      : `The person picked ${picked.map(p => `${p.number}. ${p.label}`).join(', ')}.`
    return say(text, { isClosed: false, picked })
  } finally {
    await update($, picker, () => EMPTY)
  }
}

export function toggleItem($: EngineInterface, i: number) {
  return update($, picker, (p): Picker => ({ ...p, items: p.items.map((x, j) => (j === i ? { ...x, isChecked: !x.isChecked } : x)) }))
}

export function setAll($: EngineInterface, isChecked: boolean) {
  return update($, picker, (p): Picker => ({ ...p, items: p.items.map(x => ({ ...x, isChecked })) }))
}

/** Done: closes the pane with the ticked numbers, which `runPick` is waiting for. */
export async function finish($: EngineInterface) {
  const p = await read($, picker)
  const value = p.items.flatMap((x, i) => (x.isChecked ? [i + 1] : []))
  await $.ui.close({ id: PICK_PANE, value })
}
