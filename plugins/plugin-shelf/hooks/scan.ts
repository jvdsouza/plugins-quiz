// Builds the shelf: which plugins apply in a folder, and what each holds.
//
// What it reads, and nothing else: the output of `claude plugin list --json`
// (only id, scope, enabled, projectPath, installPath and the names of its MCP
// servers are kept; the rest, MCP server settings included, is dropped unread), and files inside each
// plugin's install folder. A file or folder that is a link pointing outside
// that folder is skipped, so a plugin can't point the shelf at your config.
// Of a plugin's .mcp.json and .lsp.json only the server names are kept.

import type { EngineInterface } from 'claude-code'

import type { Part, PluginInfo } from '../types'

type $ = EngineInterface

const MAX_DESC = 300
const MAX_MD_BYTES = 16384

const clip = (s: string, n = MAX_DESC) => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t
}
// Claude Code builds MCP tool names with anything outside [A-Za-z0-9_-] as "_".
const toolPart = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '_')
const str = (v: unknown) => (typeof v === 'string' && v !== '' ? v : undefined)
const isObj = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
const asList = (v: unknown) => (Array.isArray(v) ? v : v === undefined ? [] : [v])

/** A manifest link, kept only if it's a plain web address. */
export const webLink = (v: unknown) => {
  const u = typeof v === 'string' ? v.trim().replace(/^git\+/, '') : ''
  return /^https?:\/\/\S+$/i.test(u) ? u.slice(0, 200) : undefined
}

const isWindowsPath = (p: string) => /^[A-Za-z]:[\\/]/.test(p)
const norm = (p: string) => {
  const s = p.replace(/\\/g, '/').replace(/\/+$/, '')
  return isWindowsPath(p) ? s.toLowerCase() : s
}
export const isWithin = (child: string, parent: string) => {
  const c = norm(child)
  const p = norm(parent)
  return c === p || c.startsWith(`${p}/`)
}
const join = (base: string, ...rest: string[]) => {
  const sep = base.includes('\\') && !base.includes('/') ? '\\' : '/'
  const parts = rest.flatMap(r => r.split(/[\\/]+/)).filter(x => x !== '' && x !== '.')
  return [base.replace(/[\\/]+$/, ''), ...parts].join(sep)
}

