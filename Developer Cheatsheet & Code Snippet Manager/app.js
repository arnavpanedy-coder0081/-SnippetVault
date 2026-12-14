// Keep this file as a classic script so the app also works when index.html is
// opened directly. Browsers block local ES module imports on file:// URLs.
const STORAGE_KEY = "snippet-vault-items-v2";
const LEGACY_STORAGE_KEY = "snippet-vault-items-v1";
const BACKUP_FORMAT = "snippet-vault";
const BACKUP_VERSION = 2;
const asText = (value, max) =>
  typeof value === "string" ? value.slice(0, max) : "";
function normalizeSnippet(item, index = 0) {
  if (!item || typeof item !== "object" || Array.isArray(item))
    throw new Error(`Snippet ${index + 1} must be an object.`);
  const title = asText(item.title, 90).trim(),
    code = asText(item.code, 200_000),
    language = asText(item.language, 40).trim();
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
    id: asText(item.id, 100).trim() || `snippet-${Date.now()}-${index}`,
    title,
    code,
    language,
    tags,
    notes: asText(item.notes, 20_000),
    favorite: item.favorite === true,
    collection: asText(item.collection, 60).trim(),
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
function parseBackup(value) {
  const data = typeof value === "string" ? JSON.parse(value) : value,
    incoming = Array.isArray(data) ? data : data?.snippets;
  if (!Array.isArray(incoming) || incoming.length > 10_000)
    throw new Error("This file does not contain a supported snippet backup.");
  if (
    !Array.isArray(data) &&
    (data.format !== BACKUP_FORMAT ||
      ![1, BACKUP_VERSION].includes(data.version))
  )
    throw new Error("Unsupported backup format or version.");
  return incoming.map(normalizeSnippet);
}
function exportBackup(snippets) {
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      snippets,
    },
    null,
    2,
  );
}
function isDuplicate(a, b) {
  return (
    a.title.trim().toLocaleLowerCase() === b.title.trim().toLocaleLowerCase() &&
    a.code === b.code
  );
}
function searchSnippets(snippets, query) {
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  return terms.length
    ? snippets.filter((item) => {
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
      })
    : [...snippets];
}
function filterAndSort(
  snippets,
  { filter = "all", query = "", sort = "newest" } = {},
) {
  const results = searchSnippets(snippets, query).filter((item) =>
    filter === "favorites"
      ? item.favorite
      : filter === "recent"
        ? item.lastUsedAt > 0
        : filter.startsWith("collection:")
          ? item.collection === filter.slice(11)
          : filter === "all" || item.language === filter,
  );
  const selectors = {
      newest: (item) => item.createdAt,
      oldest: (item) => -item.createdAt,
      used: (item) => item.lastUsedAt,
      title: (item) => item.title.toLocaleLowerCase(),
    },
    selector = selectors[sort] || selectors.newest;
  return results.sort((a, b) =>
    sort === "title"
      ? selector(a).localeCompare(selector(b))
      : selector(b) - selector(a),
  );
}
function loadStored(storage, starter = []) {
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

const $ = (selector) => document.querySelector(selector);
const backendConfig = window.SNIPPETVAULT_CONFIG || {};
const supabaseClient = window.supabase?.createClient && backendConfig.url && backendConfig.publishableKey
  ? window.supabase.createClient(backendConfig.url, backendConfig.publishableKey)
  : null;
const paletteOverlay = $("#palette-overlay"),
  editorOverlay = $("#editor-overlay"),
  paletteInput = $("#palette-input"),
  paletteResults = $("#palette-results"),
  listElement = $("#snippet-list"),
  filterInput = $("#filter-input"),
  toastElement = $("#toast");
const colors = {
  JavaScript: "#f0cf70",
  TypeScript: "#71a7f5",
  Python: "#87c6a5",
  SQL: "#d59af3",
  Bash: "#d8a276",
  CSS: "#bd91ee",
  HTML: "#ed9877",
  JSON: "#d6cb7c",
  Go: "#79d0d7",
  Rust: "#e6a478",
  Other: "#b5ef72",
};
const starters = [
  {
    id: "fetch-abort",
    title: "Fetch with timeout",
    language: "JavaScript",
    tags: ["api", "async", "fetch"],
    code: "const controller = new AbortController();\nconst timeout = setTimeout(() => controller.abort(), 5000);\n\ntry {\n  const response = await fetch(url, { signal: controller.signal });\n  clearTimeout(timeout);\n  return await response.json();\n} catch (error) {\n  clearTimeout(timeout);\n  throw error;\n}",
    notes:
      "Use `AbortController` to cancel a request that takes too long.\n\n- Adjust the timeout to fit your use case\n- Always clear the timer when the request settles",
    favorite: true,
    collection: "API patterns",
    createdAt: Date.now() - 1800000,
  },
  {
    id: "git-cleanup",
    title: "Clean merged branches",
    language: "Bash",
    tags: ["git", "cleanup", "cli"],
    code: "git branch --merged main \\\n  | grep -vE '^\\*|main|develop' \\\n  | xargs -r git branch -d",
    notes:
      "Delete local branches that have already been merged into `main`.\n\nRun `git fetch --prune` first to refresh remote tracking branches.",
    favorite: false,
    collection: "CLI",
    createdAt: Date.now() - 14400000,
  },
  {
    id: "python-retry",
    title: "Retry with exponential backoff",
    language: "Python",
    tags: ["retry", "network", "resilience"],
    code: "import time\n\n\ndef retry(operation, attempts=4, delay=0.5):\n    for attempt in range(attempts):\n        try:\n            return operation()\n        except OSError:\n            if attempt == attempts - 1:\n                raise\n            time.sleep(delay * (2 ** attempt))",
    notes: "The delay doubles after each failed attempt: 0.5s, 1s, 2s...",
    favorite: false,
    collection: "Patterns",
    createdAt: Date.now() - 86400000,
  },
  {
    id: "sql-upsert",
    title: "Insert or update a record",
    language: "SQL",
    tags: ["database", "upsert", "postgres"],
    code: "INSERT INTO users (email, display_name)\nVALUES ('dev@example.com', 'Dev')\nON CONFLICT (email)\nDO UPDATE SET display_name = EXCLUDED.display_name\nRETURNING id, email;",
    notes:
      "PostgreSQL upsert pattern. `EXCLUDED` refers to the row proposed for insertion.",
    favorite: false,
    collection: "Database",
    createdAt: Date.now() - 172800000,
  },
  {
    id: "ts-groupby",
    title: "Group items by a key",
    language: "TypeScript",
    tags: ["array", "utility", "grouping"],
    code: "const grouped = items.reduce<Record<string, Item[]>>(\n  (groups, item) => {\n    (groups[item.category] ??= []).push(item);\n    return groups;\n  },\n  {},\n);",
    notes: "Build a lookup object of arrays, keyed by each item's category.",
    favorite: true,
    collection: "Patterns",
    createdAt: Date.now() - 259200000,
  },
].map(normalizeSnippet);

let snippets = [];
let activeFilter = "all",
  activeQuery = "",
  sortMode = "newest",
  paletteSelection = 0,
  paletteMatches = [],
  toastTimer;
let currentUser = null;
let proActive = false;
let cloudSyncTimer = null;
let cloudSyncRunning = false;
let cloudSyncRequested = false;
let starterOnlySeed = false;
let hadSavedLibrary = false;
let checkoutConfirmationRunning = false;
try {
  hadSavedLibrary = Boolean(localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY));
  snippets = loadStored(localStorage, starters);
  starterOnlySeed = !hadSavedLibrary;
} catch (error) {
  snippets = starters;
  setTimeout(
    () =>
      showToast(
        "Saved data could not be read. Export or clear the damaged browser storage to recover.",
        true,
      ),
    0,
  );
  console.error(error);
}
try {
  if (!localStorage.getItem(STORAGE_KEY))
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snippets));
} catch {
  /* storage may be unavailable */
}

