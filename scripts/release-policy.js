"use strict";

// One policy for CI, the Expo config, the app updater and the ship command.
// main is the only branch. A release is a tag on main: vX.Y.Z (stable) or
// vX.Y.Z-preview.N (preview). Both apps ship from the same source.
const NUMBER = "(?:0|[1-9][0-9]*)";
const RELEASE_VERSION_RE = new RegExp(
  `^v?(${NUMBER}\\.${NUMBER}\\.${NUMBER})(?:-(preview)(?:\\.(${NUMBER}))?)?(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?$`,
);

// Fixed native identities. Never choose an app's update stream from a preference
// or from an OTA manifest: it belongs to the installed binary. The package
// names are the apps' identity on phones and must never change.
const APP_VARIANTS = {
  stable: { name: "Ordo", package: "com.axolet.ordo", channel: "stable", apkPrefix: "ordo" },
  preview: { name: "Ordo Preview", package: "com.axolet.ordo.preview", channel: "preview", apkPrefix: "ordo-preview" },
};

function appVariantForPackage(packageName) {
  return Object.keys(APP_VARIANTS).find((variant) => APP_VARIANTS[variant].package === packageName) ?? null;
}

function releaseMatchesVariant(release, variant) {
  const classified = classifyReleaseVersion(release.version);
  if (!classified) return false;
  return variant === "preview"
    ? classified.channel === "preview" && !!release.prerelease
    : variant === "stable" && classified.kind === "stable" && !release.prerelease;
}

function classifyReleaseVersion(value) {
  if (typeof value !== "string") return null;
  const match = value.trim().match(RELEASE_VERSION_RE);
  if (!match) return null;
  if (![...match[1].split("."), ...(match[3] ? [match[3]] : [])].every((part) => Number.isSafeInteger(Number(part)))) return null;
  const channel = match[2] ?? null;
  return {
    version: match[1] + (channel ? `-${channel}${match[3] != null ? `.${match[3]}` : ""}` : ""),
    kind: channel ? "prerelease" : "stable",
    channel,
    number: match[3] != null ? Number(match[3]) : null,
  };
}

function parseVersion(value) {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^v?(\d+(?:\.\d+)*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/);
  if (!match) return null;
  const core = match[1].split(".").map(Number);
  if (!core.every(Number.isSafeInteger)) return null;
  return { core, prerelease: match[2]?.split(".") ?? [] };
}