/** The `---` block at the top of a Markdown file, as flat key: value pairs. */
export function frontmatter(text: string): Record<string, string> {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!m) return {}
  const out: Record<string, string> = {}
  const lines = (m[1] ?? '').split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(lines[i] ?? '')
    const key = kv?.[1]
    if (kv === null || key === undefined) continue
    let value = (kv[2] ?? '').trim()
    if (value === '' || /^[>|][+-]?$/.test(value)) {
      const more: string[] = []
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1] ?? '')) more.push((lines[++i] ?? '').trim())
      value = more.join(' ')
    }
    out[key] = value.replace(/^(["'])([\s\S]*)\1$/, '$2')
  }
  return out
}

/** Keeps only the fields the shelf needs from `claude plugin list --json`. */
export type ListEntry = {
  id: string
  scope: string
  isEnabled: boolean
  projectPath?: string
  installPath?: string
  /** Names only, from the keys of the list's mcpServers; never their settings. */
  mcpServerNames: string[]
}
export function parsePluginList(stdout: string): ListEntry[] {
  const raw: unknown = JSON.parse(stdout)
  return asList(raw)
    .filter(isObj)
    .map(x => ({
      id: str(x.id) ?? '',
      scope: str(x.scope) ?? 'user',
      isEnabled: x.enabled === true,
      projectPath: str(x.projectPath),
      installPath: str(x.installPath),
      mcpServerNames: isObj(x.mcpServers) ? Object.keys(x.mcpServers) : [],
    }))
    .filter(x => x.id !== '' && !x.id.endsWith('@builtin'))
}

/** One install per plugin that applies in `cwd`, a project's own first. */
export function applicable(entries: ListEntry[], cwd: string): ListEntry[] {
  const byId = new Map<string, ListEntry>()
  for (const e of entries) {
    if (e.installPath === undefined) continue
    if (e.projectPath !== undefined && !isWithin(cwd, e.projectPath)) continue
    const had = byId.get(e.id)
    if (had === undefined || (had.projectPath === undefined && e.projectPath !== undefined)) byId.set(e.id, e)
  }
  return [...byId.values()]
}

/** Reads one plugin's folder. Every path is checked to stay inside it. */
export async function scanPlugin($: $, entry: ListEntry): Promise<PluginInfo | undefined> {
  const root = entry.installPath ?? ''
  const rootStat = await $.fs.stat(root, { resolve: true }).catch(() => undefined)
  const realRoot = rootStat?.realPath
  if (realRoot === undefined || rootStat?.kind !== 'dir') return undefined

  const own = async (p: string, kind: 'file' | 'dir') => {
    const s = await $.fs.stat(p, { resolve: true }).catch(() => undefined)
    return s?.realPath !== undefined && s.kind === kind && isWithin(s.realPath, realRoot)
  }
  const readOwn = async (p: string, length = MAX_MD_BYTES) =>
    (await own(p, 'file')) ? String(await $.fs.read(p, { length }).catch(() => '')) : undefined
  const readJson = async (p: string): Promise<unknown> => {
    const text = await readOwn(p, 1048576)
    try {
      return text === undefined ? undefined : JSON.parse(text)
    } catch {
      return undefined
    }
  }
  const list = async (dir: string) =>
    (await own(dir, 'dir')) ? await $.fs.list(dir).catch(() => []) : []
  const rel = (p: unknown) =>
    typeof p === 'string' ? join(root, p.replace('${CLAUDE_PLUGIN_ROOT}', '')) : undefined

  const manifest = await readJson(join(root, '.claude-plugin', 'plugin.json'))
  const m = isObj(manifest) ? manifest : {}
  const pluginName = str(m.name) ?? entry.id.split('@')[0] ?? entry.id

  const parts: Part[] = []
  const notesOf = (fm: Record<string, string>) =>
    [
      fm['disable-model-invocation'] === 'true' && 'manual only: you type it',
      fm['user-invocable'] === 'false' && 'Claude-only: ask for it in words',
      fm['argument-hint'] && `args: ${clip(fm['argument-hint'], 80)}`,
    ].filter((x): x is string => typeof x === 'string')

  // Skills: folders holding SKILL.md under skills/ and under any folder the
  // manifest names (which may be one skill's own folder).
  const skillRoots = [join(root, 'skills'), ...asList(m.skills).map(rel)].filter((x): x is string => !!x)
  const seen = new Set<string>()
  for (const dir of skillRoots) {
    const self = join(dir, 'SKILL.md')
    const candidates = (await own(self, 'file'))
      ? [self]
      : (await list(dir)).filter(e => e.kind !== 'file').map(e => join(dir, e.name, 'SKILL.md'))
    for (const file of candidates) {
      if (seen.has(norm(file))) continue
      const text = await readOwn(file)
      if (text === undefined) continue
      seen.add(norm(file))
      const fm = frontmatter(text)
      const name = fm.name || file.split(/[\\/]/).slice(-2)[0] || 'skill'
      parts.push({ kind: 'skill', name, invoke: `/${pluginName}:${name}`, description: clip(fm.description ?? ''), notes: notesOf(fm) })
    }
  }

  // Commands: Markdown files under commands/ (README files aside).
  const commandRoots = [join(root, 'commands'), ...asList(m.commands).map(rel)].filter((x): x is string => !!x)
  const walk = async (dir: string, depth: number): Promise<string[]> => {
    if (depth > 3) return []
    const out: string[] = []
    for (const e of await list(dir)) {
      const p = join(dir, e.name)
      if (e.kind === 'dir' || e.isLink) out.push(...(await walk(p, depth + 1)))
      if ((e.kind === 'file' || e.isLink) && /\.md$/i.test(e.name) && !/^readme\.md$/i.test(e.name)) out.push(p)
    }
    return out
  }
  for (const dir of commandRoots) {
    for (const file of await walk(dir, 0)) {
      const text = await readOwn(file)
      if (text === undefined) continue
      const fm = frontmatter(text)
      const name = file.split(/[\\/]/).pop()!.replace(/\.md$/i, '')
      parts.push({ kind: 'command', name, invoke: `/${pluginName}:${name}`, description: clip(fm.description ?? ''), notes: notesOf(fm) })
    }
  }

  // Agents: Markdown files directly under agents/.
  const agentRoots = [join(root, 'agents'), ...asList(m.agents).map(rel)].filter((x): x is string => !!x)
  for (const dir of agentRoots) {
    for (const e of await list(dir)) {
      if (!/\.md$/i.test(e.name) || /^readme\.md$/i.test(e.name)) continue
      const text = await readOwn(join(dir, e.name))
      if (text === undefined) continue
      const fm = frontmatter(text)
      const name = fm.name || e.name.replace(/\.md$/i, '')
      parts.push({ kind: 'agent', name, invoke: `${pluginName}:${name}`, description: clip(fm.description ?? ''), notes: [] })
    }
  }

  // MCP and LSP servers: names only, never their settings.
  const serverNames = async (key: 'mcpServers' | 'lspServers', file: string) => {
    const names = new Set<string>()
    const add = (v: unknown) => {
      const o = isObj(v) && isObj(v[key]) ? v[key] : v
      if (isObj(o)) Object.keys(o).forEach(k => names.add(k))
    }
    add(await readJson(join(root, file)))
    const declared = m[key]
    if (typeof declared === 'string') add(await readJson(rel(declared) ?? ''))
    else if (isObj(declared)) add(declared)
    return [...names]
  }
  const mcpNames = new Set([...(await serverNames('mcpServers', '.mcp.json')), ...entry.mcpServerNames])
  for (const s of mcpNames) {
    parts.push({ kind: 'mcp', name: s, invoke: `mcp__plugin_${toolPart(pluginName)}_${toolPart(s)}__*`, description: '', notes: [] })
  }
  for (const s of await serverNames('lspServers', '.lsp.json')) {
    parts.push({ kind: 'lsp', name: s, invoke: '', description: 'Code intelligence while Claude edits files in its language.', notes: [] })
  }

  // Hooks: just the events they run on.
  const hookEvents = new Set<string>()
  const addHooks = (v: unknown) => {
    const o = isObj(v) && isObj(v.hooks) ? v.hooks : v
    if (isObj(o)) Object.keys(o).filter(k => /^[A-Z]\w+$/.test(k)).forEach(k => hookEvents.add(k))
  }
  addHooks(await readJson(join(root, 'hooks', 'hooks.json')))
  if (typeof m.hooks === 'string') addHooks(await readJson(rel(m.hooks) ?? ''))
  else addHooks(m.hooks)

  const readmeEntry = (await list(root)).find(e => /^readme(\.(md|markdown|txt))?$/i.test(e.name))
  const readmePath = readmeEntry ? join(root, readmeEntry.name) : undefined
  const readme = readmePath !== undefined && (await own(readmePath, 'file')) ? readmePath : undefined
  const repo = m.repository

  return {
    id: entry.id,
    name: pluginName,
    version: str(m.version),
    scope: entry.scope,
    isEnabled: entry.isEnabled,
    description: clip(str(m.description) ?? '', 600),
    installPath: root,
    readme,
    homepage: webLink(m.homepage),
    repository: webLink(isObj(repo) ? repo.url : repo),
    hookEvents: [...hookEvents],
    parts,
  }
}

/** The plugins that apply in `cwd`, enabled ones first. */
export async function buildShelf($: $, cwd: string, claude: string): Promise<PluginInfo[]> {
  // Run in the session's folder: the list says on or off for the folder it runs in.
  const run = await $.process.run([claude, 'plugin', 'list', '--json'], { cwd, timeoutMs: 60000 })
  if (run.exitCode !== 0) throw new Error(clip(run.stderr || `claude plugin list exited ${run.exitCode}`, 200))
  const entries = applicable(parsePluginList(run.stdout), cwd)
  const found = await Promise.all(entries.map(e => scanPlugin($, e).catch(() => undefined)))
  return found
    .filter((p): p is PluginInfo => p !== undefined)
    .sort((a, b) => Number(b.isEnabled) - Number(a.isEnabled) || a.name.localeCompare(b.name))
}

/** Reads a plugin's README for the Explain button: its first part only. */
export async function readmeHead($: $, p: PluginInfo): Promise<string> {
  if (p.readme === undefined) return ''
  const text = String(await $.fs.read(p.readme, { length: 24000 }).catch(() => ''))
  return text.split(/\r?\n/).slice(0, 150).join('\n')
}

/** "15 skills · 2 agents · hooks · MCP server" */
export function inside(p: PluginInfo): string {
  const count = (k: Part['kind']) => p.parts.filter(x => x.kind === k).length
  const n = (k: Part['kind'], one: string) => {
    const c = count(k)
    return c === 0 ? undefined : `${c} ${one}${c === 1 ? '' : 's'}`
  }
  return [
    n('skill', 'skill'),
    n('command', 'command'),
    n('agent', 'agent'),
    p.hookEvents.length > 0 && 'hooks',
    count('mcp') > 0 && 'MCP server',
    count('lsp') > 0 && 'LSP server',
  ]
    .filter((x): x is string => typeof x === 'string')
    .join(' · ') || 'nothing found'
}
