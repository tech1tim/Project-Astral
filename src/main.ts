import "./style.css";

const navigation = [
  { id: "overview", label: "Overview", icon: "⌂" },
  { id: "knowledge", label: "Knowledge", icon: "▤" },
  { id: "library", label: "Library", icon: "▣" },
  { id: "maps", label: "Maps", icon: "⌖" },
  { id: "assistant", label: "Local AI", icon: "✳" },
  { id: "tools", label: "Tools", icon: "⌘" }
] as const;

type Section = typeof navigation[number]["id"];

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Application root element #app was not found.");

let activeSection: Section = "overview";

function render() {
  const active = navigation.find((item) => item.id === activeSection) ?? navigation[0];

  app.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <a class="brand" href="#" aria-label="Project Astral home">
          <span class="brand-mark">A</span>
          <span><strong>ASTRAL</strong><small>KNOWLEDGE SYSTEM</small></span>
        </a>
        <div class="sidebar-label">WORKSPACE</div>
        <nav aria-label="Main navigation">
          ${navigation.map((item) => `
            <button class="nav-item ${item.id === activeSection ? "active" : ""}" data-section="${item.id}">
              <span class="nav-icon">${item.icon}</span><span>${item.label}</span>
            </button>
          `).join("")}
        </nav>
        <div class="sidebar-bottom">
          <div class="connection"><span class="status-dot"></span><span><strong>Local workspace</strong><small>Designed for offline use</small></span></div>
          <button class="nav-item settings-button" data-section="settings"><span class="nav-icon">⚙</span><span>Settings</span></button>
        </div>
      </aside>
      <main class="main">
        <header class="topbar">
          <div class="breadcrumb">ASTRAL <span>/</span> <strong>${active.label.toUpperCase()}</strong></div>
          <div class="top-actions"><span class="offline-pill"><i></i> Offline-ready</span><button class="avatar" aria-label="User profile">U</button></div>
        </header>
        <section class="content">
          <div class="welcome-row">
            <div><p class="eyebrow">YOUR PERSONAL KNOWLEDGE SPACE</p><h1>${activeSection === "overview" ? "Explore your universe." : active.label}</h1><p class="lead">${activeSection === "overview" ? "A private home for knowledge, tools and discovery — even without an internet connection." : sectionDescription(activeSection)}</p></div>
            <div class="date-chip"><span class="date-orbit">✧</span><span><strong>ASTRAL CORE</strong><small>FOUNDATION BUILD · 0.1.0</small></span></div>
          </div>
          <div class="search-wrap">
            <span class="search-icon">⌕</span><input id="global-search" type="search" placeholder="Search your knowledge, library and tools…" aria-label="Search Project Astral" /><kbd>ENTER</kbd>
          </div>
          <div id="search-feedback" class="search-feedback" aria-live="polite"></div>
          <div class="section-heading"><div><p class="eyebrow">THE ASTRAL ECOSYSTEM</p><h2>Workspace modules</h2></div><span class="module-count">06 MODULES</span></div>
          <div class="module-grid">
            ${[
              ["knowledge", "▤", "Knowledge base", "Encyclopedias, articles and offline archives", "01"],
              ["library", "▣", "Digital library", "Books, manuals, PDFs and personal notes", "02"],
              ["maps", "⌖", "Offline maps", "Explore places and geographic information", "03"],
              ["assistant", "✳", "Local AI", "A private assistant powered by local models", "04"],
              ["tools", "⌘", "Utility tools", "A collection of practical everyday utilities", "05"],
              ["settings", "⚙", "System settings", "Storage, appearance and data management", "06"]
            ].map(([id, icon, title, description, number]) => `
              <button class="module-card" data-section="${id}">
                <span class="module-top"><span class="module-icon">${icon}</span><span class="module-number">${number}</span></span>
                <strong>${title}</strong><span class="module-description">${description}</span><span class="module-open">OPEN MODULE ↗</span>
              </button>
            `).join("")}
          </div>
          <div class="bottom-grid">
            <article class="panel"><div class="panel-heading"><h3>Built for independence</h3><span class="panel-symbol">◈</span></div><p>Astral is being designed around local-first storage. Your library and personal data should remain accessible on your own device, with no account or cloud connection required for core features.</p></article>
            <article class="panel system-panel"><div class="panel-heading"><h3>System status</h3><span class="status-tag">FOUNDATION</span></div><div class="status-line"><span>Application shell</span><strong class="ready">Ready</strong></div><div class="status-line"><span>Offline data engine</span><strong>Planned</strong></div><div class="status-line"><span>Local AI runtime</span><strong>Planned</strong></div></article>
          </div>
          <footer>PROJECT ASTRAL <span>·</span> OPEN KNOWLEDGE. LOCAL CONTROL.</footer>
        </section>
      </main>
    </div>`;

  app.querySelectorAll<HTMLElement>("[data-section]").forEach((element) => {
    element.addEventListener("click", () => {
      const section = element.dataset.section as Section | "settings";
      activeSection = section as Section;
      render();
    });
  });

  const search = app.querySelector<HTMLInputElement>("#global-search");
  const feedback = app.querySelector<HTMLDivElement>("#search-feedback");
  search?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !feedback || !search.value.trim()) return;
    feedback.textContent = `Search is ready for the knowledge index. The offline search engine will be added in a later stage. Query: “${search.value.trim()}”`;
  });
}

function sectionDescription(section: Section): string {
  const descriptions: Record<Section, string> = {
    overview: "Your personal knowledge space.",
    knowledge: "A home for encyclopedias, reference material and offline knowledge archives.",
    library: "Keep books, documents and learning resources together in your own library.",
    maps: "Explore geographic data and plan to navigate without a network connection.",
    assistant: "A private AI assistant designed to run with local models on your hardware.",
    tools: "Useful utilities that work locally and respect your privacy."
  };
  return descriptions[section] ?? "Manage your Project Astral workspace.";
}

render();
