// Helpers shared by inventory.mjs and sources.mjs: reading local files, Claude
// Code's config locations, installed plugins, and SKILL.md frontmatter.
// Dependency-free, like the scripts that import it.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const isObj = (v) => v != null && typeof v === "object" && !Array.isArray(v);
export const asArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

// ---------- files ----------

export const readText = (p) => {
  try {
    return fs.readFileSync(p, "utf8");
  } catch {
    return null;
  }
};
export const readJson = (p) => {
  const t = readText(p);
  if (t == null) return null;
  try {
    return JSON.parse(t.replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
};
export const isDir = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};
// Entries as fs.Dirent, or none if the folder can't be read.
export const listDir = (p) => {
  try {
    return fs.readdirSync(p, { withFileTypes: true });
  } catch {
    return [];
  }
};

// Comparable form of a path: absolute, forward slashes, no trailing slash, and
// lower case on Windows.
export const normPath = (p) => {
  const r = path.resolve(p).replace(/\\/g, "/").replace(/\/+$/, "");
  return process.platform === "win32" ? r.toLowerCase() : r;
};
export const isWithin = (child, parent) => {
  const c = normPath(child);
  const p = normPath(parent);
  return c === p || c.startsWith(p + "/");
};

// ---------- Claude Code config ----------

// The config folder (~/.claude) and the main config file (~/.claude.json),
// both moved by CLAUDE_CONFIG_DIR.
export function claudeConfig(env = process.env, home = os.homedir()) {
  if (env.CLAUDE_CONFIG_DIR) {
    const dir = path.resolve(env.CLAUDE_CONFIG_DIR);
    return { dir, json: path.join(dir, ".claude.json") };
  }
  return { dir: path.join(home, ".claude"), json: path.join(home, ".claude.json") };
}

// installed_plugins.json as [plugin id, install entries] pairs. A plugin can
// have several entries: one per scope or project it was installed for.
export function installedPluginEntries(claudeDir) {
  const installed = readJson(path.join(claudeDir, "plugins", "installed_plugins.json"));
  const plugins = isObj(installed?.plugins) ? installed.plugins : {};
  return Object.entries(plugins).map(([id, entries]) => [id, asArray(entries).filter(isObj)]);
}

// Whether an install entry applies in folder `cwd`: user-scoped entries apply
// everywhere, project- and local-scoped ones in their project and below.
export const appliesIn = (entry, cwd) => typeof entry.projectPath !== "string" || isWithin(cwd, entry.projectPath);

// ---------- frontmatter ----------

// Minimal YAML frontmatter reader: top-level scalar keys, quoted values,
// block scalars (| and >) and indented continuation lines.
export function frontmatter(text) {
  if (!text) return {};
  // Some files put an HTML comment (a licence note, say) before the frontmatter.
  const body = String(text).replace(/^\uFEFF/, "").replace(/^(\s*<!--[\s\S]*?-->)*\s*/, "");
  const m = body.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const out = {};
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const km = lines[i].match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!km) continue;
    const key = km[1];
    let val = km[2].trim();
    const cont = [];
    while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === "")) {
      cont.push(lines[++i].trim());
    }
    if (/^[|>][+-]?$/.test(val)) {
      val = cont.join(val.startsWith("|") ? "\n" : " ");
    } else if (cont.length) {
      val = [val, ...cont].join(" ");
    }
    val = val.trim();
    if (/^".*"$/s.test(val)) {
      try {
        val = JSON.parse(val);
      } catch {
        val = val.slice(1, -1);
      }
    } else if (/^'.*'$/s.test(val)) {
      val = val.slice(1, -1).replace(/''/g, "'");
    } else if (/^\[.*\]$/s.test(val)) {
      // A quoted flow list such as ["[path] [--full]"]. An unquoted one such as
      // [message] is the usual argument-hint style and is kept as written.
      try {
        const arr = JSON.parse(val);
        if (Array.isArray(arr)) val = arr.map(String).join(" ");
      } catch {}
    }
    out[key] = val;
  }
  return out;
}