function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a || !b) return 0;
  for (let i = 0; i < Math.max(a.core.length, b.core.length); i += 1) {
    const difference = (a.core[i] ?? 0) - (b.core[i] ?? 0);
    if (difference) return Math.sign(difference);
  }
  if (!a.prerelease.length && b.prerelease.length) return 1;
  if (a.prerelease.length && !b.prerelease.length) return -1;
  for (let i = 0; i < Math.max(a.prerelease.length, b.prerelease.length); i += 1) {
    const x = a.prerelease[i];
    const y = b.prerelease[i];
    if (x == null) return -1;
    if (y == null) return 1;
    if (x === y) continue;
    const xn = /^\d+$/.test(x);
    const yn = /^\d+$/.test(y);
    if (xn && yn) return x.length === y.length ? (x < y ? -1 : 1) : Math.sign(x.length - y.length);
    if (xn !== yn) return xn ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

function isNewerVersion(candidate, current) {
  return compareVersions(candidate, current) > 0;
}

// Android refuses to replace an installed versionCode with a lower one, so
// Preview build numbers must never fall backwards, even across release lines:
// each line starts after every preview code earlier lines shipped. The first
// two lines are pinned; later lines derive their base from the tag history
// (the release policy test holds this against real tags).
const PREVIEW_CODE_BASES = { "0.1": 0, "0.2": 0, "0.3": 2, "0.4": 8 };

function releaseLineOf(value) {
  const classified = typeof value === "string" ? classifyReleaseVersion(value) : value;
  return classified ? classified.version.split("-")[0].split(".").slice(0, 2).join(".") : null;
}

function previewCodeBase(line, tags) {
  if (Object.hasOwn(PREVIEW_CODE_BASES, line)) return PREVIEW_CODE_BASES[line];
  if (!Array.isArray(tags)) return null;
  let highest = null;
  for (const tag of tags) {
    const classified = classifyReleaseVersion(tag);
    if (!classified || classified.channel !== "preview") continue;
    const earlier = releaseLineOf(classified);
    if (compareVersions(earlier, line) >= 0 || !Object.hasOwn(PREVIEW_CODE_BASES, earlier)) continue;
    highest = Math.max(highest ?? 0, PREVIEW_CODE_BASES[earlier] + (classified.number ?? 0));
  }
  return highest == null ? null : highest + 1;
}

/** Stable/Preview Android versionCode. Both need the complete tag history. */
function androidBuildNumber(value, tags) {
  const classified = typeof value === "string" ? classifyReleaseVersion(value) : value;
  if (!classified || !Array.isArray(tags)) return null;
  if (classified.kind === "stable") {
    const versions = [...new Set(tags.map(classifyReleaseVersion)
      .filter((tag) => tag?.kind === "stable").map((tag) => tag.version))];
    // A shallow or incomplete checkout must not silently reuse a build number.
    if (!versions.includes("0.1.0") || !versions.includes("0.2.0")) return null;
    versions.sort(compareVersions);
    const index = versions.indexOf(classified.version);
    if (index >= 0) return index + 1;
    // A newly published stable version must follow the current stable line;
    // inserting one before an existing tag would change its build number.
    if (compareVersions(classified.version, versions[versions.length - 1]) <= 0) return null;
    return versions.length + 1;
  }
  if (classified.channel !== "preview") return null;
  const base = previewCodeBase(releaseLineOf(classified), tags);
  return base == null ? null : base + (classified.number ?? 0);
}

function easUpdatesChannel(version) {
  const classified = classifyReleaseVersion(version);
  return classified ? (classified.kind === "stable" ? "stable" : "preview") : null;
}

/** The app a version ships as: the version alone decides. */
function resolveUpdatesChannel(version) {
  return easUpdatesChannel(version);
}

function validateReleaseTag(tag, version, prerelease) {
  if (tag !== `v${version}`) return `Release tag '${tag}' does not match app version 'v${version}'`;
  const classified = classifyReleaseVersion(version);
  if (!classified || classified.version !== version) return `App version '${version}' must be X.Y.Z or X.Y.Z-preview[.N]`;
  if (prerelease && classified.kind !== "prerelease") return `Preview releases must use a preview version (got '${version}')`;
  if (!prerelease && classified.kind !== "stable") return `Stable releases must use a plain X.Y.Z version (got '${version}')`;
  return null;
}

function isEarlyRelease(release) {
  return !!release.prerelease || classifyReleaseVersion(release.version)?.kind === "prerelease";
}

function compareReleaseCandidates(left, right) {
  const byVersion = compareVersions(left.version, right.version);
  if (byVersion) return byVersion;
  if (isEarlyRelease(left) !== isEarlyRelease(right)) return isEarlyRelease(left) ? -1 : 1;
  return (Date.parse(left.publishedAt) || 0) - (Date.parse(right.publishedAt) || 0);
}

function selectNativeUpdate(releases, current, variant) {
  let best = null;
  for (const release of releases) {
    if (!releaseMatchesVariant(release, variant)) continue;
    if (!isNewerVersion(release.version, current)) continue;
    if (!best || compareReleaseCandidates(release, best) > 0) best = release;
  }
  return best;
}

/** GitHub release title for a version. */
function releaseTitle(version) {
  const classified = classifyReleaseVersion(version);
  if (!classified) return null;
  return classified.channel === "preview"
    ? `Ordo ${classified.version.split("-")[0]} Preview ${classified.number ?? 0}`
    : `Ordo ${classified.version}`;
}

/**
 * The next preview version to ship from main. A prepared version that was
 * never tagged ships as is; otherwise the preview number moves up, and a
 * main that already ships a stable version opens the next line's first preview.
 */
function nextPreviewVersion(version, tags) {
  const classified = classifyReleaseVersion(version);
  if (!classified) return null;
  const tagged = new Set(tags);
  const [major, minor, patch] = classified.version.split("-")[0].split(".").map(Number);
  if (classified.channel === "preview") {
    if (!tagged.has(`v${classified.version}`)) return classified.version;
    return `${major}.${minor}.${patch}-preview.${(classified.number ?? 0) + 1}`;
  }
  if (tagged.has(`v${classified.version}`)) return `${major}.${minor + 1}.0-preview.1`;
  return null;
}

/** The stable version that ships from main: the line being previewed. */
function stableVersionFor(version, tags) {
  const classified = classifyReleaseVersion(version);
  if (!classified) return null;
  const stable = classified.version.split("-")[0];
  return new Set(tags).has(`v${stable}`) ? null : stable;
}

module.exports = {
  APP_VARIANTS, appVariantForPackage, releaseMatchesVariant,
  classifyReleaseVersion, parseVersion, compareVersions, isNewerVersion,
  PREVIEW_CODE_BASES, releaseLineOf, androidBuildNumber,
  easUpdatesChannel, resolveUpdatesChannel,
  validateReleaseTag, isEarlyRelease,
  compareReleaseCandidates, selectNativeUpdate,
  releaseTitle, nextPreviewVersion, stableVersionFor,
};
