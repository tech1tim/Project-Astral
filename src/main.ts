import "./style.css";

type Section = "overview" | "knowledge" | "library" | "maps" | "assistant" | "tools" | "settings" | "about";
type Theme = "dark" | "light";

interface ModuleInfo {
  id: Exclude<Section, "overview" | "settings" | "about">;
  label: string;
  title: string;
  icon: string;
  description: string;
  detail: string;
  features: string[];
  status: "Planned" | "In development";
}

const navigation: Array<{ id: Section; label: string; icon: string }> = [
  { id: "overview", label: "Overview", icon: "⌂" },
  { id: "knowledge", label: "Knowledge", icon: "▤" },
  { id: "library", label: "Library", icon: "▣" },
  { id: "maps", label: "Maps", icon: "⌖" },
  { id: "assistant", label: "Local AI", icon: "✳" },
  { id: "tools", label: "Tools", icon: "⌘" }
];

const modules: ModuleInfo[] = [
  { id: "knowledge", label: "Knowledge", title: "Knowledge base", icon: "▤", description: "Encyclopedias, articles and offline archives.", detail: "Build a searchable personal reference collection with downloadable knowledge packs and locally indexed material.", features: ["Offline encyclopedia packs", "Full-text local search", "Source and citation details", "Import and manage knowledge archives"], status: "Planned" },
  { id: "library", label: "Library", title: "Digital library", icon: "▣", description: "Books, manuals, PDFs and personal notes.", detail: "Organize your reading and reference material in a private library stored on your device.", features: ["EPUB, PDF and plain-text collection", "Bookmarks and reading progress", "Collections, tags and notes", "Import and export your library"], status: "Planned" },
  { id: "maps", label: "Maps", title: "Offline maps", icon: "⌖", description: "Explore places and geographic information.", detail: "Keep useful geographic data available when a network connection is unavailable.", features: ["Downloadable map regions", "Place search from local data", "Saved places and lists", "Offline route planning"], status: "Planned" },
  { id: "assistant", label: "Local AI", title: "Local AI assistant", icon: "✳", description: "A private assistant powered by local models.", detail: "Connect an optional local inference runtime and work with your own documents without sending them to a cloud service.", features: ["Optional local model connection", "Ask questions about imported files", "Private conversation history", "Model and resource controls"], status: "Planned" },
  { id: "tools", label: "Tools", title: "Utility tools", icon: "⌘", description: "A collection of practical everyday utilities.", detail: "A modular toolbox for common tasks, designed to work locally wherever possible.", features: ["Text and data utilities", "Archive and checksum helpers", "Unit and format converters", "Extensible tool catalogue"], status: "Planned" }
];

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Application root element #app was not found.");

const STORAGE_THEME = "astral-theme";
let activeSection: Section = "overview";
let searchQuery = "";
let theme: Theme = readTheme();

