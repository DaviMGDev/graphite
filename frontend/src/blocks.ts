import { parseFrontmatter, renderMarkdown, renderMermaidIn, serializeFrontmatter, type FrontmatterEntry } from "./markdown.js";
import { closePopupMenuIf, openPopupMenu } from "./menu.js";

export interface BlockItem {
  id: string;
  raw: string;
  type:
    | "heading"
    | "paragraph"
    | "table"
    | "mermaid"
    | "code"
    | "math"
    | "blockquote"
    | "list"
    | "hr"
    | "frontmatter";
}

export interface SlashCommand {
  id: string;
  label: string;
  hint: string;
  insert: string;
  cursorOffset?: number;
}

const TRASH_ICON_SVG =
  '<svg viewBox="0 0 24 24" width="13" height="13" class="block-delete-icon" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5"/>' +
  "</svg>";

export const SLASH_COMMANDS: SlashCommand[] = [
  { id: "h1", label: "Título 1", hint: "# ", insert: "# " },
  { id: "h2", label: "Título 2", hint: "## ", insert: "## " },
  { id: "h3", label: "Título 3", hint: "### ", insert: "### " },
  { id: "list", label: "Lista", hint: "- item", insert: "- " },
  { id: "ol", label: "Lista numerada", hint: "1. item", insert: "1. " },
  { id: "todo", label: "Checklist", hint: "- [ ] tarefa", insert: "- [ ] " },
  {
    id: "table",
    label: "Tabela",
    hint: "2×2 editável",
    insert: "| Coluna 1 | Coluna 2 |\n| --- | --- |\n| Valor 1 | Valor 2 |\n| Valor 3 | Valor 4 |",
  },
  {
    id: "mermaid",
    label: "Diagrama Mermaid",
    hint: "flowchart",
    insert: "```mermaid\ngraph TD\n  A[Início] --> B[Processo]\n  B --> C[Fim]\n```",
  },
  {
    id: "math",
    label: "Equação LaTeX",
    hint: "$$ ... $$",
    insert: "$$\nE = mc^2\n$$",
  },
  {
    id: "code",
    label: "Bloco de código",
    hint: "```",
    insert: "```\n\n```",
    cursorOffset: -4,
  },
  { id: "quote", label: "Citação", hint: "> texto", insert: "> " },
  { id: "callout", label: "Callout", hint: "> [!NOTE]", insert: "> [!NOTE]\n> " },
  {
    id: "frontmatter",
    label: "Frontmatter (YAML)",
    hint: "---",
    insert: "---\ntitle: \ntags: []\n---\n",
    cursorOffset: -13,
  },
  { id: "link", label: "Link", hint: "[texto](url)", insert: "[texto](https://)", cursorOffset: -1 },
  { id: "image", label: "Imagem", hint: "![desc](url)", insert: "![descrição](url)", cursorOffset: -1 },
  { id: "wikilink", label: "Wikilink", hint: "[[nota]]", insert: "[[]]", cursorOffset: -2 },
  {
    id: "details",
    label: "Detalhes (dobrável)",
    hint: "<details>",
    insert: "<details>\n<summary>Título</summary>\n\nConteúdo\n\n</details>",
  },
  { id: "hr", label: "Divisor", hint: "---", insert: "---" },
];

let blockSeq = 0;
function nextBlockId(): string {
  blockSeq += 1;
  return `blk-${blockSeq}`;
}

let fmCollapsed = false;

function classifyBlock(raw: string, isFirst = false): BlockItem["type"] {
  const t = raw.replace(/^\uFEFF/, "").trim();
  if (isFirst && /^---[ \t]*\n[\s\S]*?(?:\n|^)(?:---|\.\.\.)[ \t]*$/.test(t)) return "frontmatter";
  if (/^```mermaid\b/i.test(t)) return "mermaid";
  if (/^```/.test(t) || /^~~~/.test(t)) return "code";
  if (/^\$\$/.test(t)) return "math";
  if (/^#{1,6}\s/.test(t)) return "heading";
  if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) return "hr";
  if (/^\|.*\|\r?\n\|[\s:|-]+\|/.test(t)) return "table";
  if (/^>/.test(t)) return "blockquote";
  if (/^(\s*[-*+]|\s*\d+[.)])\s/.test(t)) return "list";
  return "paragraph";
}

function isTableHeaderPair(lines: string[], idx: number): boolean {
  if (idx + 1 >= lines.length) return false;
  return /^\|.*\|\s*$/.test(lines[idx].trim()) && /^\|[\s:|-]+\|\s*$/.test(lines[idx + 1].trim());
}

