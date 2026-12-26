#!/usr/bin/env node
// Inventory of what this Claude Code install can use: plugins (and the skills,
// commands, agents, MCP and LSP servers inside them), standalone skills,
// commands and agents, and configured MCP servers.
//
// Usage: node inventory.mjs [--cwd <dir>] [--json] [--max-desc <n>] [--docs]
//
// --docs prints only the plugins, with longer descriptions and where each
// one's docs are: its README and hooks file (only if they really sit inside the
// install folder, not links out of it), and the manifest's homepage and
// repository (web links only). It takes no plugin name on purpose: the docs
// skill runs it before Claude sees the skill, so nothing typed by the user or
// Claude ever reaches a shell.
//
// Never prints secrets: MCP servers are reported by name, transport and host or
// command name only, never env, headers, args or full URLs.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { appliesIn, asArray, claudeConfig, frontmatter, installedPluginEntries, isDir, isObj, isWithin, listDir, normPath, readJson, readText } from "./lib.mjs";

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const opt = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};

const CWD = path.resolve(opt("--cwd", process.cwd()));
if (!fs.existsSync(CWD) || !fs.statSync(CWD).isDirectory()) {
  process.stderr.write(`inventory: --cwd is not a folder: ${CWD}\n`);
  process.exit(1);
}
const DOCS = flag("--docs");
const MAX_DESC = Number(opt("--max-desc", DOCS ? 600 : 220));
const HOME = os.homedir();
const { dir: CLAUDE_DIR, json: CLAUDE_JSON } = claudeConfig();

// ---------- helpers ----------

const oneLine = (s) => (s || "").replace(/\s+/g, " ").trim();
const clip = (s) => {
  const t = oneLine(s);
  return t.length > MAX_DESC ? t.slice(0, MAX_DESC - 1).trimEnd() + "…" : t;
};
// A file that really sits inside the plugin folder: not missing, not a folder,
// and not a link that points somewhere else, such as a config file with keys.
const ownFile = (root, file) => {
  try {
    const real = fs.realpathSync(file);
    return fs.statSync(real).isFile() && isWithin(real, fs.realpathSync(root)) ? file : undefined;
  } catch {
    return undefined;
  }
};
// A manifest link, kept only if it's a plain web address. "git+https://..." is
// shown as "https://...".
const webLink = (v) => {
  const u = typeof v === "string" ? v.trim().replace(/^git\+/, "") : "";
  return /^https?:\/\/\S+$/i.test(u) ? u.slice(0, 200) : undefined;
};
const PLATFORM = { win32: "Windows", darwin: "macOS", linux: "Linux" }[process.platform] || process.platform;
// Tools whose full description points at Apple-only tooling. Checked on the
// unclipped text, and only off macOS.
const needsMac = (desc) =>
  process.platform !== "darwin" &&
  /\b(xcodebuild|xcode|simctl|sips|notari[sz]\w*|macos)\b/i.test(desc || "") &&
  // Descriptions that also name other platforms or the cloud usually work without a Mac.
  !/\b(windows|linux|cross-platform|cloud)\b/i.test(desc || "");
// Claude Code builds MCP tool names from server names with anything outside
// [A-Za-z0-9_-] replaced by "_" (e.g. "claude.ai Drive" -> "claude_ai_Drive").
const toolPart = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, "_");
// What to type to use each item: the prefix, then its name.
const withInvoke = (items, prefix) => items.map((x) => ({ ...x, invoke: `${prefix}${x.name}` }));

// ---------- component scanners ----------