function persist(next = snippets, sync = true) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    snippets = next;
    starterOnlySeed = false;
    if (sync) scheduleCloudSync();
    return true;
  } catch (error) {
    console.error("Unable to save snippets:", error);
    showToast("Could not save. Browser storage may be full or disabled.", true);
    return false;
  }
}
function updateAccountLink() {
  const link = $("#account-link");
  if (link) {
    link.textContent = currentUser ? "Sign out" : "Sign in";
    link.href = currentUser ? "#sign-out" : "login.html";
    link.title = currentUser?.email || "Sign in";
  }
  const status = $("#storage-status");
  if (status) status.textContent = proActive ? "Vault Pro · cloud sync on" : currentUser ? "Account · saved on this device" : "Stored locally on this device";
}
function readTombstones() {
  if (!currentUser) return [];
  try { return JSON.parse(localStorage.getItem(`snippet-vault-deleted-v1:${currentUser.id}`) || "[]").filter(id => typeof id === "string"); }
  catch { return []; }
}
function writeTombstones(ids) {
  if (!currentUser) return;
  try { localStorage.setItem(`snippet-vault-deleted-v1:${currentUser.id}`, JSON.stringify([...new Set(ids)])); }
  catch { showToast("Could not queue an offline cloud deletion. Connect and retry.", true); }
}
function queueCloudDeletion(id) {
  if (!currentUser || !proActive) return;
  writeTombstones([...readTombstones(), id]);
  scheduleCloudSync();
}
function scheduleCloudSync() {
  if (!supabaseClient || !currentUser || !proActive) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => { void syncCloud(); }, 650);
}
async function syncCloud() {
  if (!supabaseClient || !currentUser || !proActive) return;
  if (cloudSyncRunning) { cloudSyncRequested = true; return; }
  cloudSyncRunning = true;
  try {
    do {
      cloudSyncRequested = false;
      const userId = currentUser.id;
      const tombstones = readTombstones();
      if (tombstones.length) {
        const { error } = await supabaseClient.from("snippets").delete().eq("user_id", userId).in("id", tombstones);
        if (error) throw error;
        writeTombstones(readTombstones().filter(id => !tombstones.includes(id)));
      }
      const { data: rows, error: readError } = await supabaseClient.from("snippets").select("id,payload,updated_at").eq("user_id", userId);
      if (readError) throw readError;
      const merged = rows?.length && starterOnlySeed ? [] : [...snippets];
      for (const row of rows || []) {
        if (readTombstones().includes(row.id)) continue;
        const remote = normalizeSnippet({ ...row.payload, id: row.id });
        const sameId = merged.findIndex(item => item.id === row.id);
        const duplicate = merged.findIndex(item => isDuplicate(item, remote));
        if (sameId >= 0) {
          if ((remote.updatedAt || 0) > (merged[sameId].updatedAt || 0)) merged[sameId] = remote;
        } else if (duplicate < 0) merged.push(remote);
        else writeTombstones([...readTombstones(), row.id]);
      }
      if (JSON.stringify(merged) !== JSON.stringify(snippets)) { persist(merged, false); renderAll(); }
      starterOnlySeed = false;
      const payload = merged.map(item => ({ user_id: userId, id: item.id, payload: item, updated_at: new Date(item.updatedAt || Date.now()).toISOString() }));
      if (payload.length) {
        const { error } = await supabaseClient.from("snippets").upsert(payload, { onConflict: "user_id,id" });
        if (error) throw error;
      }
    } while (cloudSyncRequested);
  } catch (error) {
    console.error("Cloud sync failed:", error);
    showToast("Cloud sync paused. Your local snippets are safe; retry when connected.", true);
  } finally { cloudSyncRunning = false; }
}
async function applySession(session) {
  currentUser = session?.user || null;
  proActive = false;
  if (currentUser && supabaseClient) {
    const { data: profile, error } = await supabaseClient.from("profiles").select("pro_active").eq("id", currentUser.id).maybeSingle();
    if (error) console.error("Could not load account plan:", error);
    proActive = profile?.pro_active === true;
    updateAccountLink();
    if (proActive) { await syncCloud(); showToast("Vault Pro sync is ready."); }
    else if (new URLSearchParams(location.search).get("billing") === "success" && !checkoutConfirmationRunning) void confirmCheckoutActivation();
  } else updateAccountLink();
}
async function confirmCheckoutActivation() {
  if (!currentUser || !supabaseClient || checkoutConfirmationRunning) return;
  checkoutConfirmationRunning = true;
  showToast("Confirming your Pro subscription…");
  try {
    for (let attempt = 0; attempt < 8 && currentUser; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 1500));
      const { data, error } = await supabaseClient.from("profiles").select("pro_active").eq("id", currentUser.id).maybeSingle();
      if (error) throw error;
      if (data?.pro_active) {
        proActive = true;
        updateAccountLink();
        await syncCloud();
        showToast("Vault Pro is active. Your library is syncing.");
        history.replaceState({}, "", location.pathname);
        return;
      }
    }
    showToast("Payment returned successfully. Subscription confirmation is still processing; refresh in a moment.", true);
  } catch (error) {
    console.error("Subscription confirmation check failed:", error);
    showToast("Could not confirm subscription status yet. Your local library is safe.", true);
  } finally { checkoutConfirmationRunning = false; }
}
if (supabaseClient) {
  supabaseClient.auth.getSession().then(({ data, error }) => {
    if (error) console.error("Could not restore account session:", error);
    return applySession(data?.session || null);
  }).catch(error => console.error("Could not restore account session:", error));
  supabaseClient.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => { void applySession(session); }, 0);
  });
} else updateAccountLink();
function esc(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
function highlight(code) {
  const safe = esc(code);
  return safe.replace(
    /(\/\/[^\n]*|#[^\n]*|--[^\n]*)|(&quot;.*?&quot;|&#39;.*?&#39;|`[^`]*`)|(\b\d+(?:\.\d+)?\b)|(\b(?:const|let|var|function|return|async|await|try|catch|throw|new|if|else|for|while|import|from|export|default|class|def|in|None|True|False|INSERT|INTO|VALUES|ON|CONFLICT|DO|UPDATE|SET|RETURNING|SELECT|WHERE|AND|OR|CREATE|TABLE)\b)/g,
    (match, comment, string, number, keyword) =>
      `<span class="token-${comment ? "comment" : string ? "string" : number ? "number" : "keyword"}">${match}</span>`,
  );
}
function detectLanguage(source) {
  const code = source.trim();
  if (!code) return null;
  if (/^[\[{]/.test(code)) {
    try {
      JSON.parse(code);
      return "JSON";
    } catch {}
  }
  if (
    /\b(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|CREATE\s+TABLE|DELETE\s+FROM)\b/i.test(
      code,
    )
  )
    return "SQL";
  if (/<(!doctype|html|head|body|div|section|main|script)\b/i.test(code))
    return "HTML";
  if (/(^|\n)\s*(@media|[.#][\w-]+\s*\{|[a-z-]+\s*:\s*[^;{}]+;)/.test(code))
    return "CSS";
  if (
    /\b(def\s+\w+\s*\(|import\s+\w+|from\s+\w+\s+import|print\s*\(|elif\s+)/.test(
      code,
    )
  )
    return "Python";
  if (
    /^#!.*\b(bash|sh)\b|(^|\n)\s*(git|curl|grep|awk|sed|npm|docker|kubectl)\s+/m.test(
      code,
    )
  )
    return "Bash";
  if (/\b(fn\s+\w+\s*\(|let\s+mut\s+|use\s+[\w:]+;|println!\s*\()/.test(code))
    return "Rust";
  if (/\b(package\s+main|func\s+\w+\s*\(|fmt\.Print|:=)/.test(code))
    return "Go";
  if (
    /\b(interface|type)\s+\w+\s*(=|\{)|:\s*(string|number|boolean)\b|as\s+\w+/.test(
      code,
    )
  )
    return "TypeScript";
  if (/\b(const|let|var|function|async|await|console\.|=>|export)\b/.test(code))
    return "JavaScript";
  return null;
}
function relativeDate(timestamp) {
  if (!timestamp) return "not used yet";
  const h = Math.max(0, Math.floor((Date.now() - timestamp) / 3600000));
  return h < 1
    ? "just now"
    : h < 24
      ? `${h}h ago`
      : `${Math.floor(h / 24)}d ago`;
}
function showToast(message, error = false) {
  toastElement.textContent = message;
  toastElement.classList.toggle("error", error);
  toastElement.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastElement.classList.remove("show"), 3000);
}
function visible() {
  return filterAndSort(snippets, {
    filter: activeFilter,
    query: activeQuery,
    sort: sortMode,
  });
}

function renderLanguages() {
  const counts = {};
  snippets.forEach((s) => (counts[s.language] = (counts[s.language] || 0) + 1));
  $("#language-filters").innerHTML = Object.keys(counts)
    .sort()
    .map(
      (language) =>
        `<button class="language-item ${activeFilter === language ? "selected" : ""}" data-filter="${esc(language)}" type="button"><span class="language-dot" style="--dot-color:${colors[language] || "#aaa"}"></span>${esc(language)}<span class="language-count">${counts[language]}</span></button>`,
    )
    .join("");
  const groups = [
    ...new Set(snippets.map((s) => s.collection).filter(Boolean)),
  ].sort();
  $("#collection-filters").innerHTML =
    groups
      .map(
        (name) =>
          `<button class="language-item ${activeFilter === `collection:${name}` ? "selected" : ""}" data-filter="collection:${esc(name)}" type="button"><span class="nav-icon">▱</span>${esc(name)}<span class="language-count">${snippets.filter((s) => s.collection === name).length}</span></button>`,
      )
      .join("") ||
    `<span class="sidebar-hint">Add a collection while editing a snippet.</span>`;
  $("#collection-options").innerHTML = groups
    .map((name) => `<option value="${esc(name)}"></option>`)
    .join("");
}
function renderList() {
  const shown = visible();
  $("#all-count").textContent = snippets.length;
  $("#heading-count").textContent = snippets.length;
  $("#result-count").textContent =
    `${shown.length} ${shown.length === 1 ? "result" : "results"}`;
  const label =
    activeFilter === "all"
      ? "All snippets"
      : activeFilter === "favorites"
        ? "Favorites"
        : activeFilter === "recent"
          ? "Recently used"
          : activeFilter.startsWith("collection:")
            ? activeFilter.slice(11)
            : activeFilter;
  $("#current-filter").textContent = label;
  $("#page-title").innerHTML =
    `${esc(label)}<span class="heading-period">.</span>`;
  if (!shown.length) {
    const any = snippets.length > 0;
    listElement.innerHTML = `<div class="empty-state"><div class="empty-icon">${any ? "⌕" : "+"}</div><h2>${any ? "No snippets found" : "Your library is waiting"}</h2><p>${any ? "Try another search or choose a different filter." : "Save a useful command or code pattern. Your library stays on this device."}</p>${any ? "" : '<button class="primary-button" data-empty-add type="button">＋ Add your first snippet</button>'}</div>`;
    return;
  }
  listElement.innerHTML = shown
    .map(
      (
        s,
      ) => `<article class="snippet-card" data-open-id="${esc(s.id)}" tabindex="0" aria-label="Open ${esc(s.title)}">
    <div class="snippet-info"><div class="snippet-topline"><span class="language-pill" style="--pill-color:${colors[s.language] || "#b5ef72"}">${esc(s.language)}</span>${s.template ? '<span class="template-badge">Template</span>' : ""}<button class="copy-button" data-copy-id="${esc(s.id)}" aria-label="Copy ${esc(s.title)}" type="button">Copy code</button><button class="favorite-button ${s.favorite ? "is-favorite" : ""}" data-favorite-id="${esc(s.id)}" aria-label="${s.favorite ? "Remove from" : "Add to"} favorites" type="button">${s.favorite ? "★" : "☆"}</button></div>
    <h2 class="snippet-title">${esc(s.title)}</h2><p class="snippet-description">${esc((s.notes || "").split("\n")[0] || "No notes added yet.")}</p><div class="snippet-meta">${s.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join("")}${s.collection ? `<span class="collection-chip">${esc(s.collection)}</span>` : ""}<span class="updated-at">${s.lastUsedAt ? `Used ${relativeDate(s.lastUsedAt)}` : relativeDate(s.createdAt)}</span></div></div>
    <div class="code-preview" aria-label="Code preview">${s.code
      .split("\n")
      .slice(0, 7)
      .map(
        (line, i) =>
          `<div class="code-line"><span class="line-no">${i + 1}</span><span class="code-content">${highlight(line) || " "}</span></div>`,
      )
      .join("")}</div></article>`,
    )
    .join("");
}
function renderAll() {
  renderLanguages();
  renderList();
}
function renderMarkdown(markdown) {
  if (!markdown.trim())
    return '<span class="preview-placeholder">Live preview will appear here.</span>';
  return markdown
    .split("\n")
    .map((line) => {
      const safe = esc(line);
      if (/^### /.test(safe)) return `<h3>${safe.slice(4)}</h3>`;
      if (/^## /.test(safe)) return `<h2>${safe.slice(3)}</h2>`;
      if (/^# /.test(safe)) return `<h1>${safe.slice(2)}</h1>`;
      if (/^\s*[-*] /.test(safe))
        return `<ul><li>${safe.replace(/^\s*[-*] /, "")}</li></ul>`;
      return (
        safe
          .replace(/`([^`]+)`/g, "<code>$1</code>")
          .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
          .replace(/\*([^*]+)\*/g, "<em>$1</em>")
          .replace(
            /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
            '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
          ) || "<br>"
      );
    })
    .map((row) => (row.startsWith("<ul>") ? row : `<p>${row}</p>`))
    .join("");
}

function openEditor(snippet = null) {
  $("#snippet-form").reset();
  $("#snippet-id").value = snippet?.id || "";
  $("#snippet-title").value = snippet?.title || "";
  $("#snippet-language").value = snippet?.language || "JavaScript";
  $("#snippet-tags").value = snippet?.tags.join(", ") || "";
  $("#snippet-collection").value = snippet?.collection || "";
  $("#snippet-template").checked = snippet?.template || false;
  $("#snippet-code").value = snippet?.code || "";
  $("#snippet-notes").value = snippet?.notes || "";
  $("#editor-title").textContent = snippet ? "Edit snippet" : "New snippet";
  $("#delete-snippet").classList.toggle("hidden", !snippet);
  $("#markdown-preview").innerHTML = renderMarkdown(snippet?.notes || "");
  editorOverlay.classList.remove("hidden");
  $("#snippet-title").focus();
}
function closeEditor() {
  editorOverlay.classList.add("hidden");
  $("#add-snippet").focus();
}
function openPalette() {
  closeEditor();
  paletteOverlay.classList.remove("hidden");
  paletteInput.value = "";
  paletteSelection = 0;
  renderPalette();
  paletteInput.focus();
}
function closePalette() {
  paletteOverlay.classList.add("hidden");
  $("#open-search").focus();
}
function renderPalette() {
  const query = paletteInput.value.trim();
  paletteMatches = filterAndSort(snippets, { query, sort: "used" }).slice(
    0,
    12,
  );
  $("#palette-count").textContent = paletteMatches.length
    ? `· ${paletteMatches.length} results`
    : "";
  paletteResults.innerHTML = paletteMatches.length
    ? paletteMatches
        .map(
          (s, i) =>
            `<button class="palette-result ${i === paletteSelection ? "selected" : ""}" data-palette-index="${i}" type="button"><span class="result-icon">{ }</span><span class="result-copy"><span class="result-title">${esc(s.title)}</span><span class="result-detail">${esc(s.language)} · ${s.tags.map((t) => `#${esc(t)}`).join("  ")}</span></span><span class="result-arrow">↵</span></button>`,
        )
        .join("")
    : `<div class="palette-empty">${snippets.length ? "No matching snippets. Try a different search." : "No snippets yet. Add one to get started."}</div>`;
}
function copyText(text) {
  if (navigator.clipboard?.writeText)
    return navigator.clipboard.writeText(text);
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand?.("copy") === true;
  textarea.remove();
  return copied
    ? Promise.resolve()
    : Promise.reject(new Error("Clipboard access unavailable"));
}
async function copySnippet(snippet) {
  let code = snippet.code;
  if (snippet.template) {
    const names = [
      ...new Set([...code.matchAll(/\{([a-zA-Z][\w]*)\}/g)].map((m) => m[1])),
    ];
    for (const name of names) {
      const value = window.prompt(`Value for {${name}}`, name);
      if (value === null) return;
      code = code.replaceAll(`{${name}}`, value);
    }
  }
  try {
    await copyText(code);
    const next = snippets.map((s) =>
      s.id === snippet.id ? { ...s, lastUsedAt: Date.now() } : s,
    );
    persist(next);
    renderAll();
    showToast(`Copied “${snippet.title}”`);
  } catch (error) {
    console.error(error);
    showToast(
      "Clipboard access was denied. Use a secure browser context.",
      true,
    );
  }
}
function setFilter(filter) {
  activeFilter = filter;
  activeQuery = "";
  filterInput.value = "";
  document
    .querySelectorAll("[data-filter]")
    .forEach((b) => b.classList.toggle("active", b.dataset.filter === filter));
  renderAll();
}

$("#open-search").addEventListener("click", openPalette);
$("#add-snippet").addEventListener("click", () => openEditor());
$("#account-link").addEventListener("click", async event => {
  if (!currentUser || !supabaseClient) return;
  event.preventDefault();
  const { error } = await supabaseClient.auth.signOut();
  if (error) showToast(error.message || "Could not sign out.", true);
  else showToast("Signed out. Your local snippets are still here.");
});
$("#theme-toggle").addEventListener("click", () => {
  const light = document.documentElement.dataset.theme !== "light";
  document.documentElement.dataset.theme = light ? "light" : "dark";
  $("#theme-toggle span").textContent = light ? "Dark theme" : "Light theme";
  $("#theme-toggle").setAttribute(
    "aria-label",
    `Switch to ${light ? "dark" : "light"} theme`,
  );
  try {
    localStorage.setItem("snippet-vault-theme", light ? "light" : "dark");
  } catch {
    /* theme remains active until reload */
  }
});
let savedTheme = "dark";
try {
  savedTheme = localStorage.getItem("snippet-vault-theme") || "dark";
} catch {
  /* storage may be blocked for local files */
}
document.documentElement.dataset.theme = savedTheme;
$("#theme-toggle span").textContent =
  savedTheme === "light" ? "Dark theme" : "Light theme";
$("#export-snippets").addEventListener("click", () => {
  const blob = new Blob([exportBackup(snippets)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `snippet-vault-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Exported ${snippets.length} snippets`);
});
$("#import-snippets").addEventListener("click", () =>
  $("#import-file").click(),
);
$("#import-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  try {
    if (file.size > 20_000_000)
      throw new Error("Backup exceeds the 20 MB import limit.");
    const incoming = parseBackup(await file.text());
    const accepted = [];
    for (const item of incoming) {
      if (
        snippets.some((s) => isDuplicate(s, item)) ||
        accepted.some((s) => isDuplicate(s, item))
      )
        continue;
      const id =
        snippets.some((s) => s.id === item.id) ||
        accepted.some((s) => s.id === item.id)
          ? crypto.randomUUID()
          : item.id;
      accepted.push({ ...item, id });
    }
    if (!accepted.length) {
      showToast("All imported snippets already exist.");
      return;
    }
    if (persist([...accepted, ...snippets])) {
      setFilter("all");
      showToast(
        `Imported ${accepted.length}; skipped ${incoming.length - accepted.length} duplicates`,
      );
    }
  } catch (error) {
    console.error("Import failed:", error);
    showToast(
      error instanceof SyntaxError
        ? "That file is not valid JSON."
        : error.message || "Unable to import this file.",
      true,
    );
  }
});
$("#sort-select").addEventListener("change", (event) => {
  sortMode = event.target.value;
  renderList();
});
filterInput.addEventListener("input", () => {
  activeQuery = filterInput.value;
  renderList();
});
document.querySelectorAll(".side-section").forEach((section) =>
  section.addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (button) setFilter(button.dataset.filter);
  }),
);
listElement.addEventListener("click", async (event) => {
  if (event.target.closest("[data-empty-add]")) return openEditor();
  const copy = event.target.closest("[data-copy-id]");
  if (copy) {
    const s = snippets.find((x) => x.id === copy.dataset.copyId);
    if (s) await copySnippet(s);
    return;
  }
  const favorite = event.target.closest("[data-favorite-id]");
  if (favorite) {
    const next = snippets.map((s) =>
      s.id === favorite.dataset.favoriteId
        ? { ...s, favorite: !s.favorite }
        : s,
    );
    if (persist(next)) renderAll();
    return;
  }
  const card = event.target.closest("[data-open-id]");
  if (card) {
    const s = snippets.find((x) => x.id === card.dataset.openId);
    if (s) openEditor(s);
  }
});
listElement.addEventListener("keydown", (event) => {
  if (
    ["Enter", " "].includes(event.key) &&
    event.target.matches("[data-open-id]")
  ) {
    event.preventDefault();
    const s = snippets.find((x) => x.id === event.target.dataset.openId);
    if (s) openEditor(s);
  }
});
document
  .querySelectorAll("[data-close-editor]")
  .forEach((button) => button.addEventListener("click", closeEditor));
$("#snippet-notes").addEventListener("input", (event) => {
  $("#markdown-preview").innerHTML = renderMarkdown(event.target.value);
});
$("#snippet-code").addEventListener("input", (event) => {
  const language = detectLanguage(event.target.value);
  if (language) $("#snippet-language").value = language;
});
$("#snippet-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const id = $("#snippet-id").value,
    previous = snippets.find((s) => s.id === id);
  let snippet;
  try {
    snippet = normalizeSnippet({
      id: id || crypto.randomUUID(),
      title: $("#snippet-title").value.trim(),
      language: $("#snippet-language").value,
      tags: $("#snippet-tags").value.split(","),
      collection: $("#snippet-collection").value,
      template: $("#snippet-template").checked,
      code: $("#snippet-code").value,
      notes: $("#snippet-notes").value,
      favorite: previous?.favorite,
      createdAt: previous?.createdAt || Date.now(),
      updatedAt: Date.now(),
      lastUsedAt: previous?.lastUsedAt || 0,
    });
  } catch (error) {
    showToast(error.message, true);
    return;
  }
  const duplicate = snippets.find(
    (s) => s.id !== id && isDuplicate(s, snippet),
  );
  if (
    duplicate &&
    !window.confirm(`This matches “${duplicate.title}”. Save another copy?`)
  )
    return;
  const next = previous
    ? snippets.map((s) => (s.id === id ? snippet : s))
    : [snippet, ...snippets];
  if (persist(next)) {
    closeEditor();
    setFilter("all");
    showToast(previous ? "Snippet updated" : "Snippet saved");
  }
});
$("#delete-snippet").addEventListener("click", () => {
  const id = $("#snippet-id").value,
    s = snippets.find((x) => x.id === id);
  if (!s || !window.confirm(`Delete “${s.title}”? This cannot be undone.`))
    return;
  if (persist(snippets.filter((x) => x.id !== id))) {
    queueCloudDeletion(id);
    closeEditor();
    renderAll();
    showToast("Snippet deleted");
  }
});
paletteInput.addEventListener("input", () => {
  paletteSelection = 0;
  renderPalette();
});
function openPaletteSnippet(index) {
  const snippet = paletteMatches[index];
  if (!snippet) return;
  closePalette();
  openEditor(snippet);
}
paletteResults.addEventListener("click", (event) => {
  const result = event.target.closest("[data-palette-index]");
  if (result) openPaletteSnippet(Number(result.dataset.paletteIndex));
});
paletteInput.addEventListener("keydown", (event) => {
  if (!paletteMatches.length) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    paletteSelection =
      (paletteSelection +
        (event.key === "ArrowDown" ? 1 : -1) +
        paletteMatches.length) %
      paletteMatches.length;
    renderPalette();
  } else if (event.key === "Enter") {
    event.preventDefault();
    openPaletteSnippet(paletteSelection);
  }
});
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    paletteOverlay.classList.contains("hidden")
      ? openPalette()
      : closePalette();
    return;
  }
  if (event.key === "Escape") {
    if (!paletteOverlay.classList.contains("hidden")) closePalette();
    else if (!editorOverlay.classList.contains("hidden")) closeEditor();
  }
  if (
    event.key === "/" &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName) &&
    paletteOverlay.classList.contains("hidden")
  ) {
    event.preventDefault();
    filterInput.focus();
  }
});
paletteOverlay.addEventListener("click", (event) => {
  if (event.target === paletteOverlay) closePalette();
});
editorOverlay.addEventListener("click", (event) => {
  if (event.target === editorOverlay) closeEditor();
});
for (const overlay of [paletteOverlay, editorOverlay])
  overlay.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const items = [
      ...overlay.querySelectorAll(
        "button:not([hidden]), input:not([hidden]), textarea:not([hidden]), select:not([hidden])",
      ),
    ].filter((e) => e.offsetParent);
    if (!items.length) return;
    const first = items[0],
      last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
renderAll();
