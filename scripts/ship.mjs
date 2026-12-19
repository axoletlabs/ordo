#!/usr/bin/env node
/**
 * Ship a release from main.
 *
 *   pnpm ship preview [--ota]     next vX.Y.Z-preview.N, builds Ordo Preview
 *   pnpm ship stable              the line being previewed, builds Ordo
 *
 * Options:
 *   --version X   ship this version instead of the computed next one
 *   --notes FILE  release notes (default: drafted from commits, then opened
 *                 in $EDITOR when run from a terminal)
 *   --no-edit     ship the drafted notes as they are
 *   --ota         also publish a JS bundle to installs of this app whose
 *                 native layer matches; skip it for big releases
 *   --skip-deploy / --skip-website   leave that step out
 *   --yes         no confirmation prompt
 *   --dry-run     print the plan and stop
 *
 * Steps: check main is clean and current, bump the version, commit, tag with
 * the notes, push main and the tag together, wait for CI to build, verify and
 * publish the GitHub release, then run the machine-local deploy and website
 * commands from scripts/ship.local.json (never committed).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const policy = require("./release-policy.js");
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const APP_CONFIG = path.join(ROOT, "apps/mobile/app.config.js");
const LOCAL_CONFIG = path.join(ROOT, "scripts/ship.local.json");

const [channel, ...rest] = process.argv.slice(2);
const flags = new Set(rest.filter((arg) => arg.startsWith("--")));
const option = (name) => {
  const index = rest.indexOf(name);
  return index >= 0 ? rest[index + 1] : undefined;
};
const ota = flags.has("--ota");
const dryRun = flags.has("--dry-run");
const yes = flags.has("--yes");

const say = (...parts) => console.log(...parts);
const fail = (message) => {
  console.error(`\n${message}\n`);
  process.exit(1);
};

/** Run a command, returning trimmed stdout; throw with stderr on failure. */
function run(command, args, { cwd = ROOT, env } = {}) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", env: env ? { ...process.env, ...env } : process.env });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed:\n${result.stderr || result.stdout}`);
  }
  return result.stdout.trim();
}

/** Run a command interactively (CI progress, editor, deploy output). */
function live(command, args, { cwd = ROOT, env } = {}) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit", env: env ? { ...process.env, ...env } : process.env });
  return result.status === 0;
}

if (channel !== "preview" && channel !== "stable") {
  fail("Usage: pnpm ship <preview|stable> [--ota] [--version X] [--notes FILE] [--no-edit] [--yes] [--dry-run]");
}

// --- Checks ----------------------------------------------------------------------
say(`\nChecking main...`);
if (run("git", ["branch", "--show-current"]) !== "main") fail("Ship from main. You are on another branch.");
run("git", ["fetch", "origin", "--tags", "--prune"]);
// Only the version file is committed, so only it has to be clean. This
// checkout often carries other in-progress work; it does not ship.
if (run("git", ["diff", "--cached", "--name-only"])) fail("Staged changes exist. Commit or unstage them first.");
const dirty = run("git", ["status", "--porcelain"]);
if (dirty) say(`  (${dirty.split("\n").length} uncommitted paths elsewhere are left alone; they do not ship)`);
if (run("git", ["status", "--porcelain", "--", "apps/mobile/app.config.js"])) fail("apps/mobile/app.config.js has uncommitted changes. Commit or revert them first.");
const divergence = run("git", ["rev-list", "--left-right", "--count", "main...origin/main"]).split(/\s+/);
if (divergence[1] !== "0") fail("main is behind origin. Pull first.");
if (divergence[0] !== "0") fail("main has unpushed commits. Push first.");
run("gh", ["auth", "status"], { env: { GH_PROMPT_DISABLED: "1" } });

const appConfig = fs.readFileSync(APP_CONFIG, "utf8");
const currentVersion = appConfig.match(/^const version = "([^"]+)";$/m)?.[1];
if (!currentVersion) fail(`Could not read the version from ${APP_CONFIG}`);
const tags = run("git", ["tag", "--list"]).split("\n").filter(Boolean);

