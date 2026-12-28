import { parseFrontmatter, renderFrontmatterCardHtml, renderMarkdown, renderMermaidIn } from "./markdown.js";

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
  { id: "hr", label: "Divisor", hint: "---", insert: "---" },
];

let blockSeq = 0;
function nextBlockId(): string {
  blockSeq += 1;
  return `blk-${blockSeq}`;
}

function classifyBlock(raw: string, isFirst = false): BlockItem["type"] {
  const t = raw.trim();
  if (isFirst && /^---\n[\s\S]*?(\n)?---$/.test(t)) return "frontmatter";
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

    // Auto-split headings, HRs, and tables even without blank lines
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

function parseMarkdownTable(raw: string): ParsedTable | null {
  const lines = raw
    .trim()
    .split("\n")
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return null;
  const splitRow = (line: string): string[] => {
    let s = line.trim();
    if (s.startsWith("|")) s = s.slice(1);
    if (s.endsWith("|")) s = s.slice(0, -1);
    return s.split("|").map((c) => c.trim());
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

function serializeMarkdownTable(t: ParsedTable): string {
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

export function attachSlashMenu(textarea: HTMLTextAreaElement, onInsert?: (cmd: SlashCommand) => void): () => void {
  let selectedIdx = 0;
  let queryStart = -1;
  let filtered: SlashCommand[] = [];

  const renderMenu = (query: string): void => {
    filtered = SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(query.toLowerCase()) ||
        cmd.id.toLowerCase().includes(query.toLowerCase()) ||
        cmd.hint.toLowerCase().includes(query.toLowerCase()),
    );
    if (filtered.length === 0) {
      closeSlashMenu();
      return;
    }
    if (selectedIdx >= filtered.length) selectedIdx = 0;
    if (!activeSlashEl) {
      activeSlashEl = document.createElement("div");
      activeSlashEl.className = "slash-menu";
      activeSlashEl.setAttribute("role", "listbox");
      document.body.appendChild(activeSlashEl);
      const rect = textarea.getBoundingClientRect();
      const top = Math.min(window.innerHeight - 300, Math.max(48, rect.bottom + 6));
      const left = Math.min(window.innerWidth - 270, Math.max(16, rect.left + 8));
      activeSlashEl.style.top = `${top}px`;
      activeSlashEl.style.left = `${left}px`;
    }
    activeSlashEl.innerHTML = filtered
      .map(
        (cmd, i) =>
          `<button type="button" class="slash-item${i === selectedIdx ? " active" : ""}" data-slash-idx="${i}" role="option" aria-selected="${i === selectedIdx}">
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
    activeSlashEl.querySelector<HTMLElement>(".slash-item.active")?.scrollIntoView({ block: "nearest" });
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
    closeSlashMenu();
    onInsert?.(cmd);
  };

  const onInput = (): void => {
    const pos = textarea.selectionStart;
    const textBefore = textarea.value.slice(0, pos);
    const match = /(?:^|\n|\s)(\/[a-zA-Z0-9]*)$/.exec(textBefore);
    if (match) {
      const token = match[1];
      queryStart = pos - token.length;
      const query = token.slice(1);
      selectedIdx = 0;
      renderMenu(query);
    } else if (activeSlashEl) {
      queryStart = -1;
      closeSlashMenu();
    }
  };

  const onKeydown = (e: KeyboardEvent): void => {
    if (!activeSlashEl || filtered.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      selectedIdx = (selectedIdx + 1) % filtered.length;
      renderMenu(textarea.value.slice(queryStart + 1, textarea.selectionStart));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      selectedIdx = (selectedIdx - 1 + filtered.length) % filtered.length;
      renderMenu(textarea.value.slice(queryStart + 1, textarea.selectionStart));
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      applyCommand(filtered[selectedIdx]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      queryStart = -1;
      closeSlashMenu();
    }
  };

  const onBlur = (): void => {
    window.setTimeout(() => {
      if (document.activeElement !== textarea) closeSlashMenu();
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

// ---------- Table Context Menu (portaled to body) ----------

let activeCtxMenu: HTMLElement | null = null;
function closeContextMenu(): void {
  if (activeCtxMenu) {
    activeCtxMenu.remove();
    activeCtxMenu = null;
  }
}

function showContextMenu(x: number, y: number, items: { label: string; action: () => void; disabled?: boolean }[]): void {
  closeContextMenu();
  const menu = document.createElement("div");
  menu.className = "dropdown-menu table-ctx-menu";
  menu.style.position = "fixed";
  menu.style.zIndex = "400";
  menu.style.minWidth = "210px";
  menu.style.width = "max-content";
  for (const item of items) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "menu-item";
    btn.disabled = Boolean(item.disabled);
    btn.textContent = item.label;
    btn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      closeContextMenu();
      item.action();
    });
    menu.appendChild(btn);
  }
  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(window.innerWidth - rect.width - 8, Math.max(8, x))}px`;
  menu.style.top = `${Math.min(window.innerHeight - rect.height - 8, Math.max(8, y))}px`;
  activeCtxMenu = menu;
}

// ---------- Interactive Block Editor ----------

export interface BlockEditorOptions {
  container: HTMLElement;
  source: string;
  mode: "light" | "dark";
  generation: number;
  isCurrent: () => boolean;
  onChange: (nextSource: string) => void;
}

function autoResize(el: HTMLTextAreaElement): void {
  el.style.height = "0px";
  el.style.height = `${Math.max(22, el.scrollHeight)}px`;
}

let blockEditorAbort: AbortController | null = null;

export async function renderBlockEditor(opts: BlockEditorOptions): Promise<void> {
  const { container, source, mode, generation, isCurrent, onChange } = opts;

  if (blockEditorAbort) blockEditorAbort.abort();
  blockEditorAbort = new AbortController();
  const signal = blockEditorAbort.signal;

  closeContextMenu();
  closeSlashMenu();

  const blocks = splitMarkdownBlocks(source);
  if (blocks.length === 0) {
    blocks.push({ id: nextBlockId(), raw: "", type: "paragraph" });
  }

  let dragIndex = -1;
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
    container.querySelectorAll(".md-block.block-selected").forEach((el) => el.classList.remove("block-selected"));
  };

  const renderAll = (focusIndex = -1, cursorPos?: number): void => {
    closeSlashMenu();
    closeContextMenu();
    container.innerHTML = "";

    blocks.forEach((block, idx) => {
      const wrap = document.createElement("div");
      wrap.className = `md-block${block.type === "table" ? " table-block" : ""}${selectedBlockIds.has(block.id) ? " block-selected" : ""}`;
      wrap.dataset.blockIndex = String(idx);
      wrap.dataset.blockId = block.id;
      wrap.draggable = false;

      // Left gutter: + insert below, drag handle, delete block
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
      handle.title = "Arrastar para reordenar";
      handle.textContent = "⋮⋮";
      handle.addEventListener("mousedown", () => {
        wrap.draggable = true;
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "block-delete-btn";
      delBtn.title = "Excluir bloco";
      delBtn.textContent = "×";
      delBtn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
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

      // Drag & drop reorder (only initiated via .drag-handle)
      wrap.addEventListener("dragstart", (e) => {
        dragIndex = idx;
        wrap.classList.add("dragging");
        e.dataTransfer?.setData("text/plain", String(idx));
      });
      wrap.addEventListener("dragend", () => {
        dragIndex = -1;
        wrap.draggable = false;
        container.querySelectorAll(".md-block").forEach((el) => el.classList.remove("dragging", "drag-over"));
      });
      wrap.addEventListener("dragover", (e) => {
        if (dragIndex < 0 || dragIndex === idx) return;
        e.preventDefault();
        wrap.classList.add("drag-over");
      });
      wrap.addEventListener("dragleave", () => wrap.classList.remove("drag-over"));
      wrap.addEventListener("drop", (e) => {
        e.preventDefault();
        wrap.classList.remove("drag-over");
        if (dragIndex < 0 || dragIndex === idx) return;
        const [moved] = blocks.splice(dragIndex, 1);
        blocks.splice(idx, 0, moved);
        dragIndex = -1;
        commit();
        renderAll();
      });

      const openRawEdit = (initialCursor?: number): void => {
        if (block.type === "table") return; // Tables are ALWAYS rendered in Preview mode.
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
        autoResize(ta);
        ta.focus();
        const pos = initialCursor !== undefined ? Math.min(ta.value.length, Math.max(0, initialCursor)) : ta.value.length;
        ta.setSelectionRange(pos, pos);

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
          }
        });

        ta.addEventListener("input", () => {
          block.raw = ta.value;
          block.type = classifyBlock(ta.value, idx === 0);
          autoResize(ta);
        });

        ta.addEventListener("keydown", (e) => {
          if (isSlashMenuOpen()) return;

          if (e.key === "Escape") {
            e.preventDefault();
            ta.blur();
            return;
          }

          // Smart Backspace at start of empty block
          if (e.key === "Backspace" && ta.selectionStart === 0 && ta.selectionEnd === 0 && ta.value === "" && blocks.length > 1) {
            e.preventDefault();
            closed = true;
            cleanupSlash();
            const prevIdx = Math.max(0, idx - 1);
            const prevLen = blocks[prevIdx].raw.length;
            blocks.splice(idx, 1);
            commit();
            renderAll(prevIdx, prevLen);
            return;
          }

          // Smart Enter continuity
          if (e.key === "Enter" && !e.shiftKey) {
            const val = ta.value;
            const start = ta.selectionStart;
            const end = ta.selectionEnd;

            // Code & math blocks keep newlines (Ctrl+Enter exits)
            if (block.type === "code" || block.type === "mermaid" || block.type === "math") {
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                ta.blur();
              }
              return;
            }

            // Find current line
            const lineStart = val.lastIndexOf("\n", start - 1) + 1;
            const lineEndIdx = val.indexOf("\n", start);
            const lineEnd = lineEndIdx < 0 ? val.length : lineEndIdx;
            const currentLine = val.slice(lineStart, lineEnd);

            // Checklists: - [ ] / - [x]
            const todoMatch = /^(\s*)([-*+])\s+\[([ xX])\](\s*)(.*)$/.exec(currentLine);
            if (todoMatch) {
              e.preventDefault();
              if (!todoMatch[5].trim()) {
                // Double-Enter exit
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

            // Bullet lists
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

            // Ordered lists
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

            // Blockquotes / callouts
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

            // Standard paragraph / heading / empty block: split into new block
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
          const split = splitMarkdownBlocks(block.raw);
          if (split.length > 1) {
            blocks.splice(idx, 1, ...split);
          } else if (block.raw.trim() === "" && blocks.length > 1) {
            blocks.splice(idx, 1);
          }
          commit();
          renderAll();
        });
      };

      // Collapsible YAML Frontmatter Card (strictly index 0)
      if (idx === 0 && block.type === "frontmatter") {
        const fm = parseFrontmatter(block.raw);
        if (fm) {
          const body = document.createElement("div");
          body.className = "block-body fm-block-wrap";
          body.innerHTML = renderFrontmatterCardHtml(fm.entries);
          const card = body.querySelector(".fm-card");
          const header = body.querySelector(".fm-header");
          if (card && header) {
            const toggle = document.createElement("button");
            toggle.type = "button";
            toggle.className = "fm-toggle-btn";
            toggle.textContent = "Ocultar";
            toggle.addEventListener("click", (e) => {
              e.stopPropagation();
              const collapsed = card.classList.toggle("collapsed");
              toggle.textContent = collapsed ? "Mostrar" : "Ocultar";
            });
            header.appendChild(toggle);
          }
          body.addEventListener("click", (e) => {
            if ((e.target as HTMLElement).closest(".fm-toggle-btn")) return;
            openRawEdit();
          });
          wrap.appendChild(body);
          container.appendChild(wrap);
          return;
        }
      }

      // Obsidian-style Interactive Table Block (ALWAYS rendered as table in Preview)
      if (block.type === "table") {
        const parsed = parseMarkdownTable(block.raw);
        if (parsed) {
          wrap.appendChild(
            createObsidianTable(
              parsed,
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
        body.innerHTML = `<p class="block-placeholder">Clique para escrever ou digite <code>/</code> para comandos…</p>`;
      } else {
        body.innerHTML = renderMarkdown(block.raw).html;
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
        if (target?.closest("a, button, input.task-checkbox")) return;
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

  // Rectangular marquee selection of blocks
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
        target.closest(".block-textarea, .obsidian-table, .block-gutter, [contenteditable], a, button, input, .slash-menu")
      ) {
        return;
      }
      const areaRect = editorArea.getBoundingClientRect();
      startX = e.clientX - areaRect.left + editorArea.scrollLeft;
      startY = e.clientY - areaRect.top + editorArea.scrollTop;
      draggingMarquee = false;

      const onMove = (me: PointerEvent): void => {
        const curX = me.clientX - areaRect.left + editorArea.scrollLeft;
        const curY = me.clientY - areaRect.top + editorArea.scrollTop;
        if (!draggingMarquee && Math.hypot(curX - startX, curY - startY) >= 8) {
          draggingMarquee = true;
          window.getSelection()?.removeAllRanges();
          marqueeEl = document.createElement("div");
          marqueeEl.className = "marquee-box";
          editorArea.appendChild(marqueeEl);
        }
        if (!draggingMarquee || !marqueeEl) return;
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
          const elLeft = r.left - areaRect.left + editorArea.scrollLeft;
          const elTop = r.top - areaRect.top + editorArea.scrollTop;
          const elRight = elLeft + r.width;
          const elBottom = elTop + r.height;
          const intersects = !(elRight < left || elLeft > boxRight || elBottom < top || elTop > boxBottom);
          el.classList.toggle("block-selected", intersects);
          if (intersects && el.dataset.blockId) selectedBlockIds.add(el.dataset.blockId);
        });
      };

      const onUp = (): void => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        if (marqueeEl) {
          marqueeEl.remove();
          marqueeEl = null;
        }
        if (draggingMarquee) {
          suppressNextClick = true;
          window.setTimeout(() => (suppressNextClick = false), 50);
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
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

  // Close context menu on outside click / scroll / Escape
  document.addEventListener("pointerdown", () => closeContextMenu(), { signal });
  document.addEventListener("keydown", (e) => e.key === "Escape" && closeContextMenu(), { signal });
  editorArea.addEventListener("scroll", () => closeContextMenu(), { signal, passive: true });

  renderAll();
}

// ---------- Obsidian-Style Interactive Table (NO dock, NO outer double border) ----------

function createObsidianTable(
  parsed: ParsedTable,
  onSilentUpdate: (t: ParsedTable) => void,
  onStructureChange: () => void,
  onDeleteTable: () => void,
): HTMLElement {
  const outer = document.createElement("div");
  outer.className = "block-body obsidian-table-outer";
  outer.tabIndex = -1;

  let selRow: number | null = null;
  let selCol: number | null = null;
  let anchorCell: [number, number] | null = null;
  const selectedCells = new Set<string>();

  const clearSelection = (): void => {
    selRow = null;
    selCol = null;
    selectedCells.clear();
    table.querySelectorAll(".row-selected, .col-selected, .cell-selected").forEach((el) => {
      el.classList.remove("row-selected", "col-selected", "cell-selected");
    });
  };

  const applySelectionUI = (): void => {
    table.querySelectorAll(".row-selected, .col-selected, .cell-selected").forEach((el) => {
      el.classList.remove("row-selected", "col-selected", "cell-selected");
    });
    if (selRow !== null) {
      table.querySelectorAll(`[data-r="${selRow}"]`).forEach((el) => el.classList.add("row-selected"));
    } else if (selCol !== null) {
      table.querySelectorAll(`[data-c="${selCol}"]`).forEach((el) => el.classList.add("col-selected"));
    } else {
      selectedCells.forEach((key) => {
        const [r, c] = key.split(":");
        table.querySelector(`[data-r="${r}"][data-c="${c}"]`)?.classList.add("cell-selected");
      });
    }
  };

  const selectRange = (a: [number, number], b: [number, number]): void => {
    selRow = null;
    selCol = null;
    selectedCells.clear();
    const rMin = Math.min(a[0], b[0]);
    const rMax = Math.max(a[0], b[0]);
    const cMin = Math.min(a[1], b[1]);
    const cMax = Math.max(a[1], b[1]);
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        selectedCells.add(`${r}:${c}`);
      }
    }
    applySelectionUI();
  };

  const grid = document.createElement("div");
  grid.className = "obsidian-table-grid";

  const scrollWrap = document.createElement("div");
  scrollWrap.className = "obsidian-table-scroll";

  const table = document.createElement("table");
  table.className = "md-table obsidian-table";

  const openTableCtx = (e: MouseEvent, rowIdx: number, colIdx: number): void => {
    e.preventDefault();
    e.stopPropagation();
    showContextMenu(e.clientX, e.clientY, [
      {
        label: "Inserir linha acima",
        action: () => {
          const at = Math.max(0, rowIdx);
          parsed.rows.splice(at, 0, parsed.headers.map(() => ""));
          onStructureChange();
        },
      },
      {
        label: "Inserir linha abaixo",
        action: () => {
          const at = rowIdx < 0 ? 0 : rowIdx + 1;
          parsed.rows.splice(at, 0, parsed.headers.map(() => ""));
          onStructureChange();
        },
      },
      {
        label: "Inserir coluna à esquerda",
        action: () => {
          parsed.headers.splice(colIdx, 0, "Coluna");
          parsed.aligns.splice(colIdx, 0, "left");
          parsed.rows.forEach((r) => r.splice(colIdx, 0, ""));
          onStructureChange();
        },
      },
      {
        label: "Inserir coluna à direita",
        action: () => {
          parsed.headers.splice(colIdx + 1, 0, "Coluna");
          parsed.aligns.splice(colIdx + 1, 0, "left");
          parsed.rows.forEach((r) => r.splice(colIdx + 1, 0, ""));
          onStructureChange();
        },
      },
      {
        label: "Alinhar à esquerda",
        action: () => {
          parsed.aligns[colIdx] = "left";
          onStructureChange();
        },
      },
      {
        label: "Centralizar coluna",
        action: () => {
          parsed.aligns[colIdx] = "center";
          onStructureChange();
        },
      },
      {
        label: "Alinhar à direita",
        action: () => {
          parsed.aligns[colIdx] = "right";
          onStructureChange();
        },
      },
      {
        label: "Excluir linha",
        disabled: rowIdx < 0,
        action: () => {
          if (rowIdx >= 0) {
            parsed.rows.splice(rowIdx, 1);
            onStructureChange();
          }
        },
      },
      {
        label: "Excluir coluna",
        disabled: parsed.headers.length <= 1,
        action: () => {
          if (parsed.headers.length > 1) {
            parsed.headers.splice(colIdx, 1);
            parsed.aligns.splice(colIdx, 1);
            parsed.rows.forEach((r) => r.splice(colIdx, 1));
            onStructureChange();
          }
        },
      },
      {
        label: "Excluir tabela",
        action: () => onDeleteTable(),
      },
    ]);
  };

  // Mouse-drag rectangular selection across cells (preserves single-cell text selection)
  const attachCellPointer = (el: HTMLElement, rIdx: number, cIdx: number): void => {
    el.addEventListener("input", () => {
      if (rIdx === -1) parsed.headers[cIdx] = el.textContent ?? "";
      else parsed.rows[rIdx][cIdx] = el.textContent ?? "";
      onSilentUpdate(parsed);
    });
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        const nextCell = table.querySelector<HTMLElement>(`[data-r="${rIdx + 1}"][data-c="${cIdx}"]`);
        nextCell?.focus();
      }
    });
    el.addEventListener("paste", (e) => {
      e.preventDefault();
      const text = e.clipboardData?.getData("text/plain") ?? "";
      document.execCommand("insertText", false, text);
    });
    el.addEventListener("contextmenu", (e) => openTableCtx(e, rIdx, cIdx));
    el.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (e.shiftKey && anchorCell) {
        e.preventDefault();
        selectRange(anchorCell, [rIdx, cIdx]);
        return;
      }
      const startRC: [number, number] = [rIdx, cIdx];
      anchorCell = startRC;
      let isRect = false;

      const onMove = (me: MouseEvent): void => {
        const hit = document.elementFromPoint(me.clientX, me.clientY) as HTMLElement | null;
        const cell = hit?.closest<HTMLElement>("th[data-c], td[data-c]");
        if (!cell || !table.contains(cell)) return;
        const nr = Number(cell.dataset.r);
        const nc = Number(cell.dataset.c);
        if (!isRect && (nr !== startRC[0] || nc !== startRC[1])) {
          isRect = true;
          window.getSelection()?.removeAllRanges();
          table.classList.add("is-rect-selecting");
        }
        if (isRect) selectRange(startRC, [nr, nc]);
      };

      const onUp = (): void => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        table.classList.remove("is-rect-selecting");
        if (isRect) outer.focus({ preventScroll: true });
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  };

  // Delete / Backspace for selected row, column, or multi-cell range
  outer.addEventListener("keydown", (e) => {
    if (e.key !== "Delete" && e.key !== "Backspace") return;
    if (selRow !== null) {
      e.preventDefault();
      parsed.rows.splice(selRow, 1);
      onStructureChange();
    } else if (selCol !== null && parsed.headers.length > 1) {
      e.preventDefault();
      parsed.headers.splice(selCol, 1);
      parsed.aligns.splice(selCol, 1);
      parsed.rows.forEach((r) => r.splice(selCol!, 1));
      onStructureChange();
    } else if (selectedCells.size > 1) {
      e.preventDefault();
      selectedCells.forEach((key) => {
        const [rStr, cStr] = key.split(":");
        const r = Number(rStr);
        const c = Number(cStr);
        if (r === -1) parsed.headers[c] = "";
        else if (parsed.rows[r]) parsed.rows[r][c] = "";
      });
      onStructureChange();
    }
  });

  // Column selector / drag-to-reorder handles
  const thead = document.createElement("thead");
  const colHandleRow = document.createElement("tr");
  colHandleRow.className = "table-col-handle-row";
  const cornerTh = document.createElement("th");
  cornerTh.className = "table-row-handle-cell";
  colHandleRow.appendChild(cornerTh);

  parsed.headers.forEach((_, cIdx) => {
    const hth = document.createElement("th");
    hth.className = "table-col-handle-cell";
    hth.dataset.c = String(cIdx);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "table-handle-bar";
    btn.title = "Clique para selecionar · Arraste para mover coluna";

    btn.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      btn.setPointerCapture(e.pointerId);
      const sx = e.clientX;
      let dragging = false;
      let targetCol = cIdx;

      const onMove = (me: PointerEvent): void => {
        if (!dragging && Math.abs(me.clientX - sx) >= 5) dragging = true;
        if (!dragging) return;
        const hit = document.elementFromPoint(me.clientX, me.clientY) as HTMLElement | null;
        const colEl = hit?.closest<HTMLElement>("[data-c]");
        table.querySelectorAll(".table-drop-target-col").forEach((x) => x.classList.remove("table-drop-target-col"));
        if (colEl && table.contains(colEl)) {
          targetCol = Number(colEl.dataset.c);
          table.querySelectorAll(`[data-c="${targetCol}"]`).forEach((x) => x.classList.add("table-drop-target-col"));
        }
      };

      const onUp = (): void => {
        btn.removeEventListener("pointermove", onMove);
        btn.removeEventListener("pointerup", onUp);
        table.querySelectorAll(".table-drop-target-col").forEach((x) => x.classList.remove("table-drop-target-col"));
        if (dragging && targetCol !== cIdx) {
          const [h] = parsed.headers.splice(cIdx, 1);
          parsed.headers.splice(targetCol, 0, h);
          const [a] = parsed.aligns.splice(cIdx, 1);
          parsed.aligns.splice(targetCol, 0, a);
          parsed.rows.forEach((r) => {
            const [cell] = r.splice(cIdx, 1);
            r.splice(targetCol, 0, cell);
          });
          onStructureChange();
        } else {
          const was = selCol === cIdx;
          clearSelection();
          if (!was) selCol = cIdx;
          applySelectionUI();
          outer.focus({ preventScroll: true });
        }
      };

      btn.addEventListener("pointermove", onMove);
      btn.addEventListener("pointerup", onUp);
    });

    hth.appendChild(btn);
    colHandleRow.appendChild(hth);
  });
  thead.appendChild(colHandleRow);

  // Header cells
  const htr = document.createElement("tr");
  const headRowHandle = document.createElement("th");
  headRowHandle.className = "table-row-handle-cell";
  htr.appendChild(headRowHandle);

  parsed.headers.forEach((h, cIdx) => {
    const th = document.createElement("th");
    th.contentEditable = "true";
    th.style.textAlign = parsed.aligns[cIdx];
    th.dataset.r = "-1";
    th.dataset.c = String(cIdx);
    th.textContent = h;
    attachCellPointer(th, -1, cIdx);
    htr.appendChild(th);
  });
  thead.appendChild(htr);
  table.appendChild(thead);

  // Body rows with drag-to-reorder handles
  const tbody = document.createElement("tbody");
  parsed.rows.forEach((row, rIdx) => {
    const tr = document.createElement("tr");
    const rHandleTd = document.createElement("td");
    rHandleTd.className = "table-row-handle-cell";
    rHandleTd.dataset.r = String(rIdx);
    const rBtn = document.createElement("button");
    rBtn.type = "button";
    rBtn.className = "table-handle-bar vertical";
    rBtn.title = "Clique para selecionar · Arraste para mover linha";

    rBtn.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      rBtn.setPointerCapture(e.pointerId);
      const sy = e.clientY;
      let dragging = false;
      let targetRow = rIdx;

      const onMove = (me: PointerEvent): void => {
        if (!dragging && Math.abs(me.clientY - sy) >= 5) dragging = true;
        if (!dragging) return;
        const hit = document.elementFromPoint(me.clientX, me.clientY) as HTMLElement | null;
        const rowEl = hit?.closest<HTMLElement>("tbody tr");
        table.querySelectorAll(".table-drop-target-row").forEach((x) => x.classList.remove("table-drop-target-row"));
        if (rowEl && table.contains(rowEl)) {
          targetRow = Array.from(tbody.children).indexOf(rowEl);
          rowEl.classList.add("table-drop-target-row");
        }
      };

      const onUp = (): void => {
        rBtn.removeEventListener("pointermove", onMove);
        rBtn.removeEventListener("pointerup", onUp);
        table.querySelectorAll(".table-drop-target-row").forEach((x) => x.classList.remove("table-drop-target-row"));
        if (dragging && targetRow >= 0 && targetRow !== rIdx) {
          const [moved] = parsed.rows.splice(rIdx, 1);
          parsed.rows.splice(targetRow, 0, moved);
          onStructureChange();
        } else {
          const was = selRow === rIdx;
          clearSelection();
          if (!was) selRow = rIdx;
          applySelectionUI();
          outer.focus({ preventScroll: true });
        }
      };

      rBtn.addEventListener("pointermove", onMove);
      rBtn.addEventListener("pointerup", onUp);
    });

    rHandleTd.appendChild(rBtn);
    tr.appendChild(rHandleTd);

    row.forEach((cell, cIdx) => {
      const td = document.createElement("td");
      td.contentEditable = "true";
      td.style.textAlign = parsed.aligns[cIdx];
      td.dataset.r = String(rIdx);
      td.dataset.c = String(cIdx);
      td.textContent = cell;
      attachCellPointer(td, rIdx, cIdx);
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  scrollWrap.appendChild(table);

  // Obsidian-style edge "+" buttons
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
