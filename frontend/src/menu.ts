import { hydrateIcons, iconSvg } from "./icons.js";
import { escapeHtml } from "./markdown.js";

export interface MenuItemEntry {
  type?: "item";
  id?: string;
  label: string;
  icon?: string;
  shortcut?: string;
  checked?: boolean;
  role?: "menuitem" | "menuitemradio" | "menuitemcheckbox";
  danger?: boolean;
  disabled?: boolean;
  action: () => unknown;
}

export interface MenuSepEntry {
  type: "separator";
}

export type MenuEntry = MenuItemEntry | MenuSepEntry;

export interface OpenMenuOptions {
  anchor?: HTMLElement;
  x?: number;
  y?: number;
  align?: "left" | "right";
  items?: MenuEntry[];
  getItems?: () => MenuEntry[];
  keepOpen?: boolean;
  label: string;
  className?: string;
  returnFocusTo?: HTMLElement | null;
  onClose?: () => void;
}

let activeMenu: HTMLElement | null = null;
let activeController: AbortController | null = null;
let activeReturnFocus: HTMLElement | null = null;
let activeOnClose: (() => void) | null = null;

export function isPopupMenuOpen(): boolean {
  return activeMenu !== null;
}

export function closePopupMenuIf(className: string, restoreFocus = false): void {
  if (activeMenu?.classList.contains(className)) {
    closePopupMenu(restoreFocus);
  }
}

export function closePopupMenu(restoreFocus = false): void {
  if (!activeMenu) return;
  const menu = activeMenu;
  const controller = activeController;
  const returnFocus = activeReturnFocus;
  const onClose = activeOnClose;

  activeMenu = null;
  activeController = null;
  activeReturnFocus = null;
  activeOnClose = null;

  controller?.abort();
  menu.remove();
  onClose?.();

  if (restoreFocus && returnFocus && document.contains(returnFocus)) {
    returnFocus.focus({ preventScroll: true });
  }
}

function positionPopup(menu: HTMLElement, opts: OpenMenuOptions): void {
  menu.style.right = "auto";
  menu.style.bottom = "auto";
  const menuRect = menu.getBoundingClientRect();
  const margin = 8;

  let left = opts.x ?? margin;
  let top = opts.y ?? margin;

  if (opts.anchor) {
    const rect = opts.anchor.getBoundingClientRect();
    top = rect.bottom + 4;
    if (top + menuRect.height > window.innerHeight - margin && rect.top - menuRect.height - 4 >= margin) {
      top = rect.top - menuRect.height - 4;
    }
    left = opts.align === "right" ? rect.right - menuRect.width : rect.left;
  } else {
    if (top + menuRect.height > window.innerHeight - margin) {
      top = Math.max(margin, top - menuRect.height);
    }
    if (left + menuRect.width > window.innerWidth - margin) {
      left = Math.max(margin, left - menuRect.width);
    }
  }

  left = Math.min(window.innerWidth - menuRect.width - margin, Math.max(margin, left));
  top = Math.min(window.innerHeight - menuRect.height - margin, Math.max(margin, top));

  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;
}

