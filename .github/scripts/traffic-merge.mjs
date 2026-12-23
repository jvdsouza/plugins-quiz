#!/usr/bin/env node
// Merges a week's traffic, repo stats and quiz feedback into CSV files and a
// summary README on the `traffic` branch. Used by .github/workflows/traffic.yml.
// Reads only local JSON files the workflow fetched; it contacts nothing.
//
// Usage: node traffic-merge.mjs <raw-json-dir> <data-dir>

import fs from "node:fs";
import path from "node:path";

const [rawDir, dataDir] = process.argv.slice(2);
if (!rawDir || !dataDir) {
  console.error("usage: traffic-merge.mjs <raw-json-dir> <data-dir>");
  process.exit(2);
}
const today = new Date().toISOString().slice(0, 10);

// The domains in skills/quiz/SKILL.md's Step 1 table, as feedback.mjs sends them.
const GOALS = [
  "Build an app or feature",
  "Design and UI",
  "Understand a codebase",
  "Review, debug and secure",
  "Ship: git, PRs, CI, releases",
  "Automate and run hands-off",
  "Notes, research and knowledge",
  "Writing, docs and slides",
  "Business and product",
  "Data, finance and APIs",
  "Set up Claude Code itself",
  "Specialist work",
  "Other",
];
const SAFE_TOOL = /^\/?[A-Za-z0-9][A-Za-z0-9._:@-]{0,79}$/;

const raw = (name) => JSON.parse(fs.readFileSync(path.join(rawDir, `${name}.json`), "utf8"));

// ---------- CSV ----------

// Feedback is text anyone can write, so cells are one line, short, and can't
// start a spreadsheet formula.
const cell = (v) => {
  let s = String(v ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 300);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const parseCsv = (text) => {
  const rows = [];
  let row = [];
  let s = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') (s += '"'), i++;
      else if (c === '"') q = false;
      else s += c;
    } else if (c === '"') q = true;
    else if (c === ",") row.push(s), (s = "");
    else if (c === "\n") row.push(s), rows.push(row), (row = []), (s = "");
    else if (c !== "\r") s += c;
  }
  if (s || row.length) row.push(s), rows.push(row);
  return rows;
};
const readCsv = (file) => {
  const p = path.join(dataDir, file);
  if (!fs.existsSync(p)) return [];
  return parseCsv(fs.readFileSync(p, "utf8")).slice(1);
};
const writeCsv = (file, header, rows) =>
  fs.writeFileSync(path.join(dataDir, file), [header, ...rows].map((r) => r.map(cell).join(",")).join("\n") + "\n");

// Daily series: keep every day seen, and let the newest fetch win (today's
// count is partial until tomorrow's run).
function mergeDaily(file, header, entries) {
  const byDate = new Map(readCsv(file).map((r) => [r[0], r]));
  for (const e of entries || []) byDate.set(String(e.timestamp).slice(0, 10), [String(e.timestamp).slice(0, 10), e.count, e.uniques]);
  const rows = [...byDate.values()].sort((a, b) => a[0].localeCompare(b[0]));
  writeCsv(file, header, rows);
  return rows;
}

// Snapshots: one block of rows per run, replacing a block saved the same day.
function mergeSnapshot(file, header, rows) {
  const kept = readCsv(file).filter((r) => r[0] !== today);
  const all = [...kept, ...rows.map((r) => [today, ...r])];
  writeCsv(file, header, all);
  return all;
}

// ---------- feedback issues ----------