export function splitMarkdownBlocks(source: string): BlockItem[] {
  const normalized = source.replace(/\r\n/g, "\n");
  if (!normalized.trim()) return [];
  const blocks: { raw: string; isFirst: boolean }[] = [];
  let rest = normalized;

  const fm = parseFrontmatter(normalized);
  if (fm) {
    blocks.push({ raw: fm.raw, isFirst: true });
    rest = fm.body;
  }

  const lines = rest.split("\n");
  let current: string[] = [];
  let inFence = false;
  let fenceMarker = "";
  let inMath = false;
  let htmlTag: string | null = null;
  let htmlDepth = 0;

  const flush = (): void => {
    if (current.length > 0) {
      const joined = current.join("\n").replace(/^\n+|\n+$/g, "");
      if (joined.trim().length > 0) blocks.push({ raw: joined, isFirst: false });
      current = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (htmlTag) {
      current.push(line);
      const openRe = new RegExp(`<${htmlTag}(?:\\s|>|$)`, "gi");
      const closeRe = new RegExp(`</${htmlTag}\\s*>`, "gi");
      const opens = (line.match(openRe) ?? []).length;
      const closes = (line.match(closeRe) ?? []).length;
      htmlDepth += opens - closes;
      if (htmlDepth <= 0) {
        htmlTag = null;
        htmlDepth = 0;
        flush();
      }
      continue;
    }

    if (!inFence && !inMath) {
      const htmlOpen = /^<(div|table|details|section|figure|center)(?:\s|>|$)/i.exec(trimmed);
      if (htmlOpen) {
        const tag = htmlOpen[1].toLowerCase();
        const openRe = new RegExp(`<${tag}(?:\\s|>|$)`, "gi");
        const closeRe = new RegExp(`</${tag}\\s*>`, "gi");
        const depth = (line.match(openRe) ?? []).length - (line.match(closeRe) ?? []).length;
        flush();
        current.push(line);
        if (depth > 0) {
          htmlTag = tag;
          htmlDepth = depth;
        } else {
          flush();
        }
        continue;
      }
    }

    if (!inMath && /^(```|~~~)/.test(trimmed)) {
      if (!inFence) {
        flush();
        inFence = true;
        fenceMarker = trimmed.slice(0, 3);
        current.push(line);
        continue;
      }
      if (trimmed.startsWith(fenceMarker)) {
        current.push(line);
        inFence = false;
        fenceMarker = "";
        flush();
        continue;
      }
    }
    if (inFence) {
      current.push(line);
      continue;
    }

    if (/^\$\$/.test(trimmed)) {
      if (!inMath) {
        if (trimmed.length > 2 && trimmed.endsWith("$$")) {
          flush();
          blocks.push({ raw: line, isFirst: false });
          continue;
        }
        flush();
        inMath = true;
        current.push(line);
        continue;
      }
      current.push(line);
      inMath = false;
      flush();
      continue;
    }
    if (inMath) {
      current.push(line);
      continue;
    }

    if (trimmed === "") {
      flush();
      continue;
    }

    if (/^#{1,6}\s/.test(trimmed) || /^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flush();
      blocks.push({ raw: line, isFirst: false });
      continue;
    }

    if (isTableHeaderPair(lines, i)) {
      flush();
      current.push(lines[i], lines[i + 1]);
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        current.push(lines[i]);
        i += 1;
      }
      i -= 1;
      flush();
      continue;
    }

    current.push(line);
  }
  flush();

  return blocks.map((b, idx) => ({
    id: nextBlockId(),
    raw: b.raw,
    type: classifyBlock(b.raw, idx === 0 && b.isFirst),
  }));
}

export function joinMarkdownBlocks(blocks: BlockItem[]): string {
  return blocks
    .map((b) => b.raw)
    .filter((r) => r.trim().length > 0)
    .join("\n\n");
}

// ---------- Table Parsing & Serialization ----------

interface ParsedTable {
  headers: string[];
  aligns: ("left" | "center" | "right")[];
  rows: string[][];
}

export function parseMarkdownTable(raw: string): ParsedTable | null {
  const lines = raw
    .trim()
    .split("\n")
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return null;
  const splitRow = (line: string): string[] => {
    let s = line.trim();
    if (s.startsWith("|")) s = s.slice(1);
    if (s.endsWith("|")) s = s.slice(0, -1);
    return s.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
  };
  const headers = splitRow(lines[0]);
  const sep = splitRow(lines[1]);
  if (sep.length === 0 || !sep.every((c) => /^:?-{2,}:?$/.test(c))) return null;
  const aligns = headers.map((_, idx): "left" | "center" | "right" => {
    const cell = sep[idx] ?? "---";
    if (cell.startsWith(":") && cell.endsWith(":")) return "center";
    if (cell.endsWith(":")) return "right";
    return "left";
  });
  const rows = lines.slice(2).map((l) => {
    const r = splitRow(l);
    while (r.length < headers.length) r.push("");
    return r.slice(0, headers.length);
  });
  return { headers, aligns, rows };
}

function sanitizeCellForMd(cell: string): string {
  return cell.replace(/\r?\n/g, "<br>").replace(/\|/g, "\\|");
}

export function serializeMarkdownTable(t: ParsedTable): string {
  const alignCell = (a: "left" | "center" | "right"): string =>
    a === "center" ? ":---:" : a === "right" ? "---:" : "---";
  const fmt = (cells: string[]): string => `| ${cells.map(sanitizeCellForMd).join(" | ")} |`;
  return [fmt(t.headers), fmt(t.aligns.map(alignCell)), ...t.rows.map(fmt)].join("\n");
}

// ---------- Slash Command Menu ----------

let activeSlashEl: HTMLElement | null = null;
let activeSlashCleanup: (() => void) | null = null;

export function isSlashMenuOpen(): boolean {
  return activeSlashEl !== null;
}

export function closeSlashMenu(): void {
  if (activeSlashCleanup) {
    activeSlashCleanup();
    activeSlashCleanup = null;
  }
  if (activeSlashEl) {
    activeSlashEl.remove();
    activeSlashEl = null;
  }
}

function foldText(str: string): string {
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

let slashMirrorEl: HTMLDivElement | null = null;
function getTextareaCaretViewportCoords(textarea: HTMLTextAreaElement, pos: number): { x: number; y: number; lineHeight: number } {
  if (!slashMirrorEl) {
    slashMirrorEl = document.createElement("div");
    slashMirrorEl.style.position = "fixed";
    slashMirrorEl.style.top = "-99999px";
    slashMirrorEl.style.left = "-99999px";
    slashMirrorEl.style.visibility = "hidden";
    slashMirrorEl.style.pointerEvents = "none";
    slashMirrorEl.style.whiteSpace = "pre-wrap";
    slashMirrorEl.style.wordWrap = "break-word";
    slashMirrorEl.style.overflow = "hidden";
    document.body.appendChild(slashMirrorEl);
  }
  const cs = window.getComputedStyle(textarea);
  slashMirrorEl.style.width = `${textarea.clientWidth}px`;
  slashMirrorEl.style.fontFamily = cs.fontFamily;
  slashMirrorEl.style.fontSize = cs.fontSize;
  slashMirrorEl.style.fontWeight = cs.fontWeight;
  slashMirrorEl.style.lineHeight = cs.lineHeight;
  slashMirrorEl.style.letterSpacing = cs.letterSpacing;
  slashMirrorEl.style.padding = cs.padding;
  slashMirrorEl.style.border = cs.border;
  slashMirrorEl.style.boxSizing = cs.boxSizing;

  slashMirrorEl.textContent = textarea.value.slice(0, pos);
  const marker = document.createElement("span");
  marker.textContent = "\u200b";
  slashMirrorEl.appendChild(marker);

  const rect = textarea.getBoundingClientRect();
  const lineHeight = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4 || 20;
  return {
    x: rect.left + marker.offsetLeft - textarea.scrollLeft,
    y: rect.top + marker.offsetTop - textarea.scrollTop,
    lineHeight,
  };
}

export function attachSlashMenu(textarea: HTMLTextAreaElement, onInsert?: (cmd: SlashCommand) => void): () => void {
  let selectedIdx = 0;
  let queryStart = -1;
  let filtered: SlashCommand[] = [];
  let lastPointerIdx = -1;

  const positionMenu = (): void => {
    if (!activeSlashEl) return;
    const caret = getTextareaCaretViewportCoords(textarea, Math.max(0, queryStart >= 0 ? queryStart : textarea.selectionStart));
    const menuWidth = activeSlashEl.offsetWidth || 248;
    const menuHeight = Math.min(290, activeSlashEl.scrollHeight || 240);
    let top = caret.y + caret.lineHeight + 4;
    if (top + menuHeight > window.innerHeight - 8 && caret.y - menuHeight - 4 >= 8) {
      top = caret.y - menuHeight - 4;
    }
    top = Math.min(window.innerHeight - menuHeight - 8, Math.max(8, top));
    const left = Math.min(window.innerWidth - menuWidth - 12, Math.max(12, caret.x));
    activeSlashEl.style.top = `${Math.round(top)}px`;
    activeSlashEl.style.left = `${Math.round(left)}px`;
  };

  const syncActiveVisual = (): void => {
    if (!activeSlashEl) return;
    activeSlashEl.querySelectorAll<HTMLButtonElement>(".slash-item").forEach((btn, i) => {
      const isAct = i === selectedIdx;
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-selected", String(isAct));
      if (isAct) {
        textarea.setAttribute("aria-activedescendant", btn.id);
        btn.scrollIntoView({ block: "nearest" });
      }
    });
  };

  const renderMenu = (query: string): void => {
    const q = foldText(query);
    filtered = SLASH_COMMANDS.filter(
      (cmd) =>
        foldText(cmd.label).includes(q) ||
        foldText(cmd.id).includes(q) ||
        foldText(cmd.hint).includes(q),
    );
    if (filtered.length === 0) {
      textarea.removeAttribute("aria-activedescendant");
      closeSlashMenu();
      return;
    }
    if (selectedIdx >= filtered.length) selectedIdx = 0;
    if (!activeSlashEl) {
      activeSlashEl = document.createElement("div");
      activeSlashEl.className = "slash-menu";
      activeSlashEl.id = "slash-menu-list";
      activeSlashEl.setAttribute("role", "listbox");
      document.body.appendChild(activeSlashEl);
      activeSlashEl.addEventListener("pointermove", (e) => {
        const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>(".slash-item");
        if (!btn) return;
        const idx = Number(btn.dataset.slashIdx);
        if (idx !== lastPointerIdx && idx >= 0 && idx < filtered.length) {
          lastPointerIdx = idx;
          if (idx !== selectedIdx) {
            selectedIdx = idx;
            syncActiveVisual();
          }
        }
      });
      activeSlashCleanup = () => {
        textarea.removeAttribute("aria-activedescendant");
      };
    }
    activeSlashEl.innerHTML = filtered
      .map(
        (cmd, i) =>
          `<button type="button" id="slash-opt-${i}" class="slash-item${i === selectedIdx ? " active" : ""}" data-slash-idx="${i}" role="option" aria-selected="${i === selectedIdx}">
            <span class="slash-label">${cmd.label}</span>
            <span class="slash-hint">${cmd.hint}</span>
          </button>`,
      )
      .join("");
    activeSlashEl.querySelectorAll<HTMLButtonElement>(".slash-item").forEach((btn) => {
      btn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        const idx = Number(btn.dataset.slashIdx);
        applyCommand(filtered[idx]);
      });
    });
    positionMenu();
    syncActiveVisual();
  };

  const applyCommand = (cmd: SlashCommand | undefined): void => {
    if (!cmd || queryStart < 0) return;
    const pos = textarea.selectionStart;
    const before = textarea.value.slice(0, queryStart);
    const after = textarea.value.slice(pos);
    textarea.value = before + cmd.insert + after;
    const nextPos = before.length + cmd.insert.length + (cmd.cursorOffset ?? 0);
    textarea.setSelectionRange(nextPos, nextPos);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    queryStart = -1;
    textarea.removeAttribute("aria-activedescendant");
    closeSlashMenu();
    onInsert?.(cmd);
  };

  const onInput = (): void => {
    const pos = textarea.selectionStart;
    const textBefore = textarea.value.slice(0, pos);
    const match = /(?:^|\n|\s)(\/[\p{L}\p{N}_-]*)$/u.exec(textBefore);
    if (match) {
      const token = match[1];
      queryStart = pos - token.length;
      const query = token.slice(1);
      selectedIdx = 0;
      lastPointerIdx = -1;
      renderMenu(query);
    } else if (activeSlashEl) {
      queryStart = -1;
      textarea.removeAttribute("aria-activedescendant");
      closeSlashMenu();
    }
  };

  const onKeydown = (e: KeyboardEvent): void => {
    if (!activeSlashEl || filtered.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      selectedIdx = (selectedIdx + 1) % filtered.length;
      syncActiveVisual();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      selectedIdx = (selectedIdx - 1 + filtered.length) % filtered.length;
      syncActiveVisual();
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      applyCommand(filtered[selectedIdx]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      queryStart = -1;
      textarea.removeAttribute("aria-activedescendant");
      closeSlashMenu();
    }
  };

  const onBlur = (): void => {
    window.setTimeout(() => {
      if (document.activeElement !== textarea) {
        textarea.removeAttribute("aria-activedescendant");
        closeSlashMenu();
      }
    }, 80);
  };

  textarea.addEventListener("input", onInput);
  textarea.addEventListener("keydown", onKeydown);
  textarea.addEventListener("blur", onBlur);

  return () => {
    textarea.removeEventListener("input", onInput);
    textarea.removeEventListener("keydown", onKeydown);
    textarea.removeEventListener("blur", onBlur);
  };
}

// ---------- Table Context Menu (delegates to unified menu.ts) ----------

function closeContextMenu(): void {
  closePopupMenuIf("table-ctx-menu", false);
}

// ---------- Interactive Block Editor ----------

export interface BlockEditorOptions {
  container: HTMLElement;
  source: string;
  mode: "light" | "dark";
  generation: number;
  isCurrent: () => boolean;
  onChange: (nextSource: string) => void;
  onRenderBlock?: (el: HTMLElement) => void;
  initialFocusIndex?: number;
  initialCursorPos?: number;
  triggerInitialInput?: boolean;
}

function autoResize(el: HTMLTextAreaElement): void {
  el.style.height = "0px";
  el.style.height = `${Math.max(22, el.scrollHeight)}px`;
}

let blockEditorAbort: AbortController | null = null;

export function destroyBlockEditor(): void {
  if (blockEditorAbort) {
    blockEditorAbort.abort();
    blockEditorAbort = null;
  }
  closeContextMenu();
  closeSlashMenu();
}

export async function renderBlockEditor(opts: BlockEditorOptions): Promise<void> {
  const { container, source, mode, generation, isCurrent, onChange, onRenderBlock } = opts;

  if (blockEditorAbort) blockEditorAbort.abort();
  blockEditorAbort = new AbortController();
  const signal = blockEditorAbort.signal;

  closeContextMenu();
  closeSlashMenu();

  const blocks = splitMarkdownBlocks(source);
  if (blocks.length === 0) {
    blocks.push({ id: nextBlockId(), raw: "", type: "paragraph" });
  }
  let pendingTriggerInput = Boolean(opts.triggerInitialInput);

  let draggedIds = new Set<string>();
  let dragDropAfter = false;
  let suppressNextClick = false;
  const selectedBlockIds = new Set<string>();

  container.innerHTML = "";
  container.classList.add("blocks-mode");

  const editorArea = container.closest<HTMLElement>(".editor-area") ?? container;

  const commit = (): void => {
    onChange(joinMarkdownBlocks(blocks));
  };

  const clearBlockSelection = (): void => {
    selectedBlockIds.clear();
    container.querySelectorAll(".md-block.block-selected").forEach((el) => {
      el.classList.remove("block-selected");
      (el as HTMLElement).draggable = false;
    });
  };

  const renderAll = (focusIndex = -1, cursorPos?: number): void => {
    closeSlashMenu();
    closeContextMenu();
    container.innerHTML = "";

    blocks.forEach((block, idx) => {
      const isSelected = selectedBlockIds.has(block.id);
      const wrap = document.createElement("div");
      wrap.className = `md-block${block.type === "table" ? " table-block" : ""}${isSelected ? " block-selected" : ""}`;
      wrap.dataset.blockIndex = String(idx);
      wrap.dataset.blockId = block.id;
      wrap.draggable = selectedBlockIds.size > 1 && isSelected;

      // Left gutter: + insert below, drag handle, trash delete button
      const gutter = document.createElement("div");
      gutter.className = "block-gutter";
      gutter.contentEditable = "false";

      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "block-add-after-btn";
      addBtn.title = "Inserir bloco abaixo (use / para comandos)";
      addBtn.textContent = "+";
      addBtn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        blocks.splice(idx + 1, 0, { id: nextBlockId(), raw: "", type: "paragraph" });
        renderAll(idx + 1, 0);
      });

      const handle = document.createElement("span");
      handle.className = "drag-handle";
      handle.title = selectedBlockIds.size > 1 && isSelected ? `Arrastar ${selectedBlockIds.size} blocos` : "Arrastar para reordenar";
      handle.textContent = "⋮⋮";
      handle.addEventListener("mousedown", () => {
        wrap.draggable = true;
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "block-delete-btn";
      delBtn.title = "Excluir bloco";
      delBtn.setAttribute("aria-label", "Excluir bloco");
      delBtn.innerHTML = TRASH_ICON_SVG;
      delBtn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        selectedBlockIds.delete(block.id);
        if (blocks.length <= 1) {
          blocks[0] = { id: nextBlockId(), raw: "", type: "paragraph" };
        } else {
          blocks.splice(idx, 1);
        }
        commit();
        renderAll();
      });

      gutter.append(addBtn, handle, delBtn);
      wrap.appendChild(gutter);

      // Single or Multi-block Drag & Drop reorder
      wrap.addEventListener("dragstart", (e) => {
        if (selectedBlockIds.size > 1 && selectedBlockIds.has(block.id)) {
          draggedIds = new Set(selectedBlockIds);
        } else {
          draggedIds = new Set([block.id]);
        }
        container.querySelectorAll<HTMLElement>(".md-block").forEach((el) => {
          if (el.dataset.blockId && draggedIds.has(el.dataset.blockId)) {
            el.classList.add("dragging");
          }
        });
        if (draggedIds.size > 1 && e.dataTransfer) {
          const pill = document.createElement("div");
          pill.className = "multi-drag-pill";
          pill.textContent = `${draggedIds.size} blocos`;
          document.body.appendChild(pill);
          e.dataTransfer.setDragImage(pill, 16, 16);
          requestAnimationFrame(() => pill.remove());
        }
        e.dataTransfer?.setData("text/plain", block.id);
      });

      wrap.addEventListener("dragend", () => {
        draggedIds.clear();
        container.querySelectorAll<HTMLElement>(".md-block").forEach((el) => {
          el.classList.remove("dragging", "drag-over-before", "drag-over-after");
          const id = el.dataset.blockId ?? "";
          el.draggable = selectedBlockIds.size > 1 && selectedBlockIds.has(id);
        });
      });

      wrap.addEventListener("dragover", (e) => {
        if (draggedIds.size === 0 || draggedIds.has(block.id)) return;
        e.preventDefault();
        const rect = wrap.getBoundingClientRect();
        dragDropAfter = e.clientY > rect.top + rect.height / 2;
        container.querySelectorAll(".md-block").forEach((el) => el.classList.remove("drag-over-before", "drag-over-after"));
        wrap.classList.add(dragDropAfter ? "drag-over-after" : "drag-over-before");
      });

      wrap.addEventListener("dragleave", (e) => {
        if (e.relatedTarget instanceof Node && wrap.contains(e.relatedTarget)) return;
        wrap.classList.remove("drag-over-before", "drag-over-after");
      });

      wrap.addEventListener("drop", (e) => {
        e.preventDefault();
        e.stopPropagation();
        wrap.classList.remove("drag-over-before", "drag-over-after");
        if (draggedIds.size === 0 || draggedIds.has(block.id)) return;
        const moved = blocks.filter((b) => draggedIds.has(b.id));
        const remaining = blocks.filter((b) => !draggedIds.has(b.id));
        const targetPos = remaining.findIndex((b) => b.id === block.id);
        if (targetPos < 0) return;
        const insertAt = dragDropAfter ? targetPos + 1 : targetPos;
        remaining.splice(insertAt, 0, ...moved);
        const changed = remaining.some((b, i) => b.id !== blocks[i].id);
        draggedIds.clear();
        if (!changed) return;
        blocks.length = 0;
        blocks.push(...remaining);
        blocks.forEach((b, i) => {
          b.type = classifyBlock(b.raw, i === 0);
        });
        commit();
        renderAll();
      });

      const openRawEdit = (initialCursor?: number): void => {
        if (block.type === "table") return;
        if (wrap.classList.contains("editing")) return;
        clearBlockSelection();
        wrap.classList.add("editing");
        wrap.draggable = false;
        const ta = document.createElement("textarea");
        ta.className = "block-textarea";
        ta.rows = 1;
        ta.value = block.raw;
        ta.placeholder = "Digite Markdown ou / para comandos…";
        ta.spellcheck = false;
        const prevContent = wrap.querySelector(".block-body");
        prevContent?.replaceWith(ta);
        const initialRaw = block.raw;
        autoResize(ta);
        ta.focus();
        const pos = initialCursor !== undefined ? Math.min(ta.value.length, Math.max(0, initialCursor)) : ta.value.length;
        ta.setSelectionRange(pos, pos);
        ta.scrollIntoView({ block: "nearest", inline: "nearest" });

        let closed = false;
        const cleanupSlash = attachSlashMenu(ta, (cmd) => {
          autoResize(ta);
          if (cmd.id === "table") {
            closed = true;
            cleanupSlash();
            const split = splitMarkdownBlocks(ta.value);
            blocks.splice(idx, 1, ...split);
            commit();
            renderAll();
          } else if (cmd.id === "frontmatter") {
            closed = true;
            cleanupSlash();
            const cleaned = ta.value.replace(cmd.insert, "").trim();
            if (idx === 0) {
              block.raw = "---\ntitle: \ntags: []\n---";
              block.type = "frontmatter";
              if (cleaned) {
                blocks.splice(1, 0, { id: nextBlockId(), raw: cleaned, type: classifyBlock(cleaned) });
              } else if (blocks.length === 1) {
                blocks.push({ id: nextBlockId(), raw: "", type: "paragraph" });
              }
            } else if (blocks[0]?.type === "frontmatter") {
              if (!cleaned && blocks.length > 1) blocks.splice(idx, 1);
              else {
                block.raw = cleaned;
                block.type = classifyBlock(cleaned, false);
              }
            } else {
              if (!cleaned && blocks.length > 1) blocks.splice(idx, 1);
              else {
                block.raw = cleaned;
                block.type = classifyBlock(cleaned, false);
              }
              blocks.unshift({ id: nextBlockId(), raw: "---\ntitle: \ntags: []\n---", type: "frontmatter" });
            }
            commit();
            renderAll(0);
          }
        });

        ta.addEventListener("input", () => {
          block.raw = ta.value;
          block.type = classifyBlock(ta.value, idx === 0);
          autoResize(ta);
        });

        if (pendingTriggerInput && idx === opts.initialFocusIndex) {
          pendingTriggerInput = false;
          ta.dispatchEvent(new Event("input"));
        }

        const findEditableBlock = (fromIdx: number, dir: -1 | 1): number => {
          for (let j = fromIdx + dir; j >= 0 && j < blocks.length; j += dir) {
            if (blocks[j].type !== "table" && blocks[j].type !== "frontmatter") return j;
          }
          return -1;
        };

        const navigateToBlock = (targetIdx: number, targetCursor: number): void => {
          closed = true;
          cleanupSlash();
          block.raw = ta.value;
          block.type = classifyBlock(ta.value, idx === 0);
          let nextTarget = targetIdx;
          let changed = ta.value !== initialRaw;
          if (block.raw.trim() !== "") {
            const split = splitMarkdownBlocks(block.raw);
            if (split.length > 1) {
              blocks.splice(idx, 1, ...split);
              if (nextTarget > idx) nextTarget += split.length - 1;
              changed = true;
            }
          }
          if (changed) commit();
          renderAll(nextTarget, targetCursor);
        };

        ta.addEventListener("keydown", (e) => {
          if (isSlashMenuOpen()) return;
          if (e.key === "Escape") {
            e.preventDefault();
            ta.blur();
            return;
          }
          if (
            !e.shiftKey &&
            !e.altKey &&
            !e.ctrlKey &&
            !e.metaKey &&
            ta.selectionStart === ta.selectionEnd
          ) {
            const curPos = ta.selectionStart;
            if (e.key === "ArrowLeft" && curPos === 0) {
              const target = findEditableBlock(idx, -1);
              if (target >= 0) {
                e.preventDefault();
                navigateToBlock(target, blocks[target].raw.length);
                return;
              }
            } else if (e.key === "ArrowRight" && curPos === ta.value.length) {
              const target = findEditableBlock(idx, 1);
              if (target >= 0) {
                e.preventDefault();
                navigateToBlock(target, 0);
                return;
              }
            } else if (e.key === "ArrowUp") {
              const onFirstLine =
                curPos === 0 ||
                (() => {
                  const cur = getTextareaCaretViewportCoords(ta, curPos);
                  const first = getTextareaCaretViewportCoords(ta, 0);
                  return Math.abs(cur.y - first.y) < cur.lineHeight * 0.5;
                })();
              if (onFirstLine) {
                const target = findEditableBlock(idx, -1);
                if (target >= 0) {
                  e.preventDefault();
                  const prev = blocks[target].raw;
                  let targetCursor: number;
                  if (curPos === 0) {
                    targetCursor = prev.length;
                  } else {
                    const prevLastStart = prev.lastIndexOf("\n") + 1;
                    const col = curPos - (ta.value.lastIndexOf("\n", curPos - 1) + 1);
                    targetCursor = Math.min(prevLastStart + col, prev.length);
                  }
                  navigateToBlock(target, targetCursor);
                  return;
                }
              }
            } else if (e.key === "ArrowDown") {
              const onLastLine =
                curPos === ta.value.length ||
                (() => {
                  const cur = getTextareaCaretViewportCoords(ta, curPos);
                  const last = getTextareaCaretViewportCoords(ta, ta.value.length);
                  return Math.abs(cur.y - last.y) < cur.lineHeight * 0.5;
                })();
              if (onLastLine) {
                const target = findEditableBlock(idx, 1);
                if (target >= 0) {
                  e.preventDefault();
                  const next = blocks[target].raw;
                  const lineStart = ta.value.lastIndexOf("\n", curPos - 1) + 1;
                  const col = curPos - lineStart;
                  const nextFirstNl = next.indexOf("\n");
                  const nextFirstEnd = nextFirstNl < 0 ? next.length : nextFirstNl;
                  navigateToBlock(target, Math.min(col, nextFirstEnd));
                  return;
                }
              }
            }
          }
          const nonMergeableTypes = new Set<BlockItem["type"]>(["table", "mermaid", "code", "math", "frontmatter"]);
          if (e.key === "Backspace" && ta.selectionStart === 0 && ta.selectionEnd === 0 && idx > 0) {
            if (ta.value === "") {
              e.preventDefault();
              closed = true;
              cleanupSlash();
              const prevIdx = idx - 1;
              blocks.splice(idx, 1);
              const target = blocks[prevIdx];
              commit();
              if (target.type === "table" || target.type === "frontmatter") {
                renderAll();
              } else {
                renderAll(prevIdx, target.raw.length);
              }
              return;
            }
            const prev = blocks[idx - 1];
            if (prev.type === "hr") {
              e.preventDefault();
              closed = true;
              cleanupSlash();
              block.raw = ta.value;
              blocks.splice(idx - 1, 1);
              commit();
              renderAll(idx - 1, 0);
              return;
            }
            if (!nonMergeableTypes.has(prev.type) && !nonMergeableTypes.has(block.type) && block.type !== "hr") {
              e.preventDefault();
              closed = true;
              cleanupSlash();
              const joinPos = prev.raw.length;
              prev.raw = prev.raw + ta.value;
              prev.type = classifyBlock(prev.raw, idx - 1 === 0);
              blocks.splice(idx, 1);
              commit();
              renderAll(idx - 1, joinPos);
              return;
            }
          }
          if (
            e.key === "Delete" &&
            ta.selectionStart === ta.value.length &&
            ta.selectionEnd === ta.value.length &&
            idx < blocks.length - 1
          ) {
            if (ta.value === "") {
              e.preventDefault();
              closed = true;
              cleanupSlash();
              blocks.splice(idx, 1);
              const target = blocks[idx];
              commit();
              if (target.type === "table" || target.type === "frontmatter") {
                renderAll();
              } else {
                renderAll(idx, 0);
              }
              return;
            }
            const next = blocks[idx + 1];
            if (next.type === "hr") {
              e.preventDefault();
              closed = true;
              cleanupSlash();
              block.raw = ta.value;
              blocks.splice(idx + 1, 1);
              commit();
              renderAll(idx, ta.value.length);
              return;
            }
            if (!nonMergeableTypes.has(block.type) && block.type !== "hr" && !nonMergeableTypes.has(next.type)) {
              e.preventDefault();
              closed = true;
              cleanupSlash();
              const joinPos = ta.value.length;
              block.raw = ta.value + next.raw;
              block.type = classifyBlock(block.raw, idx === 0);
              blocks.splice(idx + 1, 1);
              commit();
              renderAll(idx, joinPos);
              return;
            }
          }
          if (e.key === "Enter" && !e.shiftKey) {
            const val = ta.value;
            const start = ta.selectionStart;
            const end = ta.selectionEnd;

            if (block.type === "frontmatter") {
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                ta.blur();
                return;
              }
              const lineStart = val.lastIndexOf("\n", start - 1) + 1;
              const lineEndIdx = val.indexOf("\n", start);
              const lineEnd = lineEndIdx < 0 ? val.length : lineEndIdx;
              const currentLine = val.slice(lineStart, lineEnd);
              const afterLine = val.slice(lineEnd);
              if (lineStart > 0 && /^(?:---|\.\.\.)[ \t]*$/.test(currentLine) && afterLine.trim() === "") {
                e.preventDefault();
                closed = true;
                cleanupSlash();
                block.raw = val.slice(0, lineEnd).trimEnd();
                block.type = "frontmatter";
                if (idx + 1 >= blocks.length) {
                  blocks.push({ id: nextBlockId(), raw: "", type: "paragraph" });
                }
                commit();
                renderAll(idx + 1, 0);
              }
              return;
            }

            if (block.type === "code" || block.type === "mermaid" || block.type === "math") {
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                ta.blur();
              }
              return;
            }

            if (idx === 0 && val.trim() === "---" && start === val.length && end === val.length) {
              e.preventDefault();
              closed = true;
              cleanupSlash();
              block.raw = "---\n---";
              block.type = "frontmatter";
              commit();
              renderAll(0);
              return;
            }

            const lineStart = val.lastIndexOf("\n", start - 1) + 1;
            const lineEndIdx = val.indexOf("\n", start);
            const lineEnd = lineEndIdx < 0 ? val.length : lineEndIdx;
            const currentLine = val.slice(lineStart, lineEnd);

            const todoMatch = /^(\s*)([-*+])\s+\[([ xX])\](\s*)(.*)$/.exec(currentLine);
            if (todoMatch) {
              e.preventDefault();
              if (!todoMatch[5].trim()) {
                const before = val.slice(0, lineStart).replace(/\n$/, "");
                const after = val.slice(lineEnd).replace(/^\n/, "");
                closed = true;
                cleanupSlash();
                if (!before && !after) {
                  block.raw = "";
                  block.type = "paragraph";
                  renderAll(idx, 0);
                } else {
                  block.raw = before;
                  block.type = classifyBlock(before, idx === 0);
                  blocks.splice(idx + 1, 0, { id: nextBlockId(), raw: after, type: after ? classifyBlock(after) : "paragraph" });
                  commit();
                  renderAll(idx + 1, 0);
                }
              } else {
                const insert = `\n${todoMatch[1]}${todoMatch[2]} [ ] `;
                ta.value = val.slice(0, start) + insert + val.slice(end);
                ta.setSelectionRange(start + insert.length, start + insert.length);
                block.raw = ta.value;
                autoResize(ta);
              }
              return;
            }

            const ulMatch = /^(\s*)([-*+])\s+(.*)$/.exec(currentLine);
            if (ulMatch) {
              e.preventDefault();
              if (!ulMatch[3].trim()) {
                const before = val.slice(0, lineStart).replace(/\n$/, "");
                const after = val.slice(lineEnd).replace(/^\n/, "");
                closed = true;
                cleanupSlash();
                if (!before && !after) {
                  block.raw = "";
                  block.type = "paragraph";
                  renderAll(idx, 0);
                } else {
                  block.raw = before;
                  block.type = classifyBlock(before, idx === 0);
                  blocks.splice(idx + 1, 0, { id: nextBlockId(), raw: after, type: after ? classifyBlock(after) : "paragraph" });
                  commit();
                  renderAll(idx + 1, 0);
                }
              } else {
                const insert = `\n${ulMatch[1]}${ulMatch[2]} `;
                ta.value = val.slice(0, start) + insert + val.slice(end);
                ta.setSelectionRange(start + insert.length, start + insert.length);
                block.raw = ta.value;
                autoResize(ta);
              }
              return;
            }

            const olMatch = /^(\s*)(\d+)([.)])\s+(.*)$/.exec(currentLine);
            if (olMatch) {
              e.preventDefault();
              if (!olMatch[4].trim()) {
                const before = val.slice(0, lineStart).replace(/\n$/, "");
                const after = val.slice(lineEnd).replace(/^\n/, "");
                closed = true;
                cleanupSlash();
                if (!before && !after) {
                  block.raw = "";
                  block.type = "paragraph";
                  renderAll(idx, 0);
                } else {
                  block.raw = before;
                  block.type = classifyBlock(before, idx === 0);
                  blocks.splice(idx + 1, 0, { id: nextBlockId(), raw: after, type: after ? classifyBlock(after) : "paragraph" });
                  commit();
                  renderAll(idx + 1, 0);
                }
              } else {
                const nextNum = Number(olMatch[2]) + 1;
                const insert = `\n${olMatch[1]}${nextNum}${olMatch[3]} `;
                ta.value = val.slice(0, start) + insert + val.slice(end);
                ta.setSelectionRange(start + insert.length, start + insert.length);
                block.raw = ta.value;
                autoResize(ta);
              }
              return;
            }

            const qMatch = /^(\s*>+\s?)(.*)$/.exec(currentLine);
            if (qMatch) {
              e.preventDefault();
              if (!qMatch[2].trim()) {
                const before = val.slice(0, lineStart).replace(/\n$/, "");
                const after = val.slice(lineEnd).replace(/^\n/, "");
                closed = true;
                cleanupSlash();
                block.raw = before;
                blocks.splice(idx + 1, 0, { id: nextBlockId(), raw: after, type: after ? classifyBlock(after) : "paragraph" });
                commit();
                renderAll(idx + 1, 0);
              } else {
                const insert = `\n${qMatch[1].trimEnd()} `;
                ta.value = val.slice(0, start) + insert + val.slice(end);
                ta.setSelectionRange(start + insert.length, start + insert.length);
                block.raw = ta.value;
                autoResize(ta);
              }
              return;
            }

            e.preventDefault();
            closed = true;
            cleanupSlash();
            const before = val.slice(0, start);
            const after = val.slice(end);
            block.raw = before;
            block.type = classifyBlock(before, idx === 0);
            blocks.splice(idx + 1, 0, {
              id: nextBlockId(),
              raw: after,
              type: after.trim() ? classifyBlock(after) : "paragraph",
            });
            commit();
            renderAll(idx + 1, 0);
          }
        });

        ta.addEventListener("blur", () => {
          if (closed) return;
          closed = true;
          cleanupSlash();
          const split = block.raw.trim() !== "" ? splitMarkdownBlocks(block.raw) : [];
          if (split.length > 1) {
            blocks.splice(idx, 1, ...split);
            commit();
          } else if (ta.value !== initialRaw) {
            commit();
          }
          renderAll();
        });
      };

      // Interactive Obsidian-style YAML Frontmatter Card (strictly index 0)
      if (idx === 0 && block.type === "frontmatter") {
        const fm = parseFrontmatter(block.raw);
        if (fm) {
          const entries: FrontmatterEntry[] = fm.entries.map((e) => ({
            key: e.key,
            kind: e.kind,
            values: [...e.values],
          }));

          const body = document.createElement("div");
          body.className = "block-body fm-block-wrap";
          const card = document.createElement("div");
          card.className = `fm-card${fmCollapsed ? " collapsed" : ""}`;
          card.dataset.fm = "true";

          const header = document.createElement("div");
          header.className = "fm-header";
          const headerLeft = document.createElement("span");
          headerLeft.className = "fm-header-left";
          const titleSpan = document.createElement("span");
          titleSpan.textContent = "Propriedades";
          const countSpan = document.createElement("span");
          countSpan.className = "fm-count";
          countSpan.textContent = String(entries.length);
          headerLeft.append(titleSpan, countSpan);

          const actions = document.createElement("span");
          actions.className = "fm-header-actions";
          const yamlBtn = document.createElement("button");
          yamlBtn.type = "button";
          yamlBtn.className = "fm-action-btn";
          yamlBtn.title = "Editar YAML bruto";
          yamlBtn.textContent = "YAML";
          yamlBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            openRawEdit();
          });

          const toggle = document.createElement("button");
          toggle.type = "button";
          toggle.className = "fm-toggle-btn fm-action-btn";
          toggle.textContent = fmCollapsed ? "Mostrar" : "Ocultar";
          toggle.addEventListener("click", (e) => {
            e.stopPropagation();
            fmCollapsed = card.classList.toggle("collapsed");
            toggle.textContent = fmCollapsed ? "Mostrar" : "Ocultar";
          });
          actions.append(yamlBtn, toggle);
          header.append(headerLeft, actions);

          const rowsWrap = document.createElement("div");
          rowsWrap.className = "fm-body fm-rows";

          const saveFm = (): void => {
            countSpan.textContent = String(entries.filter((en) => en.key.trim().length > 0).length);
            block.raw = serializeFrontmatter(entries);
            block.type = "frontmatter";
            commit();
          };

          const renderFmRows = (focusKeyIdx?: number): void => {
            rowsWrap.innerHTML = "";
            if (entries.length === 0) {
              const empty = document.createElement("div");
              empty.className = "fm-empty";
              empty.textContent = "Nenhuma propriedade adicionada.";
              rowsWrap.appendChild(empty);
            }
            entries.forEach((entry, rIdx) => {
              const row = document.createElement("div");
              row.className = "fm-row";

              const keyInput = document.createElement("input");
              keyInput.type = "text";
              keyInput.className = "fm-key-input";
              keyInput.value = entry.key;
              keyInput.placeholder = "chave";
              keyInput.spellcheck = false;
              keyInput.addEventListener("blur", () => {
                const nextKey = keyInput.value.trim();
                if (!nextKey && entry.values.every((v) => !v.trim())) {
                  entries.splice(rIdx, 1);
                  saveFm();
                  renderFmRows();
                  return;
                }
                entry.key = nextKey;
                if ((nextKey === "tags" || nextKey === "aliases") && entry.kind === "text" && entry.values.every((v) => !v.trim())) {
                  entry.kind = "list";
                  entry.values = [];
                  saveFm();
                  renderFmRows();
                  return;
                }
                saveFm();
              });
              keyInput.addEventListener("keydown", (e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  keyInput.blur();
                }
              });

              const valWrap = document.createElement("div");
              valWrap.className = "fm-val";

              if (entry.kind === "list") {
                const listEl = document.createElement("div");
                listEl.className = "fm-chip-list";
                entry.values.forEach((chipVal, cIdx) => {
                  const chip = document.createElement("span");
                  chip.className = "fm-chip";
                  chip.textContent = chipVal;
                  const rm = document.createElement("button");
                  rm.type = "button";
                  rm.className = "fm-chip-remove";
                  rm.textContent = "×";
                  rm.title = "Remover item";
                  rm.addEventListener("click", (e) => {
                    e.stopPropagation();
                    entry.values.splice(cIdx, 1);
                    saveFm();
                    renderFmRows();
                  });
                  chip.appendChild(rm);
                  listEl.appendChild(chip);
                });
                const chipInput = document.createElement("input");
                chipInput.type = "text";
                chipInput.className = "fm-chip-input";
                chipInput.placeholder = "+ item";
                chipInput.spellcheck = false;
                const commitChip = (): void => {
                  const rawItems = chipInput.value
                    .split(",")
                    .map((v) => v.trim())
                    .filter(Boolean);
                  if (rawItems.length === 0) return;
                  entry.values.push(...rawItems);
                  chipInput.value = "";
                  saveFm();
                  renderFmRows();
                };
                chipInput.addEventListener("keydown", (e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    commitChip();
                  } else if (e.key === "Backspace" && chipInput.value === "" && entry.values.length > 0) {
                    entry.values.pop();
                    saveFm();
                    renderFmRows();
                  }
                });
                chipInput.addEventListener("blur", commitChip);
                listEl.appendChild(chipInput);
                valWrap.appendChild(listEl);
              } else if (entry.kind === "boolean") {
                const label = document.createElement("label");
                label.className = "fm-bool-wrap";
                const cb = document.createElement("input");
                cb.type = "checkbox";
                cb.className = "fm-bool-input";
                cb.checked = entry.values[0] === "true";
                const txt = document.createElement("span");
                txt.textContent = cb.checked ? "true" : "false";
                cb.addEventListener("change", () => {
                  entry.values = [cb.checked ? "true" : "false"];
                  txt.textContent = cb.checked ? "true" : "false";
                  saveFm();
                });
                label.append(cb, txt);
                valWrap.appendChild(label);
              } else {
                const valInput = document.createElement("input");
                valInput.type = "text";
                valInput.className = "fm-val-input";
                valInput.value = entry.values[0] ?? "";
                valInput.placeholder = "Valor…";
                const commitVal = (): void => {
                  const next = valInput.value.trim();
                  if (/^(true|false)$/i.test(next)) {
                    entry.kind = "boolean";
                    entry.values = [next.toLowerCase()];
                    saveFm();
                    renderFmRows();
                    return;
                  }
                  if (next.startsWith("[") && next.endsWith("]")) {
                    const inner = next.slice(1, -1).trim();
                    entry.kind = "list";
                    entry.values = inner ? inner.split(",").map((v) => v.trim()).filter(Boolean) : [];
                    saveFm();
                    renderFmRows();
                    return;
                  }
                  entry.values = [valInput.value];
                  saveFm();
                };
                valInput.addEventListener("blur", commitVal);
                valInput.addEventListener("keydown", (e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    valInput.blur();
                  }
                });
                valWrap.appendChild(valInput);
              }

              const delBtn = document.createElement("button");
              delBtn.type = "button";
              delBtn.className = "fm-row-del";
              delBtn.title = "Remover propriedade";
              delBtn.textContent = "×";
              delBtn.addEventListener("click", (e) => {
                e.stopPropagation();
                entries.splice(rIdx, 1);
                saveFm();
                renderFmRows();
              });

              row.append(keyInput, valWrap, delBtn);
              rowsWrap.appendChild(row);
              if (focusKeyIdx === rIdx) {
                window.setTimeout(() => keyInput.focus(), 0);
              }
            });
          };

          const footer = document.createElement("div");
          footer.className = "fm-footer";
          const addBtn = document.createElement("button");
          addBtn.type = "button";
          addBtn.className = "fm-add-btn";
          addBtn.textContent = "+ Adicionar propriedade";
          addBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            if (fmCollapsed) {
              fmCollapsed = false;
              card.classList.remove("collapsed");
              toggle.textContent = "Ocultar";
            }
            entries.push({ key: "", kind: "text", values: [""] });
            renderFmRows(entries.length - 1);
          });
          footer.appendChild(addBtn);

          card.append(header, rowsWrap, footer);
          body.appendChild(card);
          wrap.appendChild(body);
          container.appendChild(wrap);
          renderFmRows();
          if (focusIndex === 0) {
            if (entries.length === 0) {
              entries.push({ key: "", kind: "text", values: [""] });
              renderFmRows(0);
            } else {
              window.setTimeout(() => {
                rowsWrap.querySelector<HTMLInputElement>(".fm-val-input, .fm-chip-input, .fm-key-input")?.focus();
              }, 0);
            }
          }
          return;
        }
      }

      // Google Sheets / Obsidian-pure Table Block (ALWAYS rendered as table in Preview)
      if (block.type === "table") {
        const parsed = parseMarkdownTable(block.raw);
        if (parsed) {
          wrap.appendChild(
            createSpreadsheetTable(
              parsed,
              signal,
              clearBlockSelection,
              (updated) => {
                block.raw = serializeMarkdownTable(updated);
                commit();
              },
              () => {
                block.raw = serializeMarkdownTable(parsed);
                commit();
                renderAll();
              },
              () => {
                selectedBlockIds.delete(block.id);
                if (blocks.length <= 1) blocks[0] = { id: nextBlockId(), raw: "", type: "paragraph" };
                else blocks.splice(idx, 1);
                commit();
                renderAll();
              },
            ),
          );
          container.appendChild(wrap);
          return;
        }
      }

      // Standard rendered block
      const body = document.createElement("div");
      body.className = "block-body md-rendered";
      if (!block.raw.trim()) {
        body.innerHTML =
          blocks.length === 1
            ? `<p class="block-placeholder">Clique para escrever ou digite <code>/</code> para comandos…</p>`
            : `<p class="block-empty-line">&nbsp;</p>`;
      } else {
        body.innerHTML = renderMarkdown(block.raw).html;
        onRenderBlock?.(body);
      }

      // Real interactive checkbox toggle in-place (never enters edit mode)
      const checkboxes = body.querySelectorAll<HTMLInputElement>("input.task-checkbox");
      checkboxes.forEach((cb, cbIdx) => {
        cb.disabled = false;
        cb.addEventListener("click", (e) => {
          e.stopPropagation();
          let seen = 0;
          block.raw = block.raw.replace(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\](?:\s|$))/gm, (m, p1, ch, p3) => {
            const cur = seen++;
            if (cur === cbIdx) {
              return `${p1}${ch.toLowerCase() === "x" ? " " : "x"}${p3}`;
            }
            return m;
          });
          commit();
        });
      });

      body.addEventListener("click", (e) => {
        if (suppressNextClick) {
          suppressNextClick = false;
          return;
        }
        const target = e.target as HTMLElement | null;
        if (
          target?.closest(
            "a, button, summary, input, label, select, option, textarea, audio, video, .code-copy, .fm-toggle-btn",
          )
        ) {
          return;
        }
        openRawEdit();
      });

      wrap.appendChild(body);
      container.appendChild(wrap);

      if (idx === focusIndex) {
        openRawEdit(cursorPos);
      }
    });

    const tail = document.createElement("div");
    tail.className = "block-tail";
    tail.addEventListener("click", () => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      blocks.push({ id: nextBlockId(), raw: "", type: "paragraph" });
      renderAll(blocks.length - 1, 0);
    });
    container.appendChild(tail);

    void renderMermaidIn(container, mode, generation, isCurrent);
  };

  // Rectangular marquee selection of blocks (does not hijack dragging selected blocks)
  let marqueeEl: HTMLElement | null = null;
  let startX = 0;
  let startY = 0;
  let draggingMarquee = false;

  editorArea.addEventListener(
    "pointerdown",
    (e: PointerEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (
        !target ||
        target.closest(".block-textarea, .obsidian-table, .block-gutter, [contenteditable], a, button, input, .slash-menu, .md-block.block-selected")
      ) {
        return;
      }
      const areaRect = editorArea.getBoundingClientRect();
      const docScrollHeight = editorArea.scrollHeight;
      const docScrollWidth = editorArea.scrollWidth;
      startX = e.clientX - areaRect.left + editorArea.scrollLeft;
      startY = e.clientY - areaRect.top + editorArea.scrollTop;
      draggingMarquee = false;
      let lastClientX = e.clientX;
      let lastClientY = e.clientY;
      let rafId = 0;
      let lastFrameTime = 0;
      let ended = false;

      const updateMarquee = (): void => {
        if (!draggingMarquee || !marqueeEl) return;
        const rect = editorArea.getBoundingClientRect();
        const curX = Math.max(0, Math.min(docScrollWidth, lastClientX - rect.left + editorArea.scrollLeft));
        const curY = Math.max(0, Math.min(docScrollHeight, lastClientY - rect.top + editorArea.scrollTop));
        const left = Math.min(startX, curX);
        const top = Math.min(startY, curY);
        const width = Math.abs(curX - startX);
        const height = Math.abs(curY - startY);
        marqueeEl.style.left = `${left}px`;
        marqueeEl.style.top = `${top}px`;
        marqueeEl.style.width = `${width}px`;
        marqueeEl.style.height = `${height}px`;

        selectedBlockIds.clear();
        const boxRight = left + width;
        const boxBottom = top + height;
        container.querySelectorAll<HTMLElement>(".md-block").forEach((el) => {
          const r = el.getBoundingClientRect();
          const elLeft = r.left - rect.left + editorArea.scrollLeft;
          const elTop = r.top - rect.top + editorArea.scrollTop;
          const elRight = elLeft + r.width;
          const elBottom = elTop + r.height;
          const intersects = !(elRight < left || elLeft > boxRight || elBottom < top || elTop > boxBottom);
          el.classList.toggle("block-selected", intersects);
          if (intersects && el.dataset.blockId) selectedBlockIds.add(el.dataset.blockId);
        });
      };

      const tickAutoScroll = (now: number): void => {
        if (ended || !draggingMarquee) return;
        const dt = lastFrameTime ? Math.min(48, now - lastFrameTime) / 16 : 1;
        lastFrameTime = now;
        const rect = editorArea.getBoundingClientRect();
        const EDGE = 52;
        let dy = 0;
        if (lastClientY < rect.top + EDGE) {
          const dist = rect.top + EDGE - lastClientY;
          dy = -Math.max(4, Math.min(28, (dist / 90) * 26)) * dt;
        } else if (lastClientY > rect.bottom - EDGE) {
          const dist = lastClientY - (rect.bottom - EDGE);
          dy = Math.max(4, Math.min(28, (dist / 90) * 26)) * dt;
        }
        if (dy !== 0) {
          const maxScrollTop = Math.max(0, docScrollHeight - editorArea.clientHeight);
          const nextTop = Math.max(0, Math.min(maxScrollTop, editorArea.scrollTop + dy));
          if (Math.abs(nextTop - editorArea.scrollTop) >= 0.5) {
            editorArea.scrollTop = nextTop;
            updateMarquee();
          }
        }
        rafId = window.requestAnimationFrame(tickAutoScroll);
      };

      const onMove = (me: PointerEvent): void => {
        lastClientX = me.clientX;
        lastClientY = me.clientY;
        const rect = editorArea.getBoundingClientRect();
        const curX = me.clientX - rect.left + editorArea.scrollLeft;
        const curY = me.clientY - rect.top + editorArea.scrollTop;
        if (!draggingMarquee && Math.hypot(curX - startX, curY - startY) >= 8) {
          draggingMarquee = true;
          window.getSelection()?.removeAllRanges();
          marqueeEl = document.createElement("div");
          marqueeEl.className = "marquee-box";
          editorArea.appendChild(marqueeEl);
          lastFrameTime = 0;
          rafId = window.requestAnimationFrame(tickAutoScroll);
        }
        updateMarquee();
      };

      const onUp = (): void => {
        if (ended) return;
        ended = true;
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        window.removeEventListener("blur", onUp);
        if (marqueeEl) {
          marqueeEl.remove();
          marqueeEl = null;
        }
        if (draggingMarquee) {
          suppressNextClick = true;
          container.querySelectorAll<HTMLElement>(".md-block").forEach((el) => {
            const id = el.dataset.blockId ?? "";
            el.draggable = selectedBlockIds.size > 1 && selectedBlockIds.has(id);
          });
          window.setTimeout(() => (suppressNextClick = false), 50);
        }
        draggingMarquee = false;
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
      window.addEventListener("blur", onUp);
      signal.addEventListener("abort", onUp, { once: true });
    },
    { signal },
  );

  // Global keyboard shortcuts for selected blocks
  document.addEventListener(
    "keydown",
    (e: KeyboardEvent) => {
      if (selectedBlockIds.size === 0) return;
      const active = document.activeElement as HTMLElement | null;
      if (active && (active.tagName === "TEXTAREA" || active.tagName === "INPUT" || active.isContentEditable)) return;
      if (document.querySelector(".modal-backdrop")) return;

      if (e.key === "Escape") {
        clearBlockSelection();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        const remaining = blocks.filter((b) => !selectedBlockIds.has(b.id));
        blocks.length = 0;
        if (remaining.length === 0) blocks.push({ id: nextBlockId(), raw: "", type: "paragraph" });
        else blocks.push(...remaining);
        selectedBlockIds.clear();
        commit();
        renderAll();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
        const text = blocks
          .filter((b) => selectedBlockIds.has(b.id))
          .map((b) => b.raw)
          .join("\n\n");
        if (text && navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(text).catch(() => undefined);
        }
      }
    },
    { signal },
  );

  renderAll(opts.initialFocusIndex, opts.initialCursorPos);
}

// ---------- Google Sheets / Obsidian-Style Table (NO handle bars!) ----------

function createSpreadsheetTable(
  parsed: ParsedTable,
  signal: AbortSignal,
  clearBlockSelection: () => void,
  onSilentUpdate: (t: ParsedTable) => void,
  onStructureChange: () => void,
  onDeleteTable: () => void,
): HTMLElement {
  const outer = document.createElement("div");
  outer.className = "block-body obsidian-table-outer";
  outer.tabIndex = -1;

  let anchor: { r: number; c: number } | null = null;
  let focusCell: { r: number; c: number } | null = null;
  let editingCell: { r: number; c: number } | null = null;
  let editingOriginalText = "";

  const totalRows = (): number => parsed.rows.length + 1;
  const totalCols = (): number => parsed.headers.length;

  const getCellText = (r: number, c: number): string => (r === 0 ? parsed.headers[c] ?? "" : parsed.rows[r - 1]?.[c] ?? "");
  const setCellText = (r: number, c: number, val: string): void => {
    if (r === 0) parsed.headers[c] = val;
    else if (parsed.rows[r - 1]) parsed.rows[r - 1][c] = val;
  };

  const getRange = (): { rMin: number; rMax: number; cMin: number; cMax: number } | null => {
    if (!anchor || !focusCell) return null;
    return {
      rMin: Math.min(anchor.r, focusCell.r),
      rMax: Math.max(anchor.r, focusCell.r),
      cMin: Math.min(anchor.c, focusCell.c),
      cMax: Math.max(anchor.c, focusCell.c),
    };
  };

  const getCellEl = (r: number, c: number): HTMLElement | null =>
    table.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${c}"]`);

  const applySelectionUI = (): void => {
    table.querySelectorAll(".cell-selected, .sel-top, .sel-bottom, .sel-left, .sel-right, .cell-anchor").forEach((el) => {
      el.classList.remove("cell-selected", "sel-top", "sel-bottom", "sel-left", "sel-right", "cell-anchor");
    });
    const range = getRange();
    if (!range) return;
    for (let r = range.rMin; r <= range.rMax; r++) {
      for (let c = range.cMin; c <= range.cMax; c++) {
        const el = getCellEl(r, c);
        if (!el) continue;
        el.classList.add("cell-selected");
        if (r === range.rMin) el.classList.add("sel-top");
        if (r === range.rMax) el.classList.add("sel-bottom");
        if (c === range.cMin) el.classList.add("sel-left");
        if (c === range.cMax) el.classList.add("sel-right");
        if (anchor && r === anchor.r && c === anchor.c) el.classList.add("cell-anchor");
      }
    }
  };

  const clearSelection = (): void => {
    anchor = null;
    focusCell = null;
    applySelectionUI();
  };

  const commitEditingCell = (): void => {
    if (!editingCell) return;
    const { r, c } = editingCell;
    const el = getCellEl(r, c);
    editingCell = null;
    if (!el) return;
    const next = el.textContent ?? "";
    el.contentEditable = "false";
    el.classList.remove("cell-editing");
    if (next !== editingOriginalText) {
      setCellText(r, c, next);
      onSilentUpdate(parsed);
    }
  };

  const startEditingCell = (r: number, c: number, replaceWith?: string): void => {
    if (editingCell && editingCell.r === r && editingCell.c === c) return;
    commitEditingCell();
    const el = getCellEl(r, c);
    if (!el) return;
    anchor = { r, c };
    focusCell = { r, c };
    applySelectionUI();
    editingCell = { r, c };
    editingOriginalText = getCellText(r, c);
    el.contentEditable = "true";
    el.classList.add("cell-editing");
    if (replaceWith !== undefined) {
      el.textContent = replaceWith;
    }
    el.focus();
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };

  const grid = document.createElement("div");
  grid.className = "obsidian-table-grid";

  const scrollWrap = document.createElement("div");
  scrollWrap.className = "obsidian-table-scroll";

  const table = document.createElement("table");
  table.className = "md-table obsidian-table";

  const openTableCtx = (e: MouseEvent, r: number, c: number): void => {
    e.preventDefault();
    e.stopPropagation();
    commitEditingCell();
    const existing = getRange();
    if (!existing || r < existing.rMin || r > existing.rMax || c < existing.cMin || c > existing.cMax) {
      anchor = { r, c };
      focusCell = { r, c };
      applySelectionUI();
    }
    const range = getRange()!;
    const bodyStart = Math.max(0, range.rMin - 1);
    const bodyEnd = range.rMax - 1;
    const hasBodyRows = range.rMax >= 1;
    const rowCount = hasBodyRows ? bodyEnd - bodyStart + 1 : 0;
    const colCount = range.cMax - range.cMin + 1;

    const colAlign = parsed.aligns[range.cMin] ?? "left";
    openPopupMenu({
      x: e.clientX,
      y: e.clientY,
      label: "Menu da tabela",
      className: "table-ctx-menu",
      returnFocusTo: outer,
      items: [
        {
          label: "Copiar",
          shortcut: "Ctrl+C",
          icon: "copy",
          action: () => {
            const lines: string[] = [];
            for (let ri = range.rMin; ri <= range.rMax; ri++) {
              const vals: string[] = [];
              for (let ci = range.cMin; ci <= range.cMax; ci++) {
                vals.push(ri === 0 ? (parsed.headers[ci] ?? "") : (parsed.rows[ri - 1]?.[ci] ?? ""));
              }
              lines.push(vals.join("\t"));
            }
            void navigator.clipboard?.writeText(lines.join("\n"));
          },
        },
        {
          label: "Colar",
          shortcut: "Ctrl+V",
          action: () => {
            void navigator.clipboard?.readText().then((tsv) => {
              if (!tsv) return;
              const matrix = tsv.replace(/\r\n/g, "\n").split("\n").map((line) => line.split("\t"));
              while (parsed.headers.length < range.cMin + matrix[0].length) {
                parsed.headers.push("Coluna");
                parsed.aligns.push("left");
                parsed.rows.forEach((row) => row.push(""));
              }
              while (totalRows() < range.rMin + matrix.length) {
                parsed.rows.push(parsed.headers.map(() => ""));
              }
              matrix.forEach((rowVals, dr) => {
                rowVals.forEach((val, dc) => {
                  const rr = range.rMin + dr;
                  const cc = range.cMin + dc;
                  if (rr === 0) parsed.headers[cc] = val;
                  else if (parsed.rows[rr - 1]) parsed.rows[rr - 1][cc] = val;
                });
              });
              onStructureChange();
            });
          },
        },
        {
          label: "Limpar células",
          shortcut: "Del",
          action: () => {
            for (let ri = range.rMin; ri <= range.rMax; ri++) {
              for (let ci = range.cMin; ci <= range.cMax; ci++) {
                if (ri === 0) parsed.headers[ci] = "";
                else if (parsed.rows[ri - 1]) parsed.rows[ri - 1][ci] = "";
              }
            }
            onStructureChange();
          },
        },
        { type: "separator" },
        {
          label: "Mover linha para cima",
          disabled: !hasBodyRows || bodyStart <= 0,
          action: () => {
            const slice = parsed.rows.splice(bodyStart, rowCount);
            parsed.rows.splice(bodyStart - 1, 0, ...slice);
            onStructureChange();
          },
        },
        {
          label: "Mover linha para baixo",
          disabled: !hasBodyRows || bodyEnd >= parsed.rows.length - 1,
          action: () => {
            const slice = parsed.rows.splice(bodyStart, rowCount);
            parsed.rows.splice(bodyStart + 1, 0, ...slice);
            onStructureChange();
          },
        },
        {
          label: "Mover coluna para a esquerda",
          disabled: range.cMin <= 0,
          action: () => {
            const hs = parsed.headers.splice(range.cMin, colCount);
            parsed.headers.splice(range.cMin - 1, 0, ...hs);
            const as = parsed.aligns.splice(range.cMin, colCount);
            parsed.aligns.splice(range.cMin - 1, 0, ...as);
            parsed.rows.forEach((row) => {
              const cs = row.splice(range.cMin, colCount);
              row.splice(range.cMin - 1, 0, ...cs);
            });
            onStructureChange();
          },
        },
        {
          label: "Mover coluna para a direita",
          disabled: range.cMax >= totalCols() - 1,
          action: () => {
            const hs = parsed.headers.splice(range.cMin, colCount);
            parsed.headers.splice(range.cMin + 1, 0, ...hs);
            const as = parsed.aligns.splice(range.cMin, colCount);
            parsed.aligns.splice(range.cMin + 1, 0, ...as);
            parsed.rows.forEach((row) => {
              const cs = row.splice(range.cMin, colCount);
              row.splice(range.cMin + 1, 0, ...cs);
            });
            onStructureChange();
          },
        },
        { type: "separator" },
        {
          label: "Inserir linha acima",
          disabled: range.rMin === 0,
          action: () => {
            parsed.rows.splice(bodyStart, 0, parsed.headers.map(() => ""));
            onStructureChange();
          },
        },
        {
          label: "Inserir linha abaixo",
          action: () => {
            parsed.rows.splice(range.rMax === 0 ? 0 : range.rMax, 0, parsed.headers.map(() => ""));
            onStructureChange();
          },
        },
        {
          label: "Duplicar linha",
          disabled: !hasBodyRows,
          action: () => {
            const clones = parsed.rows.slice(bodyStart, bodyEnd + 1).map((row) => [...row]);
            parsed.rows.splice(bodyEnd + 1, 0, ...clones);
            onStructureChange();
          },
        },
        {
          label: "Inserir coluna à esquerda",
          action: () => {
            parsed.headers.splice(range.cMin, 0, "Coluna");
            parsed.aligns.splice(range.cMin, 0, "left");
            parsed.rows.forEach((row) => row.splice(range.cMin, 0, ""));
            onStructureChange();
          },
        },
        {
          label: "Inserir coluna à direita",
          action: () => {
            parsed.headers.splice(range.cMax + 1, 0, "Coluna");
            parsed.aligns.splice(range.cMax + 1, 0, "left");
            parsed.rows.forEach((row) => row.splice(range.cMax + 1, 0, ""));
            onStructureChange();
          },
        },
        { type: "separator" },
        {
          label: "Alinhar à esquerda",
          role: "menuitemradio",
          checked: colAlign === "left",
          action: () => {
            for (let c = range.cMin; c <= range.cMax; c++) parsed.aligns[c] = "left";
            onStructureChange();
          },
        },
        {
          label: "Centralizar",
          role: "menuitemradio",
          checked: colAlign === "center",
          action: () => {
            for (let c = range.cMin; c <= range.cMax; c++) parsed.aligns[c] = "center";
            onStructureChange();
          },
        },
        {
          label: "Alinhar à direita",
          role: "menuitemradio",
          checked: colAlign === "right",
          action: () => {
            for (let c = range.cMin; c <= range.cMax; c++) parsed.aligns[c] = "right";
            onStructureChange();
          },
        },
        { type: "separator" },
        {
          label: rowCount > 1 ? `Excluir ${rowCount} linhas` : "Excluir linha",
          danger: true,
          disabled: !hasBodyRows,
          action: () => {
            parsed.rows.splice(bodyStart, rowCount);
            onStructureChange();
          },
        },
        {
          label: colCount > 1 ? `Excluir ${colCount} colunas` : "Excluir coluna",
          danger: true,
          disabled: totalCols() - colCount < 1,
          action: () => {
            parsed.headers.splice(range.cMin, colCount);
            parsed.aligns.splice(range.cMin, colCount);
            parsed.rows.forEach((row) => row.splice(range.cMin, colCount));
            onStructureChange();
          },
        },
        {
          label: "Excluir tabela",
          danger: true,
          icon: "trash",
          action: () => onDeleteTable(),
        },
      ],
    });
  };

  const attachCellEvents = (el: HTMLElement, r: number, c: number): void => {
    el.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (editingCell && editingCell.r === r && editingCell.c === c) return;
      commitEditingCell();
      e.preventDefault();
      clearBlockSelection();
      if (e.shiftKey && anchor) {
        focusCell = { r, c };
      } else {
        anchor = { r, c };
        focusCell = { r, c };
      }
      applySelectionUI();
      outer.focus({ preventScroll: true });

      const tableScroll = outer.querySelector<HTMLElement>(".obsidian-table-scroll");
      let lastX = e.clientX;
      let lastY = e.clientY;
      let tblRaf = 0;
      let tblEnded = false;

      const updateCellAtPointer = (): void => {
        const tblRect = table.getBoundingClientRect();
        const clampedX = Math.max(tblRect.left + 2, Math.min(tblRect.right - 2, lastX));
        const clampedY = Math.max(tblRect.top + 2, Math.min(tblRect.bottom - 2, lastY));
        const hit = document.elementFromPoint(clampedX, clampedY) as HTMLElement | null;
        const cell = hit?.closest<HTMLElement>("th[data-c], td[data-c]");
        if (!cell || !table.contains(cell)) return;
        const nr = Number(cell.dataset.r);
        const nc = Number(cell.dataset.c);
        if (!focusCell || nr !== focusCell.r || nc !== focusCell.c) {
          focusCell = { r: nr, c: nc };
          applySelectionUI();
        }
      };

      const tickTableScroll = (): void => {
        if (tblEnded) return;
        let scrolled = false;
        const areaRect = editorArea.getBoundingClientRect();
        if (lastY < areaRect.top + 44) {
          const prev = editorArea.scrollTop;
          editorArea.scrollTop = Math.max(0, prev - Math.min(20, (areaRect.top + 44 - lastY) * 0.4 + 4));
          scrolled = editorArea.scrollTop !== prev;
        } else if (lastY > areaRect.bottom - 44) {
          const prev = editorArea.scrollTop;
          editorArea.scrollTop += Math.min(20, (lastY - (areaRect.bottom - 44)) * 0.4 + 4);
          scrolled = editorArea.scrollTop !== prev;
        }
        if (tableScroll) {
          const sr = tableScroll.getBoundingClientRect();
          if (lastX < sr.left + 36) {
            const prev = tableScroll.scrollLeft;
            tableScroll.scrollLeft = Math.max(0, prev - Math.min(20, (sr.left + 36 - lastX) * 0.4 + 4));
            scrolled = scrolled || tableScroll.scrollLeft !== prev;
          } else if (lastX > sr.right - 36) {
            const prev = tableScroll.scrollLeft;
            tableScroll.scrollLeft += Math.min(20, (lastX - (sr.right - 36)) * 0.4 + 4);
            scrolled = scrolled || tableScroll.scrollLeft !== prev;
          }
        }
        if (scrolled) updateCellAtPointer();
        tblRaf = window.requestAnimationFrame(tickTableScroll);
      };

      const onMove = (me: MouseEvent): void => {
        lastX = me.clientX;
        lastY = me.clientY;
        updateCellAtPointer();
      };

      const onUp = (): void => {
        if (tblEnded) return;
        tblEnded = true;
        if (tblRaf) window.cancelAnimationFrame(tblRaf);
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        window.removeEventListener("blur", onUp);
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
      window.addEventListener("blur", onUp);
      tblRaf = window.requestAnimationFrame(tickTableScroll);
    });

    el.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      startEditingCell(r, c);
    });

    el.addEventListener("contextmenu", (e) => openTableCtx(e, r, c));

    el.addEventListener("keydown", (e) => {
      if (!editingCell || editingCell.r !== r || editingCell.c !== c) return;
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        commitEditingCell();
        const nr = Math.min(totalRows() - 1, r + 1);
        anchor = { r: nr, c };
        focusCell = { r: nr, c };
        applySelectionUI();
        outer.focus({ preventScroll: true });
      } else if (e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        commitEditingCell();
        let nc = c + (e.shiftKey ? -1 : 1);
        let nr = r;
        if (nc >= totalCols()) {
          nc = 0;
          nr = Math.min(totalRows() - 1, r + 1);
        } else if (nc < 0) {
          nc = totalCols() - 1;
          nr = Math.max(0, r - 1);
        }
        anchor = { r: nr, c: nc };
        focusCell = { r: nr, c: nc };
        applySelectionUI();
        outer.focus({ preventScroll: true });
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        el.textContent = editingOriginalText;
        editingCell = null;
        el.contentEditable = "false";
        el.classList.remove("cell-editing");
        outer.focus({ preventScroll: true });
      }
    });

    el.addEventListener("blur", () => {
      if (editingCell && editingCell.r === r && editingCell.c === c) {
        commitEditingCell();
      }
    });

    el.addEventListener("paste", (e) => {
      if (!editingCell || editingCell.r !== r || editingCell.c !== c) return;
      e.preventDefault();
      const text = e.clipboardData?.getData("text/plain") ?? "";
      document.execCommand("insertText", false, text);
    });
  };

  // Spreadsheet keyboard navigation, edit start, and clear cells on outer
  outer.addEventListener("keydown", (e) => {
    if (editingCell || !anchor || !focusCell) return;
    if (e.key === "Escape") {
      clearSelection();
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation();
      const range = getRange()!;
      let changed = false;
      for (let r = range.rMin; r <= range.rMax; r++) {
        for (let c = range.cMin; c <= range.cMax; c++) {
          if (getCellText(r, c) !== "") {
            setCellText(r, c, "");
            const el = getCellEl(r, c);
            if (el) el.textContent = "";
            changed = true;
          }
        }
      }
      if (changed) onSilentUpdate(parsed);
      return;
    }
    if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      e.stopPropagation();
      startEditingCell(anchor.r, anchor.c);
      return;
    }
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      const target = e.shiftKey ? focusCell : anchor;
      let nr = target.r;
      let nc = target.c;
      if (e.key === "ArrowUp") nr = Math.max(0, nr - 1);
      if (e.key === "ArrowDown") nr = Math.min(totalRows() - 1, nr + 1);
      if (e.key === "ArrowLeft") nc = Math.max(0, nc - 1);
      if (e.key === "ArrowRight") nc = Math.min(totalCols() - 1, nc + 1);
      if (e.shiftKey) {
        focusCell = { r: nr, c: nc };
      } else {
        anchor = { r: nr, c: nc };
        focusCell = { r: nr, c: nc };
      }
      applySelectionUI();
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && e.key.length === 1) {
      e.preventDefault();
      e.stopPropagation();
      startEditingCell(anchor.r, anchor.c, e.key);
    }
  });

  // TSV Copy & Paste
  outer.addEventListener("copy", (e) => {
    if (editingCell) return;
    const range = getRange();
    if (!range) return;
    e.preventDefault();
    const lines: string[] = [];
    for (let r = range.rMin; r <= range.rMax; r++) {
      const cols: string[] = [];
      for (let c = range.cMin; c <= range.cMax; c++) {
        cols.push(getCellText(r, c).replace(/[\t\r\n]+/g, " "));
      }
      lines.push(cols.join("\t"));
    }
    e.clipboardData?.setData("text/plain", lines.join("\n"));
  });

  outer.addEventListener("paste", (e) => {
    if (editingCell || !anchor) return;
    const raw = e.clipboardData?.getData("text/plain") ?? "";
    if (!raw) return;
    e.preventDefault();
    const gridData = raw
      .replace(/\r?\n$/, "")
      .split(/\r?\n/)
      .map((line) => line.split("\t"));
    let grew = false;
    const needCols = anchor.c + Math.max(...gridData.map((r) => r.length));
    while (parsed.headers.length < needCols) {
      parsed.headers.push(`Coluna ${parsed.headers.length + 1}`);
      parsed.aligns.push("left");
      parsed.rows.forEach((row) => row.push(""));
      grew = true;
    }
    const needBodyRows = anchor.r + gridData.length - 1;
    while (parsed.rows.length < needBodyRows) {
      parsed.rows.push(parsed.headers.map(() => ""));
      grew = true;
    }
    for (let dr = 0; dr < gridData.length; dr++) {
      for (let dc = 0; dc < gridData[dr].length; dc++) {
        const r = anchor.r + dr;
        const c = anchor.c + dc;
        setCellText(r, c, gridData[dr][dc]);
        const el = getCellEl(r, c);
        if (el) el.textContent = gridData[dr][dc];
      }
    }
    if (grew) onStructureChange();
    else onSilentUpdate(parsed);
  });

  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.target instanceof Node && (e.target as Element).closest?.(".dropdown-menu")) return;
      if (e.target instanceof Node && outer.contains(e.target)) return;
      if (anchor || focusCell) {
        commitEditingCell();
        clearSelection();
      }
    },
    { signal },
  );

  // Build pure data-only table (ZERO handle bars!)
  const thead = document.createElement("thead");
  const htr = document.createElement("tr");
  parsed.headers.forEach((h, c) => {
    const th = document.createElement("th");
    th.contentEditable = "false";
    th.style.textAlign = parsed.aligns[c];
    th.dataset.r = "0";
    th.dataset.c = String(c);
    th.textContent = h;
    attachCellEvents(th, 0, c);
    htr.appendChild(th);
  });
  thead.appendChild(htr);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  parsed.rows.forEach((row, rIdx) => {
    const r = rIdx + 1;
    const tr = document.createElement("tr");
    row.forEach((cell, c) => {
      const td = document.createElement("td");
      td.contentEditable = "false";
      td.style.textAlign = parsed.aligns[c];
      td.dataset.r = String(r);
      td.dataset.c = String(c);
      td.textContent = cell;
      attachCellEvents(td, r, c);
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  scrollWrap.appendChild(table);

  // Obsidian-style edge "+" buttons (right edge = add column, bottom edge = add row)
  const edgeCol = document.createElement("button");
  edgeCol.type = "button";
  edgeCol.className = "table-edge-add table-edge-col";
  edgeCol.title = "Adicionar coluna";
  edgeCol.textContent = "+";
  edgeCol.addEventListener("click", (e) => {
    e.stopPropagation();
    parsed.headers.push(`Coluna ${parsed.headers.length + 1}`);
    parsed.aligns.push("left");
    parsed.rows.forEach((r) => r.push(""));
    onStructureChange();
  });

  const edgeRow = document.createElement("button");
  edgeRow.type = "button";
  edgeRow.className = "table-edge-add table-edge-row";
  edgeRow.title = "Adicionar linha";
  edgeRow.textContent = "+";
  edgeRow.addEventListener("click", (e) => {
    e.stopPropagation();
    parsed.rows.push(parsed.headers.map(() => ""));
    onStructureChange();
  });

  grid.append(scrollWrap, edgeCol, edgeRow);
  outer.append(grid);
  return outer;
}
