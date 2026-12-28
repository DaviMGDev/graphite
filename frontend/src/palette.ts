export interface PaletteItem {
  id: string;
  label: string;
  group: string;
  shortcut?: string;
  action: () => void;
}

let paletteBackdrop: HTMLElement | null = null;

export function isCommandPaletteOpen(): boolean {
  return paletteBackdrop !== null;
}

export function closeCommandPalette(): void {
  if (paletteBackdrop) {
    paletteBackdrop.remove();
    paletteBackdrop = null;
  }
}

export function openCommandPalette(items: PaletteItem[]): void {
  if (paletteBackdrop) {
    closeCommandPalette();
    return;
  }

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop palette-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-label", "Paleta de comandos");

  const panel = document.createElement("div");
  panel.className = "palette-panel";

  const input = document.createElement("input");
  input.type = "text";
  input.className = "palette-input";
  input.placeholder = "Digite um comando ou nome de aba…";
  input.setAttribute("aria-label", "Buscar comandos");

  const list = document.createElement("div");
  list.className = "palette-list";
  list.setAttribute("role", "listbox");

  panel.append(input, list);
  backdrop.appendChild(panel);
  document.body.appendChild(backdrop);
  paletteBackdrop = backdrop;

  let filtered: PaletteItem[] = items;
  let activeIdx = 0;

  const render = (): void => {
    const q = input.value.trim().toLowerCase();
    filtered = q
      ? items.filter(
          (it) =>
            it.label.toLowerCase().includes(q) ||
            it.group.toLowerCase().includes(q) ||
            (it.shortcut ?? "").toLowerCase().includes(q),
        )
      : items;
    if (activeIdx >= filtered.length) activeIdx = 0;

    if (filtered.length === 0) {
      list.innerHTML = `<div class="palette-empty">Nenhum comando encontrado.</div>`;
      return;
    }

    list.innerHTML = filtered
      .map(
        (it, i) => `
        <button type="button" class="palette-item${i === activeIdx ? " active" : ""}" data-idx="${i}" role="option" aria-selected="${i === activeIdx}">
          <span class="palette-item-left">
            <span class="palette-group">${it.group}</span>
            <span class="palette-label">${it.label}</span>
          </span>
          ${it.shortcut ? `<kbd class="palette-kbd">${it.shortcut}</kbd>` : ""}
        </button>`,
      )
      .join("");

    list.querySelectorAll<HTMLButtonElement>(".palette-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.idx);
        const chosen = filtered[idx];
        closeCommandPalette();
        chosen?.action();
      });
    });

    const activeEl = list.querySelector<HTMLElement>(".palette-item.active");
    activeEl?.scrollIntoView({ block: "nearest" });
  };

  input.addEventListener("input", () => {
    activeIdx = 0;
    render();
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length > 0) {
        activeIdx = (activeIdx + 1) % filtered.length;
        render();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length > 0) {
        activeIdx = (activeIdx - 1 + filtered.length) % filtered.length;
        render();
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const chosen = filtered[activeIdx];
      closeCommandPalette();
      chosen?.action();
    } else if (e.key === "Escape") {
      e.preventDefault();
      closeCommandPalette();
    }
  });

  backdrop.addEventListener("pointerdown", (e) => {
    if (e.target === backdrop) closeCommandPalette();
  });

  render();
  input.focus();
}
