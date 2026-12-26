// What the plugin shelf keeps in $.state while a session runs.

export type PartKind = 'skill' | 'command' | 'agent' | 'mcp' | 'lsp'

/** One skill, command, agent, MCP server or LSP server of a plugin. */
export type Part = {
  kind: PartKind
  name: string
  /** What to type or ask for: `/p:skill`, `p:agent`, an MCP tool prefix. */
  invoke: string
  description: string
  /** Plain-words notes: "manual only", "Claude-only", "args: ...". */
  notes: string[]
}

/** One installed plugin that applies in the session's folder. */
export type PluginInfo = {
  id: string
  name: string
  version?: string
  scope: string
  isEnabled: boolean
  description: string
  installPath: string
  /** Only a README that really sits inside the plugin's folder. */
  readme?: string
  homepage?: string
  repository?: string
  hookEvents: string[]
  parts: Part[]
}

export type Shelf = {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error?: string
  cwd?: string
  plugins: PluginInfo[]
}

export type Explanation = {
  status: 'running' | 'done' | 'error'
  text: string
}

/** One numbered choice in the picker the model opens. */
export type PickItem = {
  label: string
  detail: string
  isChecked: boolean
}

/** What the picker shows; no items while none is open. */
export type Picker = {
  title: string
  items: PickItem[]
}

declare module 'claude-code' {
  /** The picker the shelf registers for the model: mcp__plugin-shelf__pick. */
  interface McpToolInputs {
    'mcp__plugin-shelf__pick': {
      title?: string
      items: { label: string; detail?: string; checked?: boolean }[]
    }
  }
  interface PluginState {
    'plugin-shelf': {
      picker: Shaped<Picker>
      shelf: Shaped<Shelf>
      /** The id of the plugin shown in detail, or "" for the list. */
      selected: Shaped<string>
      explanations: Shaped<Record<string, Explanation>>
    }
  }
}
