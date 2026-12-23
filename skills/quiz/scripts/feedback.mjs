#!/usr/bin/env node
// Builds a link to a pre-filled feedback issue on the plugin's GitHub repo.
// It only prints a URL: nothing is sent anywhere. The user opens the link,
// sees every field, edits or deletes anything, and submits it or not.
//
// Usage:
//   node feedback.mjs --goal "<domain>" [--goal ...] [--picks "a, b"] [--sources "installed, anthropic, web, links"]
//
// Only fixed values go in the link: goal areas from the list below (anything
// else becomes "Other"), tool names made of plain characters, the source
// choices and the platform. Never the user's own words.

const REPO = "https://github.com/jvdsouza/plugins-quiz";
const TEMPLATE = "quiz-feedback.yml";

// The domains in SKILL.md's Step 1 table.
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
];
const SOURCES = { installed: "Installed only", anthropic: "Anthropic's catalog", web: "The web", links: "Pasted links" };
const PLATFORMS = { win32: "Windows", darwin: "macOS", linux: "Linux" };
const SAFE_TOOL = /^\/?[A-Za-z0-9][A-Za-z0-9._:@-]{0,79}$/;
const MAX_PICKS = 12;

const argv = process.argv.slice(2);
const opts = { "--goal": [], "--picks": [], "--sources": [] };
for (let i = 0; i < argv.length; i++) {
  if (argv[i] in opts && i + 1 < argv.length) opts[argv[i]].push(argv[++i]);
  else {
    console.error(`unknown argument: ${argv[i]}`);
    process.exitCode = 2;
  }
}
if (process.exitCode) process.exit();

const list = (values) => values.flatMap((v) => String(v).split(",")).map((v) => v.trim()).filter(Boolean);
const unique = (xs) => [...new Set(xs)];
const norm = (s) => s.toLowerCase().replace(/[^a-z]+/g, " ").trim();

const goals = unique(opts["--goal"].map((g) => GOALS.find((d) => norm(d) === norm(g)) || "Other"));
const picks = list(opts["--picks"]);
const valid = unique(picks.filter((p) => SAFE_TOOL.test(p)));
const kept = valid.slice(0, MAX_PICKS);
const dropped = picks.filter((p) => !SAFE_TOOL.test(p)).length;
const sources = unique(list(opts["--sources"]).map((s) => SOURCES[s.toLowerCase()]).filter(Boolean));
const platform = PLATFORMS[process.platform] || "Other";

const fields = {
  template: TEMPLATE,
  title: `Quiz feedback: ${goals.join("; ") || "no goal given"}`,
  goal: goals.join("; "),
  picks: kept.join(", "),
  sources: sources.join(", "),
  platform,
};
const query = Object.entries(fields)
  .filter(([, v]) => v)
  .map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`)
  .join("&");

console.log(`${REPO}/issues/new?${query}`);
console.log(`Fills in: goal area "${fields.goal || "none"}", tools "${fields.picks || "none"}", sources "${fields.sources || "none"}", platform "${platform}".`);
if (dropped) console.log(`Left out ${dropped} tool name(s) with unusual characters.`);
if (valid.length > MAX_PICKS) console.log(`Kept the first ${MAX_PICKS} tools.`);
