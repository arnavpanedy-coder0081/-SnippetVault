# Feature guide

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Ctrl/⌘ + K | Open or close the command palette |
| ↑ / ↓ | Move through palette results |
| Enter | Open the selected snippet |
| Escape | Close the current dialog |
| / | Focus the library filter |
| Tab / Shift + Tab | Move through controls; dialogs keep focus inside |

## Templates

Mark a snippet as **Use as a template** and include named placeholders such as `{endpoint}` in the code. Copying asks for each unique placeholder and substitutes the entered text for that copy. Stored template source is unchanged.

## Backup format

Exports use a JSON object with `format: "snippet-vault"`, `version: 2`, an `exportedAt` timestamp, and a `snippets` array. Each snippet has an id, title, language, tags, code, notes, favorite state, collection, template flag, and created, updated, and last-used timestamps. Version 1 backups and raw arrays are accepted for migration.

Imports are limited to 20 MB and 10,000 records. Titles, language, and non-empty code are required. Text lengths and tag counts are bounded. Entries with the same title (case-insensitive) and exact code as an existing or earlier imported entry are skipped. Colliding IDs are replaced during import.

## Recovery limits

Free accounts do not have a server-side copy. Vault Pro syncs to the configured Supabase project. If browser storage is unavailable or full, local edits cannot be saved. When existing data cannot be parsed, SnippetVault displays starter content and reports the read error; it does not overwrite the unreadable stored value automatically. Export backups to another location for recovery.
