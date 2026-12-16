// SQLite Explorer navigation + module card entries.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/57
//
// Exported separately from modules-extra.ts so this prototype can ship on
// its own branch without modifying the parent PR's modules-extra.ts.
// The integration script (scripts/integrate_sqlite_explorer.py) wires
// these into main.ts via spread.

export interface NavEntry {
  id: string;
  label: string;
  icon: string;
}

export interface ModuleCard {
  id: string;
  label: string;
  title: string;
  icon: string;
  description: string;
  detail: string;
  features: string[];
  status: string;
}

export type SqliteSection = "sqlite-explorer";

export const SQLITE_NAVIGATION: NavEntry[] = [
  { id: "sqlite-explorer", label: "SQLite", icon: "\u25a4" },
];

export const SQLITE_MODULES: ModuleCard[] = [
  { id: "sqlite-explorer", label: "SQLite", title: "SQLite Explorer", icon: "\u25a4", description: "Open and query any .db file locally via sql.js.", detail: "Drag-drop a .db / .sqlite / .sqlite3 file. Browse tables, paginate rows, run SQL, and export results as CSV or JSON. Read-only by default with an opt-in write toggle. Reuses the existing sql.js dependency from the Maps module — no new deps.", features: ["Browse tables + paginated rows", "SQL console with Ctrl+Enter execute", "Export query results as CSV or JSON", "Optional write mode with explicit opt-in"], status: "In development" },
];