let version = option("--version");
if (!version) {
  version = channel === "preview" ? policy.nextPreviewVersion(currentVersion, tags) : policy.stableVersionFor(currentVersion, tags);
  if (!version) {
    fail(
      channel === "preview"
        ? `main is at ${currentVersion}, which has not shipped as stable. Ship it (pnpm ship stable) or pass --version.`
        : `${currentVersion} already shipped as stable. Pass --version for the next stable version.`,
    );
  }
}
const classified = policy.classifyReleaseVersion(version);
if (!classified || classified.version !== version) fail(`'${version}' is not X.Y.Z or X.Y.Z-preview.N`);
if (policy.easUpdatesChannel(version) !== channel) fail(`'${version}' is not a ${channel} version.`);
const tag = `v${version}`;
if (tags.includes(tag)) fail(`Tag ${tag} already exists.`);
const versionCode = policy.androidBuildNumber(version, tags);
if (versionCode == null) fail(`Cannot determine the Android build number for ${version} from the tag history.`);
const title = policy.releaseTitle(version);

// --- Notes ------------------------------------------------------------------------
const previousTag = tags
  .map((name) => ({ name, c: policy.classifyReleaseVersion(name) }))
  .filter(({ c }) => c && policy.easUpdatesChannel(c.version) === channel && policy.compareVersions(c.version, version) < 0)
  .sort((a, b) => policy.compareVersions(b.c.version, a.c.version))[0]?.name;
const commits = previousTag
  ? run("git", ["log", "--format=%s", `${previousTag}..HEAD`]).split("\n").filter(Boolean)
  : [];
if (commits.length === 0 && !option("--notes")) fail(`Nothing on main since ${previousTag ?? "the beginning"}. Nothing to ship.`);

const GROUPS = [
  ["Fixes", ["fix"]],
  ["New", ["feat"]],
  ["Improvements", ["perf", "refactor"]],
  ["Under the hood", ["ci", "build", "chore", "docs", "test"]],
];
function draftNotes(subjects) {
  const buckets = new Map(GROUPS.map(([name]) => [name, []]));
  buckets.set("Changes", []);
  for (const subject of subjects) {
    if (/^(release|merge)\b/i.test(subject)) continue;
    const match = subject.match(/^([a-z]+)(?:\(([^)]+)\))?!?:\s*(.+)$/);
    if (!match) {
      buckets.get("Changes").push(subject);
      continue;
    }
    const [, type, scope, text] = match;
    const group = GROUPS.find(([, types]) => types.includes(type));
    (group ? buckets.get(group[0]) : buckets.get("Changes")).push(scope ? `${scope}: ${text}` : text);
  }
  const order = ["Fixes", "New", "Improvements", "Changes", "Under the hood"];
  return order
    .filter((name) => buckets.get(name).length)
    .map((name) => `### ${name}\n${buckets.get(name).map((line) => `- ${line}`).join("\n")}`)
    .join("\n\n");
}

let notes = option("--notes") ? fs.readFileSync(option("--notes"), "utf8").trim() : draftNotes(commits);
const editor = process.env.EDITOR || process.env.VISUAL;
if (!option("--notes") && !flags.has("--no-edit") && process.stdin.isTTY && editor && !dryRun) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ordo-notes-")), "notes.md");
  fs.writeFileSync(file, `${notes}\n`);
  if (!live(editor, [file])) fail("Editor exited with an error; nothing was shipped.");
  notes = fs.readFileSync(file, "utf8").trim();
  if (!notes) fail("Notes are empty; nothing was shipped.");
}
if (!notes) notes = `${title}.`;

// --- Plan ------------------------------------------------------------------------
const local = fs.existsSync(LOCAL_CONFIG) ? JSON.parse(fs.readFileSync(LOCAL_CONFIG, "utf8")) : {};
const deployCommand = local.deploy?.[channel];
const websiteCommand = local.website;
const app = policy.APP_VARIANTS[channel];

say(`
Ship ${app.name} ${version}
  Tag          ${tag}  (Android code ${versionCode})
  Release      ${channel === "preview" ? "pre-release" : "stable"} "${title}"
  Since        ${previousTag ?? "nothing yet"}: ${commits.length} commits
  OTA          ${ota ? "yes, also pushed to matching installs" : "no, APK only"}
  Deploy       ${flags.has("--skip-deploy") ? "skipped" : deployCommand ? `${channel} backend` : "not configured (scripts/ship.local.json)"}
  Website      ${flags.has("--skip-website") ? "skipped" : websiteCommand ? "yes" : "not configured"}

${notes}
`);
if (dryRun) process.exit(0);
if (!yes) {
  process.stdout.write(
    channel === "stable"
      ? `\nThis builds ${title} and deploys it to production. Ship? [y/N] `
      : `\nShip? [y/N] `,
  );
  const answer = spawnSync("/bin/sh", ["-c", "read -r line && printf %s \"$line\""], { stdio: ["inherit", "pipe", "inherit"] });
  if (!/^y(es)?$/i.test(answer.stdout.toString().trim())) fail("Stopped. Nothing was changed.");
}

