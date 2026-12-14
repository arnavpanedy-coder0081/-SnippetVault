import test from "node:test";
import assert from "node:assert/strict";
import {
  BACKUP_VERSION,
  LEGACY_STORAGE_KEY,
  STORAGE_KEY,
  exportBackup,
  filterAndSort,
  isDuplicate,
  loadStored,
  normalizeSnippet,
  parseBackup,
  searchSnippets,
} from "../vault-core.mjs";

const fixtures = [
  normalizeSnippet({
    id: "a",
    title: "Fetch helper",
    language: "JavaScript",
    code: "fetch('/api')",
    tags: ["api", "network"],
    notes: "Request helper",
    favorite: true,
    collection: "HTTP",
    createdAt: 10,
    lastUsedAt: 50,
  }),
  normalizeSnippet({
    id: "b",
    title: "Parse CSV",
    language: "Python",
    code: "import csv",
    tags: ["files"],
    collection: "Data",
    createdAt: 20,
    lastUsedAt: 0,
  }),
];

test("normalizes valid records and rejects malformed required fields", () => {
  assert.equal(
    normalizeSnippet({ title: " x ", language: "JS", code: "x" }).title,
    "x",
  );
  assert.throws(
    () => normalizeSnippet({ title: "", language: "JS", code: "x" }),
    /title, language, and code/,
  );
  assert.throws(() => normalizeSnippet(null), /object/);
});

test("backup export/import round trips using the current version", () => {
  const backup = JSON.parse(exportBackup(fixtures, "2026-12-12T00:00:00.000Z"));
  assert.equal(backup.version, BACKUP_VERSION);
  assert.equal(parseBackup(backup).length, 2);
  assert.equal(parseBackup(exportBackup(fixtures))[0].tags[0], "api");
});

test("rejects invalid JSON, unsupported versions, and invalid records", () => {
  assert.throws(() => parseBackup("{"), SyntaxError);
  assert.throws(
    () => parseBackup({ format: "snippet-vault", version: 99, snippets: [] }),
    /Unsupported/,
  );
  assert.throws(
    () =>
      parseBackup({
        format: "snippet-vault",
        version: 2,
        snippets: [{ title: "Missing code" }],
      }),
    /title, language, and code/,
  );
  assert.throws(
    () => parseBackup({ snippets: Array(10001).fill({}) }),
    /supported snippet backup/,
  );
});

test("search supports terms, language, notes, collections, and tag: queries", () => {
  assert.deepEqual(
    searchSnippets(fixtures, "javascript api").map((x) => x.id),
    ["a"],
  );
  assert.deepEqual(
    searchSnippets(fixtures, "tag:network").map((x) => x.id),
    ["a"],
  );
  assert.deepEqual(searchSnippets(fixtures, "tag:nope"), []);
  assert.deepEqual(
    searchSnippets(fixtures, "HTTP").map((x) => x.id),
    ["a"],
  );
});

test("filters favorites, recent items, collections, and sorts by title", () => {
  assert.deepEqual(
    filterAndSort(fixtures, { filter: "favorites" }).map((x) => x.id),
    ["a"],
  );
  assert.deepEqual(
    filterAndSort(fixtures, { filter: "recent" }).map((x) => x.id),
    ["a"],
  );
  assert.deepEqual(
    filterAndSort(fixtures, { filter: "collection:Data" }).map((x) => x.id),
    ["b"],
  );
  assert.deepEqual(
    filterAndSort(fixtures, { sort: "title" }).map((x) => x.title),
    ["Fetch helper", "Parse CSV"],
  );
});

test("duplicate detection compares title case-insensitively and code exactly", () => {
  assert.equal(
    isDuplicate(fixtures[0], { ...fixtures[0], title: "fetch HELPER" }),
    true,
  );
  assert.equal(
    isDuplicate(fixtures[0], { ...fixtures[0], code: "fetch('/different')" }),
    false,
  );
});

test("loads v2 data and migrates the legacy storage key", () => {
  const map = new Map([[LEGACY_STORAGE_KEY, JSON.stringify(fixtures)]]);
  const storage = { getItem: (key) => map.get(key) ?? null };
  assert.equal(loadStored(storage).length, 2);
  assert.throws(
    () =>
      loadStored({ getItem: (key) => (key === STORAGE_KEY ? "{}" : null) }, []),
    /invalid format/,
  );
  assert.throws(() => loadStored({ getItem: () => "not json" }), SyntaxError);
});
