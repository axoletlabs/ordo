/** A saved Cloud server URL from the other app must not lead the app off its own backend. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const file = path.join(__dirname, "../src/lib/hosting.ts");
const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

/** hosting.ts with the native applicationId lookup replaced by a fixed app. */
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

// Before the apps split every build defaulted to the live door, and any
// settings write persisted that default. A preview install carrying it must
// move to its own backend instead of talking to the live one forever.
const preview = hosting("preview");
assert.equal(preview.DEFAULT_SERVER_URL, PREVIEW);
assert.equal(preview.resolvePersistedServerUrl(STABLE), PREVIEW, "live door saved by an older preview build moves to preview");
assert.equal(preview.resolvePersistedServerUrl("https://api.ordo.axolet.com/"), PREVIEW, "legacy prod host saved by an older build moves to preview");
assert.equal(preview.resolvePersistedServerUrl("http://api-ordo.axolet.com"), PREVIEW, "a cleartext live door moves to the preview origin over HTTPS");
assert.equal(preview.resolvePersistedServerUrl(`${PREVIEW}/`), PREVIEW, "the app's own door is kept and normalized");
assert.equal(preview.resolvePersistedServerUrl("http://192.168.1.20:3000"), "http://192.168.1.20:3000", "self-host servers are untouched");
assert.equal(preview.resolvePersistedServerUrl("example.com"), "https://example.com", "self-host servers without a scheme stay self-hosted");
assert.equal(preview.resolvePersistedServerUrl(""), PREVIEW, "empty falls back to the default");
assert.equal(preview.resolvePersistedServerUrl(null), PREVIEW);
assert.equal(preview.resolvePersistedServerUrl(undefined), PREVIEW);

assert.equal(hosting("stable").resolvePersistedServerUrl(PREVIEW), STABLE, "Ordo never follows a preview door");

// Canonicalization still maps each legacy host to its app's origin.
assert.equal(preview.canonicalizeServerUrl("api.ordo.axolet.com"), STABLE);
assert.equal(preview.canonicalizeServerUrl("ordo-cloud-preview.axolet.com"), PREVIEW);
assert.equal(preview.hostingModeOf("https://books.example.com"), "selfHosted");
assert.equal(preview.isSelfHostDestination(STABLE), false, "Cloud doors are never self-host destinations");

console.log("Saved server URLs stay on the app's own backend.");
