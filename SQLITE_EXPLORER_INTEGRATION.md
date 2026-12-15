# SQLite Explorer integration

This branch (`feat/sqlite-explorer`, off `feat/command-palette`) ships:

- `src/sqlite-explorer.ts` — full SQLite Explorer implementation: file
  loading via sql.js, table introspection, paginated row browsing, SQL
  console with read-only-by-default + opt-in writes, CSV/JSON export,
  recent-query persistence.
- `src/sqlite-explorer-modules.ts` — `SQLITE_NAVIGATION`, `SQLITE_MODULES`,
  and `SqliteSection` type for spread-into `main.ts`.
- Tracking: #57

`src/main.ts` is **not** modified on this branch, for the same reason as
the parent PRs: the file is ~1808 lines / ~188 KB and the GitHub MCP
file-write tools require the full file content inline in one call.

To wire the SQLite Explorer into `main.ts`, apply the integration script
`scripts/integrate_sqlite_explorer.py` (shipped on this branch):

```bash
git checkout feat/sqlite-explorer
python3 scripts/integrate_sqlite_explorer.py
npm run build
git add src/main.ts
git commit -m "Wire SQLite Explorer into main.ts"
```

The script applies 7 surgical edits (all additions):

1. Import the SQLite Explorer module + nav/modules entries.
2. Extend the Section type union with `SqliteSection`.
3. Spread `SQLITE_NAVIGATION` into the `navigation` array (after the
   `EXTRA_NAVIGATION` spread if present, otherwise after the `monitor` entry).
4. Spread `SQLITE_MODULES` into the `modules` array (after the
   `EXTRA_MODULES` spread if present, otherwise after the `tools` entry).
5. Add `sqliteExplorerState` near the other state vars.
6. Dispatch `renderModule("sqlite-explorer")` to `renderSqliteExplorerPage`.
7. Bind SQLite Explorer events in `render()` and refresh on navigation.

The script is idempotent-safe: it errors out if any anchor is missing
rather than double-applying. Tested locally against both the pristine
`main.ts` and the post-`offline-modules-expansion` `main.ts`.

## Once wired

A new "SQLite" entry appears in the sidebar between Monitor and Translate.
Click it to open the Explorer. Drag-drop a `.db` file to load it. Tables
appear with row counts; click a table to browse rows with pagination.
The SQL console accepts any read-only query (SELECT, WITH, EXPLAIN, PRAGMA)
or, with the "Allow writes" toggle on, INSERT/UPDATE/DELETE/DDL.

Query results can be exported as CSV or JSON with one click.
