"use strict";

const assert = require("node:assert/strict");
const {
  androidBuildNumber, nextPreviewVersion, stableVersionFor, releaseTitle, resolveUpdatesChannel,
  validateReleaseTag, APP_VARIANTS,
} = require("./release-policy");

const tags = ["v0.3.0-preview.6", "v0.2.0", "v0.1.0", "v0.3.0"];
assert.equal(androidBuildNumber("0.1.0", tags), 1);
assert.equal(androidBuildNumber("0.2.0", tags), 2);
assert.equal(androidBuildNumber("0.3.0", tags), 3);
assert.equal(androidBuildNumber("0.3.1", tags), 4);
assert.equal(androidBuildNumber("0.4.0", [...tags, "v0.3.1"]), 5);
assert.equal(androidBuildNumber("0.2.1", tags), null);
assert.equal(androidBuildNumber("0.3.0", ["v0.2.0"]), null);
assert.equal(androidBuildNumber("0.3.0", null), null);
assert.equal(androidBuildNumber("0.3.0-preview.6", tags), 8);
assert.equal(androidBuildNumber("0.2.0-preview.2", tags), 2);
assert.equal(androidBuildNumber("0.4.0-preview.1", tags), 9);

// A new line starts after every preview code earlier lines shipped, so a
// phone on the last 0.4 preview can install the first 0.5 preview in place.
const history = [...tags, "v0.3.1", "v0.4.0-preview.5"];
assert.equal(androidBuildNumber("0.4.0-preview.5", history), 13);
assert.equal(androidBuildNumber("0.5.0-preview.1", history), 15, "0.5 opens after the last 0.4 code");
assert.equal(androidBuildNumber("0.5.0-preview.1", ["v0.4.0-preview.2", ...tags]), 12, "an incomplete history gives a lower base, so ship always fetches every tag");

// Two apps, named for people, each tied to its own package.
assert.deepEqual(Object.keys(APP_VARIANTS), ["stable", "preview"]);
assert.equal(APP_VARIANTS.stable.name, "Ordo");
assert.equal(APP_VARIANTS.preview.name, "Ordo Preview");

// The version alone picks the app and the title.
assert.equal(resolveUpdatesChannel("0.4.0-preview.6"), "preview");
assert.equal(resolveUpdatesChannel("0.4.0"), "stable");
assert.equal(releaseTitle("0.4.0-preview.6"), "Ordo 0.4.0 Preview 6");
assert.equal(releaseTitle("0.4.0"), "Ordo 0.4.0");
assert.equal(validateReleaseTag("v0.4.0-preview.6", "0.4.0-preview.6", true), null);
assert.equal(validateReleaseTag("v0.4.0", "0.4.0", false), null);
assert.match(validateReleaseTag("v0.4.0", "0.4.0", true), /preview/);

// The ship command's version arithmetic.
assert.equal(nextPreviewVersion("0.4.0-preview.5", history), "0.4.0-preview.6", "a shipped preview moves up");
assert.equal(nextPreviewVersion("0.4.0-preview.6", history), "0.4.0-preview.6", "a prepared but untagged preview ships as is");
assert.equal(nextPreviewVersion("0.4.0", [...history, "v0.4.0"]), "0.5.0-preview.1", "a shipped stable opens the next line");
assert.equal(nextPreviewVersion("0.4.0", history), null, "an unshipped stable must ship before the next line opens");
assert.equal(stableVersionFor("0.4.0-preview.6", history), "0.4.0");
assert.equal(stableVersionFor("0.4.0", [...history, "v0.4.0"]), null, "a shipped stable cannot ship again");
console.log("Release policy checks passed.");
