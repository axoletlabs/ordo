/** Run after the shared/server builds; exercise real SQLite and encryption. */
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { mkdtempSync, readdirSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { EXTRACTION_VERSION } = require('@ordo/shared');
const { PrismaClient } = require('../dist/prisma/client.js');
const { createPrismaAdapter } = require('../dist/prisma/create-adapter.js');
const { BookmarksService } = require('../dist/bookmarks/bookmarks.service.js');
const { ExtractionService } = require('../dist/bookmarks/extraction.service.js');
const { FolderAccessService } = require('../dist/bookmarks/folder-access.service.js');
const { LibraryCryptoService } = require('../dist/crypto/library-crypto.service.js');
const { LibraryKeyService } = require('../dist/crypto/library-key.service.js');
const {
  DATA_ENCRYPTION_VERSION,
  LIBRARY_STATE,
  wrapDekWithServerKek,
} = require('../dist/crypto/library-crypto.js');

const directory = mkdtempSync(path.join(tmpdir(), 'ordo-stale-refresh-'));
const filename = path.join(directory, 'test.db');
const database = new Database(filename);
const migrations = path.resolve(__dirname, '../prisma/migrations');
for (const name of readdirSync(migrations).sort()) {
  if (name === 'migration_lock.toml') continue;
  database.exec(readFileSync(path.join(migrations, name, 'migration.sql'), 'utf8'));
}
database.close();
const prisma = new PrismaClient({ adapter: createPrismaAdapter(`file:${filename}`) });
const crypto = new LibraryCryptoService();
const kek = randomBytes(32);
const keys = new LibraryKeyService(prisma, crypto, { libraryKek: kek.toString('hex') });
const access = new FolderAccessService(prisma, { resolveFolderIds: async (tokens) => tokens });

const STALE = EXTRACTION_VERSION - 1;
const batches = [];
const bookmarks = new BookmarksService(prisma, {
  enqueue(tasks, count) { batches.push({ tasks, count }); },
  async whenIdle() {},
}, access, {}, crypto, keys);

const createUser = (name, extra = {}) => prisma.user.create({ data: {
  email: `${name}@example.test`, displayName: name, passwordHash: 'unused', ...extra,
} });
const encrypted = {
  dataEncryptionVersion: DATA_ENCRYPTION_VERSION,
  libraryState: LIBRARY_STATE.ENCRYPTED,
  dekKdfSalt: 'salt',
  dekPasswordWrapped: 'wrapped',
};
const createBookmark = async (user, id, { dek = null, version = STALE, status = 'ok', extra = {} } = {}) => {
  const url = `https://example.test/${user.displayName}/${id}`;
  await crypto.runAsync(dek, () => prisma.bookmark.create({ data: {
    id, userId: user.id,
    ...crypto.sealBookmark(user.id, id, { url, domain: 'example.test', title: `Title ${id}` }),
    fetchStatus: status, extractionVersion: version, ...extra,
  } }));
  return url;
};

(async () => {
  try {
    const sealedDek = randomBytes(32);
    const sealed = await createUser('sealed', {
      ...encrypted, dekServerWrapped: wrapDekWithServerKek(sealedDek, kek),
    });
    const plain = await createUser('plain');
    // No server wrap survived: the refresh must skip this library, not fail.
    const locked = await createUser('locked', encrypted);
    // Wrapped under another instance's key, like a database copied without its key file.
    const foreign = await createUser('foreign', {
      ...encrypted, dekServerWrapped: wrapDekWithServerKek(randomBytes(32), randomBytes(32)),
    });

    const expected = new Map();
    for (let n = 1; n <= 60; n += 1) {
      const id = `s${String(n).padStart(3, '0')}`;
      expected.set(id, {
        url: await createBookmark(sealed, id, { dek: sealedDek, extra: n === 7 ? { contentKindOverride: 'article' } : {} }),
        dek: sealedDek, force: n === 7,
      });
    }
    // Already current, and still in flight: neither is stale work.
    await createBookmark(sealed, 's061', { dek: sealedDek, version: EXTRACTION_VERSION });
    await createBookmark(sealed, 's062', { dek: sealedDek, version: null, status: 'pending' });
    for (const id of ['p1', 'p2']) {
      expected.set(id, { url: await createBookmark(plain, id, { version: id === 'p2' ? null : STALE }), dek: null, force: false });
    }
    await createBookmark(locked, 'l1', { dek: randomBytes(32) });
    await createBookmark(foreign, 'f1', { dek: randomBytes(32) });

    await bookmarks.refreshStaleExtractions();

    // 62 stale rows fit two pages; a cursor means no page is fetched twice.
    assert.deepEqual(batches.map((batch) => batch.tasks.length), [48, 14], 'two pages, each visited once');
    assert.ok(batches.every((batch) => batch.count === false), 'stale refresh does not count toward user progress');
    const tasks = batches.flatMap((batch) => batch.tasks);
    const byId = new Map(tasks.map((task) => [task.bookmarkId, task]));
    assert.equal(byId.size, expected.size, 'every openable stale row is queued exactly once');
    assert.deepEqual([...byId.keys()].sort(), [...expected.keys()].sort());
    for (const [id, want] of expected) {
      const task = byId.get(id);
      assert.equal(task.url, want.url, `${id} is queued with its plaintext URL`);
      assert.equal(task.priority, 'low', `${id} yields to new saves`);
      assert.equal(task.mode, 'full', `${id} is refreshed in full`);
      assert.equal(task.forceArticle, want.force, `${id} keeps the user's article override`);
      if (want.dek) assert.ok(task.dek.equals(want.dek), `${id} carries the owner's key for sealed writes`);
      else assert.equal(task.dek, null, `${id} belongs to a plaintext library`);
    }
    for (const id of ['s061', 's062', 'l1', 'f1']) {
      assert.ok(!byId.has(id), `${id} is not refreshed`);
    }
    console.log('PASS stale refresh opens sealed rows, skips unopenable libraries, and pages with a cursor');

    // The queued task must end in a sealed, current-version write.
    const html = '<p>Refreshed article body</p>';
    const extraction = new ExtractionService(prisma, {
      extract: async () => ({
        title: 'Refreshed title', domain: 'example.test', description: null, author: null,
        publishedAt: null, readingTimeMinutes: 1, contentHtml: html,
      }),
    }, { refreshSafely() {} }, crypto, keys);
    const first = byId.get('s001');
    extraction.enqueue([first], false);
    await extraction.whenIdle();
    const stored = await prisma.bookmark.findUniqueOrThrow({ where: { id: 's001' } });
    assert.equal(stored.fetchStatus, 'ok');
    assert.equal(stored.extractionVersion, EXTRACTION_VERSION, 'the refreshed row is stamped current');
    assert.ok(stored.contentHtml.startsWith('enc1.'), 'refreshed content is sealed at rest');
    assert.equal(crypto.run(sealedDek, () => crypto.openBookmark(stored).contentHtml), html,
      'the owner\'s key opens the refreshed content');
    assert.equal(stored.title.startsWith('enc1.'), true, 'refreshed title is sealed at rest');
    console.log('PASS refreshed sealed row is written encrypted and stamped current');
  } finally {
    await prisma.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