// --- Commit, tag, push ------------------------------------------------------------
const alreadyAtVersion = currentVersion === version;
if (alreadyAtVersion) {
  say(`\nmain already carries ${version}; tagging HEAD.`);
} else {
  say("\nCommitting the version and tagging...");
  const bumped = appConfig.replace(/^const version = "[^"]+";$/m, `const version = "${version}";`);
  if (bumped === appConfig) fail("Version line not found; nothing was changed.");
  fs.writeFileSync(APP_CONFIG, bumped);
  run("git", ["add", "apps/mobile/app.config.js"]);
  run("git", ["commit", "-m", `release: ${version}`]);
}
const messageFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ordo-tag-")), "message");
fs.writeFileSync(messageFile, `${version}\n\n${notes}\n${ota ? "\n<!-- ota -->\n" : ""}`);
// --cleanup=whitespace keeps "#" lines: release notes use markdown headings.
run("git", ["tag", "-a", "--cleanup=whitespace", tag, "-F", messageFile]);
run("git", ["push", "--atomic", "origin", "main", tag]);
say(`Pushed main and ${tag}.`);

// --- Wait for CI ------------------------------------------------------------------
say("\nWaiting for CI to build, verify and publish (about 25 minutes)...");
const headSha = run("git", ["rev-parse", "HEAD"]);
const repoName = run("gh", ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]);
const deadline = Date.now() + 180_000;
let runId = null;
while (!runId) {
  if (Date.now() > deadline) fail(`No CI run appeared for ${tag}. Check https://github.com/${repoName}/actions.`);
  // Match the commit too: a re-shipped tag name has older runs under it.
  runId = run("gh", ["run", "list", "--workflow", "CI", "--event", "push", "--json", "databaseId,headBranch,headSha", "--jq", `.[] | select(.headBranch == "${tag}" and .headSha == "${headSha}") | .databaseId`]).split("\n")[0] || null;
  if (!runId) spawnSync("/bin/sleep", ["5"]);
}
const runUrl = `https://github.com/${repoName}/actions/runs/${runId}`;
say(`Run ${runUrl}`);
if (!live("gh", ["run", "watch", runId, "--exit-status", "--interval", "20"])) {
  fail(
    `CI failed; nothing was published. Fix and re-run the failed jobs:\n  gh run rerun ${runId} --failed\n` +
      `or drop this attempt:\n  git push --delete origin ${tag} && git tag -d ${tag}`,
  );
}
const assetCount = Number(run("gh", ["release", "view", tag, "--json", "assets", "--jq", ".assets | length"]));
if (assetCount < 7) fail(`Release ${tag} has ${assetCount} assets, expected the 5 APKs and the server archive.`);
say(`Published ${tag} with ${assetCount} assets.`);

// --- Deploy and website ------------------------------------------------------------
if (!flags.has("--skip-deploy")) {
  if (deployCommand) {
    say(`\nDeploying ${app.name} ${version} to the ${channel} backend...`);
    if (!live("/bin/sh", ["-c", `${deployCommand} "${tag}"`])) fail(`Deploy failed after ${tag} was published. Finish it by hand: ${deployCommand} ${tag}`);
    say("Deployed.");
  } else {
    say(`\nNo deploy command for ${channel} in scripts/ship.local.json; deploy by hand.`);
  }
}
if (!flags.has("--skip-website")) {
  if (websiteCommand) {
    say("\nUpdating the website...");
    if (!live("/bin/sh", ["-c", `${websiteCommand} "${tag}"`])) fail(`The website update failed after ${tag} was published. Finish it by hand: ${websiteCommand} ${tag}`);
    say("Website updated.");
  } else {
    say("\nNo website command in scripts/ship.local.json; update the site by hand.");
  }
}

say(`
${title} is live.
  Release  https://github.com/${repoName}/releases/tag/${tag}
  OTA      ${ota ? "published to matching installs" : "not published (APK only)"}
`);
