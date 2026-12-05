/** A saved Cloud server URL from another tier must not lead the app off its own tier. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const file = path.join(__dirname, "../src/lib/hosting.ts");
const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

/** hosting.ts with the native applicationId lookup replaced by a fixed variant. */
function hosting(variant) {
  const exports_ = {};
  vm.runInNewContext(code, {
    exports: exports_,
    require: name => {
      if (name === "./app-variant") return { APP_VARIANT: variant };
      throw new Error(`unexpected import ${name}`);
    },
    URL,
  }, { filename: file });
  return exports_;
}

const STABLE = "https://ordo-cloud.axolet.com";
const PREVIEW = "https://ordo-cloud-preview.axolet.com";
const DEV = "https://ordo-cloud-dev.axolet.com";

// Before the tiers split every variant defaulted to the stable door, and any
// settings write persisted that default. A preview install carrying it must
// move to its own tier instead of talking to the stable backend forever.
const preview = hosting("preview");
assert.equal(preview.DEFAULT_SERVER_URL, PREVIEW);
assert.equal(preview.resolvePersistedServerUrl(STABLE), PREVIEW, "stable door saved by an older preview build moves to preview");
assert.equal(preview.resolvePersistedServerUrl("https://api.ordo.axolet.com/"), PREVIEW, "legacy prod host saved by an older build moves to preview");
assert.equal(preview.resolvePersistedServerUrl("http://api-ordo.axolet.com"), PREVIEW, "a cleartext stable door moves to the preview origin over HTTPS");
assert.equal(preview.resolvePersistedServerUrl(DEV), PREVIEW, "a development door never drives the preview app");
assert.equal(preview.resolvePersistedServerUrl(`${PREVIEW}/`), PREVIEW, "the app's own door is kept and normalized");
assert.equal(preview.resolvePersistedServerUrl("http://192.168.1.20:3000"), "http://192.168.1.20:3000", "self-host servers are untouched");
assert.equal(preview.resolvePersistedServerUrl("example.com"), "https://example.com", "self-host servers without a scheme stay self-hosted");
assert.equal(preview.resolvePersistedServerUrl(""), PREVIEW, "empty falls back to the default");
assert.equal(preview.resolvePersistedServerUrl(null), PREVIEW);
assert.equal(preview.resolvePersistedServerUrl(undefined), PREVIEW);

assert.equal(hosting("stable").resolvePersistedServerUrl(PREVIEW), STABLE, "stable never follows a preview door");
assert.equal(hosting("development").resolvePersistedServerUrl(STABLE), DEV, "development moves off the stable door");

// Canonicalization still maps each legacy host to its own tier's origin.
assert.equal(preview.canonicalizeServerUrl("api.ordo.axolet.com"), STABLE);
assert.equal(preview.canonicalizeServerUrl("ordo-cloud-preview.axolet.com"), PREVIEW);
assert.equal(preview.hostingModeOf("https://books.example.com"), "selfHosted");
assert.equal(preview.isSelfHostDestination(STABLE), false, "Cloud doors are never self-host destinations");

console.log("Saved server URLs stay on the app's tier.");