function scanSkills(dirs) {
  const skills = new Map();
  const addSkill = (dir) => {
    const fm = frontmatter(readText(path.join(dir, "SKILL.md")));
    const name = fm.name || path.basename(dir);
    if (skills.has(name)) return;
    skills.set(name, {
      name,
      description: clip(fm.description || fm.when_to_use || ""),
      needsMac: needsMac(fm.description || fm.when_to_use) || undefined,
      argumentHint: fm["argument-hint"] || undefined,
      userInvocable: fm["user-invocable"] !== "false",
      modelInvocable: fm["disable-model-invocation"] !== "true",
    });
  };
  for (const d of dirs) {
    if (!isDir(d)) continue;
    if (fs.existsSync(path.join(d, "SKILL.md"))) addSkill(d);
    for (const e of listDir(d)) {
      // isDir follows symlinks, which Dirent.isDirectory() does not.
      if (isDir(path.join(d, e.name)) && fs.existsSync(path.join(d, e.name, "SKILL.md"))) addSkill(path.join(d, e.name));
    }
  }
  return [...skills.values()];
}

// Commands and agents: each entry may be a folder of .md files or a single .md
// file (manifests can list either).
function scanMarkdownDir(paths, { recursive = true } = {}) {
  const items = new Map();
  const add = (file, prefix) => {
    const fm = frontmatter(readText(file));
    const base = path.basename(file).replace(/\.md$/, "");
    const name = fm.name || (prefix ? `${prefix}:${base}` : base);
    if (items.has(name)) return;
    items.set(name, {
      name,
      description: clip(fm.description || ""),
      needsMac: needsMac(fm.description) || undefined,
      argumentHint: fm["argument-hint"] || undefined,
    });
  };
  const walk = (dir, prefix) => {
    for (const e of listDir(dir)) {
      const p = path.join(dir, e.name);
      if (isDir(p)) {
        if (recursive) walk(p, prefix ? `${prefix}:${e.name}` : e.name);
      } else if (e.name.endsWith(".md") && !/^readme\.md$/i.test(e.name)) {
        add(p, prefix);
      }
    }
  };
  for (const p of paths) {
    if (isDir(p)) walk(p, "");
    else if (p.endsWith(".md") && fs.existsSync(p)) add(p, "");
  }
  return [...items.values()];
}

function describeMcp(name, cfg) {
  const c = cfg || {};
  const type = c.type || (c.url ? "http" : c.command ? "stdio" : "unknown");
  let where;
  if (c.url) {
    try {
      where = new URL(c.url).host;
    } catch {
      where = "remote";
    }
  } else if (c.command) {
    where = programName(c.command);
  }
  return { name, type, where };
}