export function openPopupMenu(opts: OpenMenuOptions): HTMLElement {
  closePopupMenu(false);

  const menu = document.createElement("div");
  menu.className = ["dropdown-menu", opts.className].filter(Boolean).join(" ");
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", opts.label);
  menu.style.position = "fixed";
  menu.style.zIndex = "400";
  menu.style.right = "auto";
  menu.style.bottom = "auto";

  const actionMap = new Map<number, () => unknown>();

  const renderItems = (focusIdx?: number): void => {
    const entries = opts.getItems ? opts.getItems() : (opts.items ?? []);
    actionMap.clear();
    let idx = 0;
    const hasCheckable = entries.some(
      (entry) => entry.type !== "separator" && (entry.role === "menuitemradio" || entry.role === "menuitemcheckbox" || entry.checked !== undefined),
    );
    menu.innerHTML = entries
      .map((entry) => {
        if (entry.type === "separator") {
          return `<div class="menu-sep" role="separator"></div>`;
        }
        const itemIdx = idx++;
        actionMap.set(itemIdx, entry.action);
        const role = entry.role ?? "menuitem";
        const isCheckable = role === "menuitemradio" || role === "menuitemcheckbox" || entry.checked !== undefined;
        const ariaChecked = isCheckable ? ` aria-checked="${Boolean(entry.checked)}"` : "";
        const classes = [
          "menu-item",
          entry.danger ? "is-danger" : "",
          entry.checked ? "is-checked" : "",
        ]
          .filter(Boolean)
          .join(" ");
        const checkHtml = hasCheckable
          ? `<span class="menu-check" aria-hidden="true">${entry.checked ? iconSvg("check") : ""}</span>`
          : "";
        const iconHtml = entry.icon ? `<span class="menu-icon" data-icon="${escapeHtml(entry.icon)}"></span>` : "";
        const shortcutHtml = entry.shortcut ? `<span class="menu-shortcut">${escapeHtml(entry.shortcut)}</span>` : "";
        return `<button type="button" class="${classes}" role="${role}"${ariaChecked} tabindex="-1" data-menu-idx="${itemIdx}"${entry.disabled ? " disabled" : ""}>${checkHtml}${iconHtml}<span class="menu-label">${escapeHtml(entry.label)}</span>${shortcutHtml}</button>`;
      })
      .join("");
    hydrateIcons(menu);
    if (focusIdx !== undefined) {
      menu.querySelector<HTMLButtonElement>(`button.menu-item[data-menu-idx="${focusIdx}"]`)?.focus({ preventScroll: true });
    }
  };

  renderItems();

  const root = document.getElementById("modal-root") ?? document.body;
  root.appendChild(menu);
  positionPopup(menu, opts);

  const controller = new AbortController();
  const { signal } = controller;

  activeMenu = menu;
  activeController = controller;
  activeReturnFocus = opts.returnFocusTo ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  activeOnClose = opts.onClose ?? null;

  const getButtons = (): HTMLButtonElement[] =>
    Array.from(menu.querySelectorAll<HTMLButtonElement>('button.menu-item:not([disabled])'));

  menu.addEventListener(
    "click",
    (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>("button.menu-item");
      if (!btn || btn.disabled) return;
      e.preventDefault();
      e.stopPropagation();
      const itemIdx = Number(btn.dataset.menuIdx);
      const action = actionMap.get(itemIdx);
      if (opts.keepOpen) {
        const result = action?.();
        const refresh = (): void => {
          if (activeMenu === menu) renderItems(itemIdx);
        };
        if (result && typeof (result as PromiseLike<unknown>).then === "function") {
          Promise.resolve(result).finally(refresh);
        } else {
          window.setTimeout(refresh, 0);
        }
      } else {
        closePopupMenu(false);
        action?.();
      }
    },
    { signal },
  );

  menu.addEventListener(
    "keydown",
    (e) => {
      const buttons = getButtons();
      if (buttons.length === 0) return;
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);

      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        const next = current < 0 ? 0 : (current + 1) % buttons.length;
        buttons[next].focus({ preventScroll: true });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        const prev = current <= 0 ? buttons.length - 1 : current - 1;
        buttons[prev].focus({ preventScroll: true });
      } else if (e.key === "Home") {
        e.preventDefault();
        e.stopPropagation();
        buttons[0].focus({ preventScroll: true });
      } else if (e.key === "End") {
        e.preventDefault();
        e.stopPropagation();
        buttons[buttons.length - 1].focus({ preventScroll: true });
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closePopupMenu(true);
      } else if (e.key === "Tab") {
        e.preventDefault();
        closePopupMenu(false);
      }
    },
    { signal },
  );

  document.addEventListener(
    "pointerdown",
    (e) => {
      const target = e.target as Node | null;
      if (target && (menu.contains(target) || (opts.anchor && opts.anchor.contains(target)))) return;
      closePopupMenu(false);
    },
    { capture: true, signal },
  );

  if (!opts.keepOpen) {
    document.addEventListener(
      "scroll",
      (e) => {
        const target = e.target as Node | null;
        if (target && menu.contains(target)) return;
        closePopupMenu(false);
      },
      { capture: true, passive: true, signal },
    );
  }

  window.addEventListener("resize", () => closePopupMenu(false), { signal });
  window.addEventListener("blur", () => closePopupMenu(false), { signal });

  window.setTimeout(() => {
    if (activeMenu === menu) {
      getButtons()[0]?.focus({ preventScroll: true });
    }
  }, 0);

  return menu;
}