// Issue forms render each field as "### <label>" followed by the answer.
function formFields(body) {
  const out = {};
  const parts = String(body || "").split(/^###\s+/m).slice(1);
  for (const part of parts) {
    const [label, ...rest] = part.split("\n");
    const value = rest.join("\n").trim();
    out[label.trim()] = value === "_No response_" ? "" : value;
  }
  return out;
}

const issues = raw("feedback").flat().filter((i) => i && !i.pull_request);
const feedback = issues
  .map((i) => {
    const f = formFields(i.body);
    return {
      number: i.number,
      opened: String(i.created_at).slice(0, 10),
      goal: f["Goal area"] || "",
      picks: f["Tools you chose"] || "",
      fit: f["Did the recommendations fit?"] || "",
      sources: f["Where it looked"] || "",
      platform: f["Platform"] || "",
    };
  })
  .sort((a, b) => a.number - b.number);
writeCsv(
  "feedback.csv",
  ["issue", "opened", "goal_area", "tools_chosen", "fit", "where_it_looked", "platform"],
  feedback.map((f) => [f.number, f.opened, f.goal, f.picks, f.fit, f.sources, f.platform]),
);

// Count only known goal areas and plain tool names, so the summary never
// repeats free text someone typed into an issue.
const tally = (lists) => {
  const m = new Map();
  for (const xs of lists) for (const x of new Set(xs)) m.set(x, (m.get(x) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
const goalCounts = tally(
  feedback.map((f) =>
    f.goal
      .split(";")
      .map((g) => g.trim().toLowerCase())
      .filter(Boolean)
      .map((g) => GOALS.find((d) => d.toLowerCase() === g) || "Other"),
  ),
);
const pickCounts = tally(feedback.map((f) => f.picks.split(",").map((p) => p.trim()).filter((p) => SAFE_TOOL.test(p))));
const fitCounts = tally(feedback.map((f) => [["Yes", "Partly", "No"].includes(f.fit) ? f.fit : "Not answered"]));

// ---------- traffic and repo ----------

const views = mergeDaily("views.csv", ["date", "views", "unique_visitors"], raw("views").views);
const clones = mergeDaily("clones.csv", ["date", "clones", "unique_cloners"], raw("clones").clones);
const referrers = raw("referrers");
const paths = raw("paths");
mergeSnapshot("referrers.csv", ["saved_on", "referrer", "views_14d", "unique_visitors_14d"], referrers.map((r) => [r.referrer, r.count, r.uniques]));
mergeSnapshot("paths.csv", ["saved_on", "path", "views_14d", "unique_visitors_14d"], paths.map((p) => [p.path, p.count, p.uniques]));
const repo = raw("repo");
mergeSnapshot("repo.csv", ["saved_on", "stars", "forks", "watchers", "open_issues"], [
  [repo.stargazers_count, repo.forks_count, repo.subscribers_count, repo.open_issues_count],
]);

// ---------- summary ----------

const sum = (rows, i) => rows.reduce((n, r) => n + (Number(r[i]) || 0), 0);
const lastDays = (rows, n) => rows.filter((r) => r[0] > new Date(Date.now() - n * 864e5).toISOString().slice(0, 10));
const md = (s) => String(s).replace(/[|\\`*_<>[\]]/g, (c) => `\\${c}`);
const table = (head, rows) => (rows.length ? [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.map(md).join(" | ")} |`)].join("\n") : "None yet.");

const readme = `# plugins-quiz traffic

Saved ${today} by the "Save traffic" workflow. GitHub keeps traffic for only
14 days; this branch keeps it for good.

## Visits

| | Last 7 days | Last 28 days | All saved |
| --- | --- | --- | --- |
| Views (unique) | ${sum(lastDays(views, 7), 1)} (${sum(lastDays(views, 7), 2)}) | ${sum(lastDays(views, 28), 1)} (${sum(lastDays(views, 28), 2)}) | ${sum(views, 1)} |
| Clones (unique) | ${sum(lastDays(clones, 7), 1)} (${sum(lastDays(clones, 7), 2)}) | ${sum(lastDays(clones, 28), 1)} (${sum(lastDays(clones, 28), 2)}) | ${sum(clones, 1)} |

Stars ${repo.stargazers_count}, forks ${repo.forks_count}, watchers ${repo.subscribers_count}.

Unique counts are per day, so a person who visits on two days counts twice.

## Where visitors came from (last 14 days)

${table(["Site", "Views", "Unique"], referrers.map((r) => [r.referrer, r.count, r.uniques]))}

## Quiz feedback (${feedback.length} issue${feedback.length === 1 ? "" : "s"})

Goal areas people came with:

${table(["Goal area", "Issues"], goalCounts)}

Tools they chose:

${table(["Tool", "Issues"], pickCounts.slice(0, 20))}

Did the recommendations fit?

${table(["Answer", "Issues"], fitCounts)}

Files: views.csv, clones.csv, referrers.csv, paths.csv, repo.csv, feedback.csv.
`;
fs.writeFileSync(path.join(dataDir, "README.md"), readme);
console.log(`Saved: ${views.length} days of views, ${clones.length} of clones, ${feedback.length} feedback issues.`);
