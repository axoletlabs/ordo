#!/usr/bin/env node
"use strict";
// Reads a version and prints what CI needs for it. Exit 1 with ::error:: on a
// version or tag that cannot ship.
const { resolveUpdatesChannel, releaseTitle, validateReleaseTag } = require("../../scripts/release-policy.js");

const [command, ...args] = process.argv.slice(2);
let error;
if (command === "--channel") {
  const channel = resolveUpdatesChannel(args[0]);
  if (channel) console.log(channel);
  else error = `Cannot map app version '${args[0] ?? ""}' to an app`;
} else if (command === "--title") {
  const title = releaseTitle(args[0]);
  if (title) console.log(title);
  else error = `Cannot map app version '${args[0] ?? ""}' to a release title`;
} else if (command && args.length === 2 && ["true", "false"].includes(args[1])) {
  error = validateReleaseTag(command, args[0], args[1] === "true");
} else {
  error = "Usage: validate-release-tag.js <tag> <appVersion> <true|false> | --channel <appVersion> | --title <appVersion>";
}
if (error) {
  console.error(`::error::${error}`);
  process.exit(1);
}
