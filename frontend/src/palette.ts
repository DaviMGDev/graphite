import { escapeHtml } from "./markdown.js";
import { trapTabKey } from "./overlay.js";

export interface PaletteItem {
  id: string;
  label: string;
  group: string;
  keywords?: string;
  shortcut?: string;
  active?: boolean;
  badge?: string;
  action?: () => void;
  children?: () => PalettePage;
  onPreview?: () => void;
}

export interface PalettePage {
  title?: string;
  placeholder?: string;
  items: PaletteItem[];
  onCancel?: () => void;
}

interface ScoredItem {
  item: PaletteItem;
  score: number;
  matches: number[];
}

const MAX_RECENT = 6;
const recentIds: string[] = [];

let paletteBackdrop: HTMLElement | null = null;
let previousFocus: HTMLElement | null = null;
let activeCancelStack: Array<() => void> = [];

export function isCommandPaletteOpen(): boolean {
  return paletteBackdrop !== null;
}

export function closeCommandPalette(opts?: { restoreFocus?: boolean; committed?: boolean }): void {
  if (!paletteBackdrop) return;
  const committed = Boolean(opts?.committed);
  const restoreFocus = opts?.restoreFocus !== false;

  if (!committed) {
    for (let i = activeCancelStack.length - 1; i >= 0; i--) {
      activeCancelStack[i]();
    }
  }
  activeCancelStack = [];

  paletteBackdrop.remove();
  paletteBackdrop = null;

  const target = previousFocus;
  previousFocus = null;
  if (restoreFocus && target && document.contains(target)) {
    target.focus({ preventScroll: true });
  }
}

function recordRecent(id: string): void {
  const existing = recentIds.indexOf(id);
  if (existing !== -1) recentIds.splice(existing, 1);
  recentIds.unshift(id);
  if (recentIds.length > MAX_RECENT) recentIds.length = MAX_RECENT;
}

