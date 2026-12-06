/** Run after `pnpm --filter @ordo/server build` to verify reader classification. */
const assert = require("node:assert/strict");
const { classifyPageSignals } = require("../dist/bookmarks/reader-classify.js");
const { classifyHtmlHead } = require("../dist/bookmarks/reader-parse.js");

const cases = [
  {
    name: "news article with subscription product and offer markup",
    signals: { ogType: "article", schemaTypes: ["newsarticle", "product", "offer"] },
    expected: null,
  },
  {
    name: "news article with related-story item list",
    signals: { ogType: "article", schemaTypes: ["newsarticle", "itemlist"] },
    expected: null,
  },
  {
    name: "NewsArticle schema plus subscription product",
    signals: { ogType: "website", schemaTypes: ["newsarticle", "product"] },
    expected: null,
  },
  {
    name: "standalone product remains rejected",
    signals: { ogType: "product", schemaTypes: ["product", "offer"] },
    expected: "not_an_article",
  },
  {
    name: "explicit product type wins over conflicting article schema",
    signals: { ogType: "product", schemaTypes: ["newsarticle", "product"] },
    expected: "not_an_article",
  },
  {
    name: "standalone offer remains rejected",
    signals: { ogType: "website", schemaTypes: ["offer"] },
    expected: "not_an_article",
  },
  {
    name: "standalone item list remains rejected",
    signals: { ogType: "website", schemaTypes: ["itemlist"] },
    expected: "not_an_article",
  },
  {
    name: "collection pages remain rejected despite article metadata",
    signals: { ogType: "article", schemaTypes: ["newsarticle", "collectionpage"] },
    expected: "not_an_article",
  },
  {
    name: "explicit video type remains rejected",
    signals: { ogType: "video.other", schemaTypes: ["newsarticle"] },
    expected: "not_an_article",
  },
];

for (const test of cases) {
  assert.equal(classifyPageSignals(test.signals), test.expected, test.name);
  console.log(`PASS ${test.name}`);
}

const articleHead = `<!doctype html><html><head><title>Test article</title>
  <meta property="og:type" content="article">
  <script type="application/ld+json">${JSON.stringify([
    { "@type": "NewsArticle", headline: "Test article" },
    { "@type": "Product", name: "Subscription" },
    { "@type": "Offer", price: "10" },
  ])}</script></head><body></body></html>`;
assert.equal(classifyHtmlHead(articleHead), null, "mixed article and subscription metadata should pass the actual HTML head parser");
console.log("PASS HTML head parser accepts mixed article and subscription schemas");

const productHead = `<!doctype html><html><head><title>Store</title>
  <meta property="og:type" content="product">
  <script type="application/ld+json">{"@type":"Product","name":"Store"}</script></head><body></body></html>`;
assert.equal(classifyHtmlHead(productHead), "not_an_article");
console.log("PASS HTML head parser still rejects standalone product pages");