// Only the program's name: a whole command line may sit in `command`, and its
// arguments can hold secrets (--api-key=...).
function programName(command) {
  const s = String(command).trim();
  let prog;
  if (fs.existsSync(s)) prog = s; // a bare path, possibly with spaces
  else if (/^["']/.test(s)) prog = s.slice(1).split(s[0])[0];
  else prog = s.split(/\s+/)[0];
  return path.basename(prog.replace(/\\/g, "/"));
}

// Server config (MCP or LSP): an object of servers, a {<key>: {...}} wrapper,
// a path to a JSON file holding either, or an array of those.
function serversFromConfig(v, root, key) {
  if (!v) return {};
  if (typeof v === "string") {
    return serversFromConfig(readJson(path.resolve(root, v.replace("${CLAUDE_PLUGIN_ROOT}", root))), root, key);
  }
  if (Array.isArray(v)) return Object.assign({}, ...v.map((x) => serversFromConfig(x, root, key)));
  if (typeof v !== "object") return {};
  return v[key] && typeof v[key] === "object" ? v[key] : v;
}

// ---------- settings ----------

const userSettings = readJson(path.join(CLAUDE_DIR, "settings.json")) || {};

// Project folders whose .claude/ applies: CWD and its parents up to the git
// root. Outside a git repo, only CWD. Never the home folder, whose .claude/ is
// the user config.
const projectRoots = [];
{
  const chain = [];
  for (let d = CWD; ; d = path.dirname(d)) {
    chain.push(d);
    if (path.dirname(d) === d) break;
  }
  const gitRootIndex = chain.findIndex((d) => fs.existsSync(path.join(d, ".git")));
  for (const d of gitRootIndex >= 0 ? chain.slice(0, gitRootIndex + 1) : [CWD]) {
    if (normPath(d) !== normPath(HOME) && normPath(d) !== normPath(path.dirname(CLAUDE_DIR))) projectRoots.push(d);
  }
}

// Lowest precedence first: outer folders before inner ones, and within a folder
// settings.json before settings.local.json, so the local file wins.
const projectSettings = [...projectRoots].reverse().flatMap((r) => [
  readJson(path.join(r, ".claude", "settings.json")),
  readJson(path.join(r, ".claude", "settings.local.json")),
]).filter(Boolean);

const enabledPlugins = Object.assign(
  {},
  userSettings.enabledPlugins || {},
  ...projectSettings.map((s) => s.enabledPlugins || {}),
);

// ---------- plugins ----------

function scanPlugin(id, entry, enabledPlugins) {
  const root = entry.installPath;
  const pluginName = id.split("@")[0];
  const manifest = readJson(path.join(root, ".claude-plugin", "plugin.json")) || {};
  const decl = entry.entryDeclarations || {};
  const name = manifest.name || pluginName;
  const rel = (p) => path.resolve(root, String(p).replace("${CLAUDE_PLUGIN_ROOT}", root));

  const skillDirs = [path.join(root, "skills"), ...asArray(manifest.skills).map(rel), ...asArray(decl.skills).map(rel)];
  const commandDirs = [path.join(root, "commands"), ...asArray(manifest.commands).map(rel), ...asArray(decl.commands).map(rel)];
  const agentDirs = [path.join(root, "agents"), ...asArray(manifest.agents).map(rel), ...asArray(decl.agents).map(rel)];

  const servers = (key, file) =>
    Object.assign(
      {},
      serversFromConfig(readJson(path.join(root, file)), root, key),
      serversFromConfig(manifest[key], root, key),
      serversFromConfig(decl[key], root, key),
    );
  const mcp = servers("mcpServers", ".mcp.json");
  const lsp = servers("lspServers", ".lsp.json");
  const hasHooks = Boolean(manifest.hooks || decl.hooks || fs.existsSync(path.join(root, "hooks", "hooks.json")));

  const readme = listDir(root)
    .filter((e) => /^readme(\.(md|markdown|txt))?$/i.test(e.name))
    .map((e) => ownFile(root, path.join(root, e.name)))
    .find(Boolean);
  const hooksFile =
    [typeof manifest.hooks === "string" && rel(manifest.hooks), path.join(root, "hooks", "hooks.json")]
      .filter(Boolean)
      .map((p) => ownFile(root, p))
      .find(Boolean) || (isObj(manifest.hooks) ? ownFile(root, path.join(root, ".claude-plugin", "plugin.json")) : undefined);
  const repo = manifest.repository;
  const state = enabledPlugins[id] === true ? "enabled" : enabledPlugins[id] === false ? "disabled" : "not enabled here";
  return {
    id,
    name,
    scope: entry.scope || "user",
    version: [manifest.version, entry.version].find((v) => v && v !== "unknown"),
    state,
    description: clip(manifest.description || ""),
    installPath: root,
    readme,
    hooksFile,
    homepage: webLink(manifest.homepage),
    repository: webLink(isObj(repo) ? repo.url : repo),
    skills: withInvoke(scanSkills(skillDirs), `/${name}:`),
    commands: withInvoke(scanMarkdownDir(commandDirs), `/${name}:`),
    agents: withInvoke(scanMarkdownDir(agentDirs, { recursive: false }), `${name}:`),
    mcpServers: Object.entries(mcp).map(([n, c]) => ({
      ...describeMcp(n, c),
      tools: `mcp__plugin_${toolPart(name)}_${toolPart(n)}__*`,
    })),
    lspServers: Object.entries(lsp).map(([n, c]) => ({
      name: n,
      languages: [...new Set(Object.values((c && c.extensionToLanguage) || {}))],
    })),
    hasHooks,
  };
}

const plugins = [];
for (const [id, entries] of installedPluginEntries(CLAUDE_DIR)) {
  const applicable = entries.filter((e) => e.installPath && isDir(e.installPath) && appliesIn(e, CWD));
  if (!applicable.length) continue;
  applicable.sort((a, b) => (a.projectPath ? 0 : 1) - (b.projectPath ? 0 : 1));
  plugins.push(scanPlugin(id, applicable[0], enabledPlugins));
}
plugins.sort((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name));

// ---------- standalone skills, commands, agents ----------

const standalone = (sub, scanner, roots) => [
  ...scanner([path.join(CLAUDE_DIR, sub)]).map((x) => ({ ...x, scope: "user" })),
  ...roots.flatMap((r) => scanner([path.join(r, ".claude", sub)]).map((x) => ({ ...x, scope: "project" }))),
];
const skills = withInvoke(standalone("skills", scanSkills, projectRoots), "/");
const commands = withInvoke(standalone("commands", scanMarkdownDir, projectRoots), "/");
const agents = standalone("agents", (d) => scanMarkdownDir(d, { recursive: false }), projectRoots);

// ---------- MCP servers from config ----------

const claudeJson = readJson(CLAUDE_JSON) || {};
const projectEntry =
  Object.entries(claudeJson.projects || {}).find(([p]) => normPath(p) === normPath(CWD))?.[1] || {};
const disabledMcp = new Set(projectEntry.disabledMcpServers || []);
const mcpServers = [];
for (const [n, c] of Object.entries(claudeJson.mcpServers || {})) mcpServers.push({ ...describeMcp(n, c), scope: "user" });
for (const [n, c] of Object.entries(projectEntry.mcpServers || {})) mcpServers.push({ ...describeMcp(n, c), scope: "local" });
const projectMcp = readJson(path.join(CWD, ".mcp.json"));
if (projectMcp) {
  const enabledJson = new Set([...(projectEntry.enabledMcpjsonServers || []), ...projectSettings.flatMap((s) => s.enabledMcpjsonServers || [])]);
  const disabledJson = new Set([...(projectEntry.disabledMcpjsonServers || []), ...projectSettings.flatMap((s) => s.disabledMcpjsonServers || [])]);
  const all = projectSettings.some((s) => s.enableAllProjectMcpServers);
  for (const [n, c] of Object.entries(projectMcp.mcpServers || {})) {
    const approved = !disabledJson.has(n) && (all || enabledJson.has(n));
    mcpServers.push({ ...describeMcp(n, c), scope: "project", ...(approved ? {} : { note: "not approved yet" }) });
  }
}
for (const s of mcpServers) {
  s.tools = `mcp__${toolPart(s.name)}__*`;
  if (disabledMcp.has(s.name)) s.note = "disabled in this project";
}

// ---------- project hints ----------

const hints = [];
const pkg = readJson(path.join(CWD, "package.json"));
if (pkg) {
  const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  const known = ["expo", "react-native", "next", "react", "vue", "svelte", "@angular/core", "express", "vite", "typescript", "@shopify/cli", "@sentry/node", "playwright", "@playwright/test"];
  hints.push(`package.json (${known.filter((k) => deps.includes(k)).join(", ") || "node"})`);
}
for (const [file, label] of [
  ["go.mod", "Go"], ["pyproject.toml", "Python"], ["requirements.txt", "Python"], ["Cargo.toml", "Rust"],
  ["Gemfile", "Ruby"], ["pom.xml", "Java"], ["build.gradle", "JVM"], ["composer.json", "PHP"],
  ["shopify.app.toml", "Shopify app"], ["app.json", "app.json (maybe Expo)"], ["Dockerfile", "Docker"],
  [".github/workflows", "GitHub Actions"], ["CLAUDE.md", "CLAUDE.md"], ["AGENTS.md", "AGENTS.md"],
]) {
  if (fs.existsSync(path.join(CWD, file))) hints.push(label);
}
if (fs.existsSync(path.join(CWD, ".git"))) hints.push("git repo");
// Empty apart from hidden files and boilerplate: likely a new project.
const meaningful = listDir(CWD).filter(
  (e) => !e.name.startsWith(".") && !/^(readme|license|licence|changelog)(\.[a-z]+)?$/i.test(e.name),
);
if (meaningful.length === 0) hints.push("folder is empty apart from boilerplate (new project?)");

const result = { cwd: CWD, platform: PLATFORM, project: [...new Set(hints)], plugins, skills, commands, agents, mcpServers };

// ---------- output ----------

// An MCP server's transport and its host or program name, e.g. "(http, api.example.com)".
const mcpTransport = (m) => `(${m.type}${m.where ? `, ${m.where}` : ""})`;

function renderText({ cwd, platform, project, plugins, skills, commands, agents, mcpServers }) {
  const out = [];
  const line = (s = "") => out.push(s);
  const item = (kind, x) => {
    const extra = [
      x.argumentHint && `args: ${x.argumentHint}`,
      x.modelInvocable === false && "manual only: the user must type it",
      x.userInvocable === false && "Claude-only: not in the / menu, ask for it in words",
      x.needsMac && `may need a Mac: this machine runs ${platform}`,
    ].filter(Boolean);
    // With --docs, names only: the docs skill reads one plugin's descriptions itself.
    const desc = DOCS ? "" : `: ${x.description || "(no description)"}`;
    line(`- ${kind} \`${x.invoke || x.name}\`${extra.length ? ` (${extra.join("; ")})` : ""}${desc}`);
  };

  line(`# Claude Code inventory for ${cwd}`);
  line(`Platform: ${platform}`);
  line(`Project signals: ${project.join(", ") || "none detected"}`);
  line();

  const byState = (s) => plugins.filter((p) => p.state === s);
  for (const [title, group] of [
    ["Enabled plugins", byState("enabled")],
    ["Installed but disabled plugins (enable with /plugin or `claude plugin enable <id>`)", [...byState("disabled"), ...byState("not enabled here")]],
  ]) {
    if (!group.length) continue;
    line(`## ${title}`);
    for (const p of group) {
      line();
      line(`### ${p.id} [${p.state}, ${p.scope}${p.version ? `, v${p.version}` : ""}]`);
      if (p.description) line(p.description);
      if (DOCS) {
        line(`- folder: ${p.installPath}`);
        line(`- readme: ${p.readme || "none in the install folder"}`);
        if (p.hooksFile) line(`- hooks file: ${p.hooksFile}`);
        if (p.homepage) line(`- homepage: ${p.homepage}`);
        if (p.repository) line(`- repo: ${p.repository}`);
      }
      p.skills.forEach((s) => item("skill", s));
      p.commands.forEach((c) => item("command", c));
      p.agents.forEach((a) => item("agent", a));
      p.mcpServers.forEach((m) => line(`- mcp \`${m.name}\` ${mcpTransport(m)}: tools \`${m.tools}\``));
      p.lspServers.forEach((l) => line(`- lsp \`${l.name}\`: code intelligence for ${l.languages.join(", ") || "some languages"}`));
      if (p.hasHooks) line(`- hooks: runs automatically on events once enabled`);
    }
    line();
  }

  if (DOCS) return out.join("\n") + "\n";
  for (const [kind, list] of [["skill", skills], ["command", commands], ["agent", agents]]) {
    if (!list.length) continue;
    line(`## Standalone ${kind}s`);
    list.forEach((x) => item(`${kind} (${x.scope})`, x));
    line();
  }
  if (mcpServers.length) {
    line("## MCP servers from config");
    mcpServers.forEach((m) =>
      line(`- mcp \`${m.name}\` [${m.scope}] ${mcpTransport(m)}${m.note ? ` — ${m.note}` : ""}: tools \`${m.tools}\``),
    );
    line();
  }
  line("Not on disk: claude.ai connectors (mcp__claude_ai_*), built-in skills and built-in agents. Take those from your own tool and skill lists.");
  return out.join("\n") + "\n";
}

if (DOCS && flag("--json")) {
  process.stdout.write(JSON.stringify({ cwd: CWD, platform: PLATFORM, plugins }, null, 2) + "\n");
} else {
  process.stdout.write(flag("--json") ? JSON.stringify(result, null, 2) + "\n" : renderText(result));
}