function fold(str: string): string {
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function fuzzyScore(label: string, query: string, haystack: string): { score: number; matches: number[] } | null {
  const q = fold(query);
  if (!q) return { score: 0, matches: [] };
  const l = fold(label);

  // Exact prefix on label
  if (l.startsWith(q)) {
    const matches = Array.from({ length: q.length }, (_, i) => i);
    return { score: 1000 - l.length, matches };
  }

  // Contiguous substring on label
  const subIdx = l.indexOf(q);
  if (subIdx !== -1) {
    const matches = Array.from({ length: q.length }, (_, i) => subIdx + i);
    const wordBonus = subIdx === 0 || /[\s\-_/:]/.test(l[subIdx - 1]) ? 120 : 0;
    return { score: 700 + wordBonus - subIdx * 2 - l.length * 0.1, matches };
  }

  // Fuzzy subsequence on label
  const matches: number[] = [];
  let qi = 0;
  let score = 0;
  let lastMatch = -2;
  for (let li = 0; li < l.length && qi < q.length; li++) {
    if (l[li] === q[qi]) {
      matches.push(li);
      score += 10;
      if (li === lastMatch + 1) score += 15;
      if (li === 0 || /[\s\-_/:]/.test(l[li - 1])) score += 20;
      lastMatch = li;
      qi++;
    }
  }
  if (qi === q.length) {
    return { score: 300 + score - l.length * 0.2, matches };
  }

  // Fallback substring check on group / keywords / shortcut
  const h = fold(haystack);
  if (h.includes(q)) {
    return { score: 150 - h.indexOf(q) * 0.1, matches: [] };
  }

  return null;
}

function highlightLabel(label: string, matches: number[]): string {
  if (matches.length === 0) return escapeHtml(label);
  const matchSet = new Set(matches);
  let out = "";
  let i = 0;
  while (i < label.length) {
    if (matchSet.has(i)) {
      let j = i;
      while (j < label.length && matchSet.has(j)) j++;
      out += `<mark class="palette-hl">${escapeHtml(label.slice(i, j))}</mark>`;
      i = j;
    } else {
      let j = i;
      while (j < label.length && !matchSet.has(j)) j++;
      out += escapeHtml(label.slice(i, j));
      i = j;
    }
  }
  return out;
}

export function openCommandPalette(rootInput: PaletteItem[] | PalettePage): void {
  if (paletteBackdrop) {
    closeCommandPalette({ restoreFocus: true, committed: false });
    return;
  }

  const rootPage: PalettePage = Array.isArray(rootInput)
    ? { placeholder: "Digite um comando, tema ou nome de aba…", items: rootInput }
    : rootInput;

  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop palette-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-label", "Paleta de comandos");

  const panel = document.createElement("div");
  panel.className = "palette-panel";

  const headerBar = document.createElement("div");
  headerBar.className = "palette-header-bar";
  headerBar.hidden = true;

  const backBtn = document.createElement("button");
  backBtn.type = "button";
  backBtn.className = "palette-back-btn";
  backBtn.textContent = "← Voltar";

  const headerTitle = document.createElement("span");
  headerTitle.className = "palette-header-title";
  headerBar.append(backBtn, headerTitle);

  const input = document.createElement("input");
  input.type = "text";
  input.className = "palette-input";
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "true");
  input.setAttribute("aria-controls", "palette-list");
  input.setAttribute("aria-label", "Buscar comandos");

  const list = document.createElement("div");
  list.className = "palette-list";
  list.id = "palette-list";
  list.setAttribute("role", "listbox");

  const footer = document.createElement("div");
  footer.className = "palette-footer";
  footer.innerHTML =
    `<span><kbd>↑↓</kbd> navegar</span>` +
    `<span><kbd>Enter</kbd> selecionar</span>` +
    `<span><kbd>Backspace</kbd> voltar</span>` +
    `<span><kbd>Esc</kbd> fechar</span>`;

  panel.append(headerBar, input, list, footer);
  backdrop.appendChild(panel);
  (document.getElementById("modal-root") ?? document.body).appendChild(backdrop);
  paletteBackdrop = backdrop;

  const pageStack: PalettePage[] = [rootPage];
  activeCancelStack = rootPage.onCancel ? [rootPage.onCancel] : [];
  let filtered: ScoredItem[] = [];
  let activeIdx = 0;

  const currentPage = (): PalettePage => pageStack[pageStack.length - 1];

  const syncHeader = (): void => {
    const page = currentPage();
    if (pageStack.length > 1) {
      headerBar.hidden = false;
      headerTitle.textContent = page.title ?? "";
    } else {
      headerBar.hidden = true;
    }
    input.placeholder = page.placeholder ?? "Digite um comando…";
  };

  const triggerPreview = (): void => {
    const entry = filtered[activeIdx]?.item;
    if (entry?.onPreview) {
      entry.onPreview();
    }
  };

  const updateActiveVisual = (): void => {
    const buttons = list.querySelectorAll<HTMLButtonElement>(".palette-item");
    buttons.forEach((btn, i) => {
      const isAct = i === activeIdx;
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-selected", String(isAct));
      if (isAct) {
        input.setAttribute("aria-activedescendant", btn.id);
        btn.scrollIntoView({ block: "nearest" });
      }
    });
    if (buttons.length === 0) {
      input.removeAttribute("aria-activedescendant");
    }
  };

  const render = (): void => {
    const page = currentPage();
    const q = input.value.trim();
    const isRoot = pageStack.length === 1;

    if (!q) {
      const ordered = [...page.items];
      if (isRoot && recentIds.length > 0) {
        ordered.sort((a, b) => {
          const ia = recentIds.indexOf(a.id);
          const ib = recentIds.indexOf(b.id);
          if (ia !== -1 && ib !== -1) return ia - ib;
          if (ia !== -1) return -1;
          if (ib !== -1) return 1;
          return 0;
        });
      }
      filtered = ordered.map((item) => ({ item, score: 0, matches: [] }));
    } else {
      const scored: ScoredItem[] = [];
      for (const item of page.items) {
        const hay = `${item.group} ${item.keywords ?? ""} ${item.shortcut ?? ""} ${item.badge ?? ""}`;
        const res = fuzzyScore(item.label, q, hay);
        if (res) {
          scored.push({ item, score: res.score, matches: res.matches });
        }
      }
      scored.sort((a, b) => b.score - a.score);
      filtered = scored;
    }

    if (activeIdx >= filtered.length) activeIdx = 0;

    if (filtered.length === 0) {
      list.innerHTML = `<div class="palette-empty">Nenhum comando encontrado.</div>`;
      input.removeAttribute("aria-activedescendant");
      return;
    }

    list.innerHTML = filtered
      .map(({ item, matches }, i) => {
        const isAct = i === activeIdx;
        const activeDot = item.active ? `<span class="palette-active-dot" aria-hidden="true">●</span>` : "";
        const badgeHtml = item.badge ? `<span class="palette-badge">${escapeHtml(item.badge)}</span>` : "";
        const shortcutHtml = item.shortcut ? `<kbd class="palette-kbd">${escapeHtml(item.shortcut)}</kbd>` : "";
        const arrowHtml = item.children ? `<span class="palette-sub-arrow" aria-hidden="true">›</span>` : "";
        return `<button type="button" id="palette-opt-${i}" class="palette-item${isAct ? " active" : ""}" data-idx="${i}" role="option" aria-selected="${isAct}">
          <span class="palette-item-left">
            <span class="palette-group">${escapeHtml(item.group)}</span>
            <span class="palette-label">${highlightLabel(item.label, matches)}</span>
            ${activeDot}
          </span>
          <span class="palette-item-right">${badgeHtml}${shortcutHtml}${arrowHtml}</span>
        </button>`;
      })
      .join("");

    updateActiveVisual();
  };

  const popPage = (): void => {
    if (pageStack.length <= 1) return;
    const popped = pageStack.pop();
    if (popped?.onCancel) {
      popped.onCancel();
      const ci = activeCancelStack.lastIndexOf(popped.onCancel);
      if (ci !== -1) activeCancelStack.splice(ci, 1);
    }
    input.value = "";
    activeIdx = 0;
    syncHeader();
    render();
    input.focus({ preventScroll: true });
  };

  const chooseItem = (idx: number): void => {
    const entry = filtered[idx]?.item;
    if (!entry) return;
    if (entry.children) {
      const nextPage = entry.children();
      pageStack.push(nextPage);
      if (nextPage.onCancel) activeCancelStack.push(nextPage.onCancel);
      input.value = "";
      activeIdx = Math.max(0, nextPage.items.findIndex((it) => it.active));
      syncHeader();
      render();
      input.focus({ preventScroll: true });
      return;
    }
    if (pageStack.length === 1) {
      recordRecent(entry.id);
    }
    closeCommandPalette({ restoreFocus: true, committed: true });
    entry.action?.();
  };

  backBtn.addEventListener("click", () => popPage());

  list.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>(".palette-item");
    if (!btn) return;
    chooseItem(Number(btn.dataset.idx));
  });

  let lastPointerIdx = -1;
  list.addEventListener("pointermove", (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>(".palette-item");
    if (!btn) return;
    const idx = Number(btn.dataset.idx);
    if (idx !== lastPointerIdx && idx >= 0 && idx < filtered.length) {
      lastPointerIdx = idx;
      if (idx !== activeIdx) {
        activeIdx = idx;
        updateActiveVisual();
        triggerPreview();
      }
    }
  });

  input.addEventListener("input", () => {
    activeIdx = 0;
    render();
    triggerPreview();
  });

  panel.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      trapTabKey(e, panel);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length > 0) {
        activeIdx = (activeIdx + 1) % filtered.length;
        updateActiveVisual();
        triggerPreview();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length > 0) {
        activeIdx = (activeIdx - 1 + filtered.length) % filtered.length;
        updateActiveVisual();
        triggerPreview();
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      chooseItem(activeIdx);
    } else if (e.key === "Backspace" && input.value === "" && pageStack.length > 1) {
      e.preventDefault();
      popPage();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeCommandPalette({ restoreFocus: true, committed: false });
    }
  });

  backdrop.addEventListener("pointerdown", (e) => {
    if (e.target === backdrop) {
      closeCommandPalette({ restoreFocus: true, committed: false });
    }
  });

  syncHeader();
  render();
  input.focus({ preventScroll: true });
}
