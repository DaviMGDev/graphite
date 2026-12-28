import { hydrateIcons, iconSvg } from "./icons.js";

export type ToastKind = "info" | "success" | "error";

export function showToast(message: string, kind: ToastKind = "info", timeout = 4800): void {
  const region = document.getElementById("toast-region");
  if (!region) return;
  const toast = document.createElement("div");
  toast.className = `toast toast-${kind}`;
  toast.setAttribute("role", kind === "error" ? "alert" : "status");
  const iconName = kind === "success" ? "check" : kind === "error" ? "warning" : "info";
  toast.innerHTML = `<span class="toast-icon">${iconSvg(iconName)}</span>`;
  const text = document.createElement("div");
  text.className = "toast-text";
  text.textContent = message;
  toast.appendChild(text);
  const close = document.createElement("button");
  close.type = "button";
  close.className = "icon-btn icon-btn-plain toast-close";
  close.setAttribute("aria-label", "Fechar aviso");
  close.title = "Fechar aviso";
  close.dataset.icon = "close";
  toast.appendChild(close);
  hydrateIcons(toast);

  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    toast.classList.add("toast-leaving");
    window.setTimeout(() => toast.remove(), 180);
  };
  close.addEventListener("click", remove);
  region.appendChild(toast);
  while (region.children.length > 4) region.firstElementChild?.remove();
  if (timeout > 0) window.setTimeout(remove, timeout);
}

export function getFocusable(root: HTMLElement): HTMLElement[] {
  const selector = [
    "a[href]",
    "button:not([disabled])",
    "textarea:not([disabled])",
    "input:not([disabled]):not([type='hidden'])",
    "select:not([disabled])",
    "[contenteditable='true']",
    "[contenteditable='plaintext-only']",
    "[tabindex]:not([tabindex='-1'])",
  ].join(",");
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter((el) => {
    if (el.closest("[hidden]")) return false;
    if (el.hasAttribute("disabled")) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  });
}

export function trapTabKey(event: KeyboardEvent, root: HTMLElement): void {
  if (event.key !== "Tab") return;
  const focusable = getFocusable(root);
  if (focusable.length === 0) {
    event.preventDefault();
    root.focus();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement as HTMLElement | null;
  if (event.shiftKey) {
    if (!active || active === first || !root.contains(active)) {
      event.preventDefault();
      last.focus();
    }
  } else if (!active || active === last || !root.contains(active)) {
    event.preventDefault();
    first.focus();
  }
}

export interface ConfirmButton {
  label: string;
  value: string;
  kind?: "primary" | "danger" | "default";
}

export interface ConfirmOptions {
  title: string;
  message: string;
  detail?: string;
  icon?: string;
  buttons: ConfirmButton[];
  cancelValue: string;
}

/** Accessible modal confirmation that resolves with the chosen button value. */
export function showConfirm(options: ConfirmOptions): Promise<string> {
  return new Promise((resolve) => {
    const root = document.getElementById("modal-root");
    if (!root) {
      resolve(options.cancelValue);
      return;
    }
    const previous = document.activeElement as HTMLElement | null;
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop confirm-backdrop";
    const panel = document.createElement("div");
    panel.className = "confirm-panel";
    panel.setAttribute("role", "alertdialog");
    panel.setAttribute("aria-modal", "true");
    panel.tabIndex = -1;

    const icon = document.createElement("div");
    icon.className = "confirm-icon";
    icon.innerHTML = iconSvg(options.icon ?? "warning");
    const title = document.createElement("h2");
    title.className = "confirm-title";
    title.id = `confirm-title-${Date.now()}`;
    title.textContent = options.title;
    panel.setAttribute("aria-labelledby", title.id);
    const message = document.createElement("p");
    message.className = "confirm-message";
    message.textContent = options.message;
    panel.append(icon, title, message);
    if (options.detail) {
      const detail = document.createElement("p");
      detail.className = "confirm-detail";
      detail.textContent = options.detail;
      panel.appendChild(detail);
    }
    const actions = document.createElement("div");
    actions.className = "confirm-actions";
    const buttonEls: HTMLButtonElement[] = [];
    for (const btn of options.buttons) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `btn ${btn.kind === "primary" ? "btn-primary" : btn.kind === "danger" ? "btn-danger" : ""}`.trim();
      el.textContent = btn.label;
      el.addEventListener("click", () => finish(btn.value));
      buttonEls.push(el);
      actions.appendChild(el);
    }
    panel.appendChild(actions);
    backdrop.appendChild(panel);
    root.appendChild(backdrop);

    let settled = false;
    const finish = (value: string) => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onDocKey, true);
      backdrop.remove();
      if (previous && document.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
      resolve(value);
    };
    const onDocKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish(options.cancelValue);
      } else if (event.key === "Tab") {
        event.stopPropagation();
        trapTabKey(event, panel);
      }
    };
    document.addEventListener("keydown", onDocKey, true);
    backdrop.addEventListener("mousedown", (event) => {
      if (event.target === backdrop) finish(options.cancelValue);
    });
    const primary = buttonEls.find((b) => b.classList.contains("btn-primary")) ?? buttonEls[0];
    window.setTimeout(() => primary?.focus(), 0);
  });
}
