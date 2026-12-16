// Astral Search Page -- Google-style UI for the unified search engine.
// Renders a search bar + results list with snippets, filters, and keyboard nav.

import { executeSearch, getFilteredResults, moveSelection, activateSelected, type SearchState, type SearchContext, type SearchResult, type SearchResultKind } from "./astral-search";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));
}

const KIND_ICONS: Record<SearchResultKind, string> = {
  document: "\u25a4",
  place: "\u2316",
  tag: "\u2318",
  message: "\u2709",
};

export function renderSearchPage(state: SearchState): string {
  const hasQuery = state.query.trim().length > 0;
  if (!hasQuery) {
    return renderSearchHomepage(state);
  }
  return renderSearchResults(state);
}

function renderSearchHomepage(state: SearchState): string {
  const recentSearches = state.history.slice(0, 8).map((q) => `<button type="button" class="small-action" data-action="search-recent" data-query="${escapeHtml(q)}">${escapeHtml(q)}</button>`).join("");
  return `<div class="search-homepage">
    <div class="search-homepage-center">
      <div class="search-logo">\u2317</div>
      <h1>Astral Search</h1>
      <p class="lead">Search across your documents, notes, places, tags, and messages.</p>
      <form id="search-form" class="search-form">
        <input id="search-input" type="search" value="${escapeHtml(state.query)}" placeholder="Search Astral\u2026" autocomplete="off" autofocus />
        <button type="submit" class="primary-button">Search</button>
      </form>
      ${recentSearches ? `<div class="search-recent"><strong>Recent:</strong>${recentSearches}</div>` : ""}
    </div>
  </div>`;
}

function renderSearchResults(state: SearchState): string {
  const filtered = getFilteredResults(state);
  const allCount = state.results.length;
  const docCount = state.results.filter((r) => r.kind === "document").length;
  const placeCount = state.results.filter((r) => r.kind === "place").length;
  const tagCount = state.results.filter((r) => r.kind === "tag").length;
  const msgCount = state.results.filter((r) => r.kind === "message").length;

  const filterButtons = [
    { id: "all" as const, label: `All (${allCount})`, count: allCount },
    { id: "document" as const, label: `Documents (${docCount})`, count: docCount },
    { id: "place" as const, label: `Places (${placeCount})`, count: placeCount },
    { id: "tag" as const, label: `Tags (${tagCount})`, count: tagCount },
    { id: "message" as const, label: `Messages (${msgCount})`, count: msgCount },
  ].map((f) => `<button type="button" class="small-action ${state.filter === f.id ? "active" : ""}" data-action="search-filter" data-filter="${f.id}" ${f.count === 0 ? "disabled" : ""}>${f.label}</button>`).join("");

  const resultsHtml = filtered.length
    ? filtered.map((r, i) => renderResultRow(r, i, i === state.selectedIndex)).join("")
    : state.busy
      ? '<div class="search-empty"><span class="loading-ring"></span><strong>Searching\u2026</strong></div>'
      : renderNoResults(state);

  return `<div class="search-results-page">
    <form id="search-form" class="search-form search-form-compact">
      <input id="search-input" type="search" value="${escapeHtml(state.query)}" placeholder="Search Astral\u2026" autocomplete="off" />
      <button type="submit" class="primary-button">Search</button>
      <button type="button" class="small-action" data-action="search-clear">Clear</button>
    </form>
    <div class="search-filters">${filterButtons}</div>
    <div class="search-results-list" role="listbox">${resultsHtml}</div>
    ${filtered.length ? `<div class="search-results-footer">${filtered.length} result(s) \u00b7 Use \u2191\u2193 to navigate, Enter to open</div>` : ""}
  </div>`;
}

function renderResultRow(result: SearchResult, index: number, selected: boolean): string {
  return `<article class="search-result-row ${selected ? "selected" : ""}" role="option" aria-selected="${selected}" data-action="search-activate" data-index="${index}">
    <div class="result-icon">${KIND_ICONS[result.kind]}</div>
    <div class="result-body">
      <div class="result-title-row"><strong>${escapeHtml(result.title)}</strong><span class="result-source">${escapeHtml(result.sourceLabel)}</span></div>
      <p class="result-snippet">${escapeHtml(result.snippet)}</p>
    </div>
  </article>`;
}

function renderNoResults(state: SearchState): string {
  const suggestions = state.suggestions.length
    ? `<div class="search-suggestions"><strong>Did you mean:</strong>${state.suggestions.map((s) => `<button type="button" class="small-action" data-action="search-recent" data-query="${escapeHtml(s)}">${escapeHtml(s)}</button>`).join("")}</div>`
    : "";
  return `<div class="search-empty"><strong>No results for "${escapeHtml(state.query)}".</strong><p>Try different keywords, or check your spelling.</p>${suggestions}</div>`;
}

export function bindSearchEvents(state: SearchState, ctx: SearchContext): void {
  const form = ctx.app.querySelector<HTMLFormElement>("#search-form");
  const input = ctx.app.querySelector<HTMLInputElement>("#search-input");
  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    state.query = input?.value ?? "";
    void executeSearch(state, ctx);
  });
  input?.addEventListener("input", (event) => {
    state.query = (event.currentTarget as HTMLInputElement).value;
  });
  input?.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") { event.preventDefault(); moveSelection(state, 1, ctx); }
    else if (event.key === "ArrowUp") { event.preventDefault(); moveSelection(state, -1, ctx); }
    else if (event.key === "Enter" && state.results.length) { event.preventDefault(); activateSelected(state, ctx); }
  });

  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="search-filter"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filter = btn.dataset.filter as SearchResultKind | "all";
      state.selectedIndex = 0;
      ctx.render();
    });
  });

  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="search-recent"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      state.query = btn.dataset.query ?? "";
      void executeSearch(state, ctx);
    });
  });

  ctx.app.querySelector<HTMLButtonElement>('[data-action="search-clear"]')?.addEventListener("click", () => {
    state.query = "";
    state.results = [];
    state.suggestions = [];
    state.selectedIndex = 0;
    ctx.render();
  });

  ctx.app.querySelectorAll<HTMLElement>('[data-action="search-activate"]').forEach((el) => {
    el.addEventListener("click", () => {
      const idx = Number(el.dataset.index);
      if (Number.isInteger(idx)) {
        state.selectedIndex = idx;
        activateSelected(state, ctx);
      }
    });
  });
}
