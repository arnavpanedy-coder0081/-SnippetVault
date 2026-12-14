export const STORAGE_KEY = "snippet-vault-items-v2";
export const LEGACY_STORAGE_KEY = "snippet-vault-items-v1";
export const BACKUP_FORMAT = "snippet-vault";
export const BACKUP_VERSION = 2;

const text = (value, max) =>
  typeof value === "string" ? value.slice(0, max) : "";

export function normalizeSnippet(item, index = 0) {
  if (!item || typeof item !== "object" || Array.isArray(item))
    throw new Error(`Snippet ${index + 1} must be an object.`);
  const title = text(item.title, 90).trim();
  const code = text(item.code, 200_000);
  const language = text(item.language, 40).trim();
  if (!title || !code.trim() || !language)
    throw new Error(`Snippet ${index + 1} needs a title, language, and code.`);
  const tags = Array.isArray(item.tags)
    ? [
        ...new Set(
          item.tags
            .filter((tag) => typeof tag === "string")
            .map((tag) => tag.trim().replace(/^#/, "").slice(0, 40))
            .filter(Boolean),
        ),
      ].slice(0, 30)
    : [];
  return {
    id: text(item.id, 100).trim() || `snippet-${Date.now()}-${index}`,
    title,
    code,
    language,
    tags,
    notes: text(item.notes, 20_000),
    favorite: item.favorite === true,
    collection: text(item.collection, 60).trim(),
    template: item.template === true,
    createdAt:
      Number.isFinite(item.createdAt) && item.createdAt > 0
        ? item.createdAt
        : Date.now() + index,
    updatedAt:
      Number.isFinite(item.updatedAt) && item.updatedAt > 0
        ? item.updatedAt
        : Number.isFinite(item.createdAt)
          ? item.createdAt
          : Date.now(),
    lastUsedAt:
      Number.isFinite(item.lastUsedAt) && item.lastUsedAt > 0
        ? item.lastUsedAt
        : 0,
  };
}

export function parseBackup(value) {
  const data = typeof value === "string" ? JSON.parse(value) : value;
  const incoming = Array.isArray(data) ? data : data?.snippets;
  if (!Array.isArray(incoming) || incoming.length > 10_000)
    throw new Error("This file does not contain a supported snippet backup.");
  if (
    !Array.isArray(data) &&
    (data.format !== BACKUP_FORMAT ||
      ![1, BACKUP_VERSION].includes(data.version))
  ) {
    throw new Error("Unsupported backup format or version.");
  }
  return incoming.map(normalizeSnippet);
}

export function exportBackup(snippets, exportedAt = new Date().toISOString()) {
  return JSON.stringify(
    { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt, snippets },
    null,
    2,
  );
}

export function isDuplicate(a, b) {
  return (
    a.title.trim().toLocaleLowerCase() === b.title.trim().toLocaleLowerCase() &&
    a.code === b.code
  );
}

export function searchSnippets(snippets, query) {
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return [...snippets];
  return snippets.filter((item) => {
    const haystack = [
      item.title,
      item.code,
      item.language,
      item.notes,
      item.collection,
      ...(item.tags || []),
    ]
      .join(" ")
      .toLocaleLowerCase();
    return terms.every(
      (term) =>
        haystack.includes(term.replace(/^tag:/, "")) &&
        (!term.startsWith("tag:") ||
          (item.tags || []).some((tag) =>
            tag.toLocaleLowerCase().includes(term.slice(4)),
          )),
    );
  });
}

export function filterAndSort(
  snippets,
  { filter = "all", query = "", sort = "newest" } = {},
) {
  let results = searchSnippets(snippets, query).filter((item) => {
    if (filter === "favorites") return item.favorite;
    if (filter === "recent") return item.lastUsedAt > 0;
    if (filter.startsWith("collection:"))
      return item.collection === filter.slice(11);
    return filter === "all" || item.language === filter;
  });
  const selectors = {
    newest: (item) => item.createdAt,
    oldest: (item) => -item.createdAt,
    used: (item) => item.lastUsedAt,
    title: (item) => item.title.toLocaleLowerCase(),
  };
  const selector = selectors[sort] || selectors.newest;
  return results.sort((a, b) => {
    if (sort === "title") return selector(a).localeCompare(selector(b));
    return selector(b) - selector(a);
  });
}

export function loadStored(storage, starter = []) {
  for (const key of [STORAGE_KEY, LEGACY_STORAGE_KEY]) {
    const raw = storage.getItem(key);
    if (!raw) continue;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed))
      throw new Error("Saved snippets have an invalid format.");
    return parsed.map(normalizeSnippet);
  }
  return starter.map(normalizeSnippet);
}