function readTheme(): Theme {
  try {
    return localStorage.getItem(STORAGE_THEME) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

function saveTheme(nextTheme: Theme): void {
  theme = nextTheme;
  try {
    localStorage.setItem(STORAGE_THEME, theme);
  } catch {
    // The app remains usable when browser storage is unavailable.
  }
}

function escapeHtml(value: string): string {
  const entities: Record<string, string> = {
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  };
  return value.replace(/[&<>"']/g, (character) => entities[character] ?? character);
}

function activeLabel(): string {
  return navigation.find((item) => item.id === activeSection)?.label
    ?? (activeSection === "settings" ? "Settings" : activeSection === "about" ? "About Astral" : "Overview");
}

function renderSidebar(): string {
  return `
    <aside class="sidebar">
      <a class="brand" href="#overview" data-section="overview" aria-label="Project Astral home">
        <span class="brand-mark">A</span>
        <span class="brand-copy"><strong>ASTRAL</strong><small>KNOWLEDGE SYSTEM</small></span>
      </a>
      <div class="sidebar-label">WORKSPACE</div>
      <nav class="primary-nav" aria-label="Main navigation">
        ${navigation.map((item) => `
          <button class="nav-item ${item.id === activeSection ? "active" : ""}" data-section="${item.id}" ${item.id === activeSection ? 'aria-current="page"' : ""}>
            <span class="nav-icon" aria-hidden="true">${item.icon}</span><span>${item.label}</span>
          </button>
        `).join("")}
      </nav>
      <div class="sidebar-bottom">
        <div class="connection"><span class="status-dot"></span><span><strong>Local workspace</strong><small>No account required</small></span></div>
        <button class="nav-item ${activeSection === "settings" ? "active" : ""}" data-section="settings" ${activeSection === "settings" ? 'aria-current="page"' : ""}><span class="nav-icon">⚙</span><span>Settings</span></button>
        <button class="nav-item ${activeSection === "about" ? "active" : ""}" data-section="about" ${activeSection === "about" ? 'aria-current="page"' : ""}><span class="nav-icon">ⓘ</span><span>About Astral</span></button>
      </div>
    </aside>`;
}

function renderOverview(): string {
  return `
    <div class="welcome-row">
      <div><p class="eyebrow">YOUR PERSONAL KNOWLEDGE SPACE</p><h1>Explore your universe.</h1><p class="lead">A private home for knowledge, tools and discovery — built to work offline as the platform grows.</p></div>
      <div class="date-chip"><span class="date-orbit">✧</span><span><strong>ASTRAL CORE</strong><small>FOUNDATION BUILD · 0.1.0</small></span></div>
    </div>
    <div class="search-wrap"><span class="search-icon" aria-hidden="true">⌕</span><input id="global-search" type="search" value="${escapeHtml(searchQuery)}" placeholder="Search modules and features…" aria-label="Search Project Astral modules" autocomplete="off" /><kbd>CTRL K</kbd></div>
    <div id="search-results" class="search-results" aria-live="polite">${renderSearchResults()}</div>
    <div class="section-heading"><div><p class="eyebrow">THE ASTRAL ECOSYSTEM</p><h2>Workspace modules</h2></div><span class="module-count">05 MODULES</span></div>
    <div class="module-grid">
      ${modules.map((module, index) => `
        <button class="module-card" data-section="${module.id}">
          <span class="module-top"><span class="module-icon">${module.icon}</span><span class="module-number">0${index + 1}</span></span>
          <strong>${module.title}</strong><span class="module-description">${module.description}</span><span class="module-open">EXPLORE MODULE ↗</span>
        </button>`).join("")}
    </div>
    <div class="bottom-grid">
      <article class="panel"><div class="panel-heading"><h3>Built for independence</h3><span class="panel-symbol">◈</span></div><p>Astral is being designed around local-first storage. Your library and personal data should remain accessible on your own device, with no account or cloud connection required for core features.</p></article>
      <article class="panel system-panel"><div class="panel-heading"><h3>Development status</h3><span class="status-tag">FOUNDATION</span></div><div class="status-line"><span>Application shell</span><strong class="ready">Ready</strong></div><div class="status-line"><span>Offline content engine</span><strong>Planned</strong></div><div class="status-line"><span>Local AI runtime</span><strong>Planned</strong></div></article>
    </div>`;
}

function renderSearchResults(): string {
  const query = searchQuery.trim().toLocaleLowerCase();
  if (!query) return "";
  const matches = modules.filter((module) =>
    [module.title, module.label, module.description, module.detail, ...module.features].join(" ").toLocaleLowerCase().includes(query)
  );
  if (!matches.length) return '<div class="search-empty">No matching modules. Try a different keyword.</div>';
  return `<div class="search-result-list">${matches.map((module) => `
    <button class="search-result" data-section="${module.id}"><span class="result-icon">${module.icon}</span><span><strong>${module.title}</strong><small>${module.description}</small></span><span class="result-arrow">↗</span></button>
  `).join("")}</div>`;
}

function renderModule(module: ModuleInfo): string {
  return `
    <div class="page-heading"><div><p class="eyebrow">ASTRAL MODULE / ${module.label.toUpperCase()}</p><h1>${module.title}</h1><p class="lead">${module.detail}</p></div><span class="module-icon large-icon">${module.icon}</span></div>
    <div class="module-status-banner"><span class="status-dot muted-dot"></span><span><strong>${module.status}</strong><small>This module is part of the product roadmap. Its full functionality has not been implemented yet.</small></span></div>
    <div class="section-heading"><div><p class="eyebrow">PLANNED CAPABILITIES</p><h2>What this module will include</h2></div></div>
    <div class="feature-grid">${module.features.map((feature, index) => `<article class="feature-card"><span class="feature-index">0${index + 1}</span><strong>${feature}</strong></article>`).join("")}</div>
    <div class="panel roadmap-note"><div class="panel-heading"><h3>Designed for offline use</h3><span class="panel-symbol">◈</span></div><p>Future releases will add local data sources and clear import controls. Astral will identify which features need an internet connection and which can work entirely on your device.</p><button class="text-button" data-section="overview">← Back to overview</button></div>`;
}

function renderSettings(): string {
  return `
    <div class="page-heading"><div><p class="eyebrow">PREFERENCES</p><h1>Settings</h1><p class="lead">Adjust the appearance and basic behaviour of this Project Astral workspace.</p></div><span class="module-icon large-icon">⚙</span></div>
    <section class="settings-section"><div class="settings-section-heading"><h2>Appearance</h2><p>These preferences are stored locally in this browser.</p></div>
      <div class="setting-row"><div><strong>Colour theme</strong><small>Choose the interface appearance.</small></div><div class="theme-options"><button class="theme-choice ${theme === "dark" ? "selected" : ""}" data-theme="dark" aria-pressed="${theme === "dark"}">☾ Dark</button><button class="theme-choice ${theme === "light" ? "selected" : ""}" data-theme="light" aria-pressed="${theme === "light"}">☼ Light</button></div></div>
    </section>
    <section class="settings-section"><div class="settings-section-heading"><h2>Privacy and storage</h2><p>Current foundation build information.</p></div>
      <div class="setting-row"><div><strong>Local preference storage</strong><small>Only the theme choice is saved by this interface.</small></div><span class="setting-value">Browser storage</span></div>
      <div class="setting-row"><div><strong>Account connection</strong><small>No account or cloud login is used.</small></div><span class="setting-value positive">Not required</span></div>
      <div class="setting-row"><div><strong>Offline content database</strong><small>Local content indexing is planned for a later stage.</small></div><span class="setting-value">Not implemented</span></div>
    </section>
    <div class="settings-footnote">Changing the theme takes effect immediately. Clearing this browser's site data will reset the saved preference.</div>`;
}

function renderAbout(): string {
  return `
    <div class="page-heading"><div><p class="eyebrow">PROJECT INFORMATION</p><h1>About Astral</h1><p class="lead">An advanced, offline-first knowledge and information platform for people who want their tools and reference material close at hand.</p></div><span class="brand-mark about-mark">A</span></div>
    <div class="about-grid"><article class="panel"><p class="eyebrow">MISSION</p><h2>Knowledge without dependency.</h2><p>Project Astral aims to unite offline knowledge, a personal digital library, maps, optional local AI and practical utilities in one coherent application.</p></article><article class="panel"><p class="eyebrow">BUILD INFORMATION</p><h2>Foundation · 0.1.0</h2><div class="status-line"><span>Web interface</span><strong class="ready">Foundation added</strong></div><div class="status-line"><span>Desktop shell</span><strong>Initial setup</strong></div><div class="status-line"><span>Knowledge modules</span><strong>Roadmap</strong></div></article></div>
    <div class="panel roadmap-note"><h3>Open development</h3><p>Astral is being developed as an open project. Features will be delivered incrementally, and unfinished modules will be labelled honestly rather than presented as working software.</p><a class="text-button external-link" href="https://github.com/tech1tim/Project-Astral" target="_blank" rel="noreferrer">View the GitHub repository ↗</a></div>`;
}

function renderPage(): string {
  if (activeSection === "overview") return renderOverview();
  if (activeSection === "settings") return renderSettings();
  if (activeSection === "about") return renderAbout();
  const module = modules.find((item) => item.id === activeSection);
  return module ? renderModule(module) : renderOverview();
}

function render(): void {
  document.documentElement.dataset.theme = theme;
  const title = activeLabel();
  app!.innerHTML = `
    <a class="skip-link" href="#main-content">Skip to content</a>
    <div class="shell">
      ${renderSidebar()}
      <main class="main" id="main-content">
        <header class="topbar">
          <div class="breadcrumb">ASTRAL <span>/</span> <strong>${title.toUpperCase()}</strong></div>
          <div class="top-actions"><span class="offline-pill"><i></i> Local-first design</span><button class="theme-toggle" data-action="toggle-theme" aria-label="Switch to ${theme === "dark" ? "light" : "dark"} theme" title="Toggle theme">${theme === "dark" ? "☼" : "☾"}</button><span class="avatar" aria-label="Project Astral">A</span></div>
        </header>
        <section class="content">${renderPage()}<footer>PROJECT ASTRAL <span>·</span> OPEN KNOWLEDGE. LOCAL CONTROL.</footer></section>
      </main>
    </div>`;

  app!.querySelectorAll<HTMLElement>("[data-section]").forEach((element) => {
    element.addEventListener("click", (event) => {
      event.preventDefault();
      const next = element.dataset.section as Section | undefined;
      if (!next) return;
      activeSection = next;
      searchQuery = "";
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  app!.querySelectorAll<HTMLButtonElement>("[data-theme]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.dataset.theme;
      if (next !== "dark" && next !== "light") return;
      saveTheme(next);
      render();
    });
  });

  app!.querySelector<HTMLButtonElement>('[data-action="toggle-theme"]')?.addEventListener("click", () => {
    saveTheme(theme === "dark" ? "light" : "dark");
    render();
  });

  const search = app!.querySelector<HTMLInputElement>("#global-search");
  search?.addEventListener("input", () => {
    searchQuery = search.value;
    const results = app!.querySelector<HTMLDivElement>("#search-results");
    if (results) results.innerHTML = renderSearchResults();
    bindSearchResultClicks();
  });
  bindSearchResultClicks();
}

function bindSearchResultClicks(): void {
  app!.querySelectorAll<HTMLButtonElement>(".search-result").forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.dataset.section as Section | undefined;
      if (!next) return;
      activeSection = next;
      searchQuery = "";
      render();
    });
  });
}

document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    const search = app!.querySelector<HTMLInputElement>("#global-search");
    if (search) {
      event.preventDefault();
      search.focus();
    }
  }
  if (event.key === "Escape" && searchQuery) {
    searchQuery = "";
    const search = app!.querySelector<HTMLInputElement>("#global-search");
    if (search) {
      search.value = "";
      const results = app!.querySelector<HTMLDivElement>("#search-results");
      if (results) results.innerHTML = "";
      search.focus();
    }
  }
});

render();
