import { renderMarkdown, renderMermaidIn } from "./markdown.js";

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

function classifyBlock(raw: string): BlockItem["type"] {
  const t = raw.trim();
  if (/^---\r?\n[\s\S]*\r?\n---$/.test(t)) return "frontmatter";
  if (/^```mermaid\b/i.test(t)) return "mermaid";
  if (/^```/.test(t) || /^~~~/.test(t)) return "code";
  if (/^\$\$/.test(t)) return "math";
  if (/^#{1,6}\s/.test(t)) return "heading";
  if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) return "hr";
  if (/^\|.*\|\r?\n\|[\s:|-]+\|/.test(t)) return "table";
  if (/^>/.test(t)) return "blockquote";
  if (/^(\s*[-*+]|\s*\d+\.)\s/.test(t)) return "list";
  return "paragraph";
}

export function splitMarkdownBlocks(source: string): BlockItem[] {
  const normalized = source.replace(/\r\n/g, "\n");
  if (!normalized.trim()) return [];
  const lines = normalized.split("\n");
  const blocks: string[] = [];
  let current: string[] = [];
  let inFence = false;
  let fenceMarker = "";
  let inMath = false;

  const flush = (): void => {
    if (current.length > 0) {
      const joined = current.join("\n").replace(/^\n+|\n+$/g, "");
      if (joined.trim().length > 0) blocks.push(joined);
      current = [];
    }
  };

  let i = 0;
  // Frontmatter at top of file
  if (lines[0] === "---") {
    let end = -1;
    for (let j = 1; j < lines.length; j++) {
      if (lines[j] === "---") {
        end = j;
        break;
      }
    }
    if (end > 0) {
      blocks.push(lines.slice(0, end + 1).join("\n"));
      i = end + 1;
    }
  }

  for (; i < lines.length; i++) {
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
          blocks.push(line);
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

    current.push(line);
  }
  flush();

  return blocks.map((raw) => ({ id: nextBlockId(), raw, type: classifyBlock(raw) }));
}

export function joinMarkdownBlocks(blocks: BlockItem[]): string {
  return blocks.map((b) => b.raw).filter((r) => r.trim().length > 0).join("\n\n");
}

// ---------- Table Parsing & Serialization ----------

interface ParsedTable {
  headers: string[];
  aligns: ("left" | "center" | "right")[];
  rows: string[][];
}

function parseMarkdownTable(raw: string): ParsedTable | null {
  const lines = raw.trim().split("\n").filter((l) => l.trim().length > 0);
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

function serializeMarkdownTable(t: ParsedTable): string {
  const alignCell = (a: "left" | "center" | "right"): string =>
    a === "center" ? ":---:" : a === "right" ? "---:" : "---";
  const fmt = (cells: string[]): string => `| ${cells.map((c) => c.replace(/\|/g, "\\|")).join(" | ")} |`;
  const lines = [fmt(t.headers), fmt(t.aligns.map(alignCell)), ...t.rows.map(fmt)];
  return lines.join("\n");
}

// ---------- Slash Command Menu ----------

let activeSlashEl: HTMLElement | null = null;
let activeSlashCleanup: (() => void) | null = null;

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

export function attachSlashMenu(textarea: HTMLTextAreaElement, onInsert?: () => void): () => void {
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
      const top = Math.min(window.innerHeight - 280, Math.max(48, rect.top + 36));
      const left = Math.min(window.innerWidth - 280, Math.max(16, rect.left + 8));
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
    onInsert?.();
  };

  const onInput = (): void => {
    const pos = textarea.selectionStart;
    const textBefore = textarea.value.slice(0, pos);
    const match = /(?:^|\n|\s)(\/[a-zA-Z0-9]*)$/.exec(textBefore);
    if (match) {
      const token = match[1];
      queryStart = pos - token.length;
      const query = token.slice(1);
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
    }, 120);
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
  el.style.height = "auto";
  el.style.height = `${Math.max(28, el.scrollHeight)}px`;
}

export async function renderBlockEditor(opts: BlockEditorOptions): Promise<void> {
  const { container, source, mode, generation, isCurrent, onChange } = opts;
  const blocks = splitMarkdownBlocks(source);
  if (blocks.length === 0) {
    blocks.push({ id: nextBlockId(), raw: "", type: "paragraph" });
  }

  let dragIndex = -1;
  container.innerHTML = "";
  container.classList.add("blocks-mode");

  const commit = (): void => {
    onChange(joinMarkdownBlocks(blocks));
  };

  const renderAll = (focusIndex = -1): void => {
    closeSlashMenu();
    container.innerHTML = "";

    blocks.forEach((block, idx) => {
      const wrap = document.createElement("div");
      wrap.className = `md-block${block.type === "table" ? " table-block" : ""}`;
      wrap.dataset.blockIndex = String(idx);
      wrap.draggable = true;

      // Left gutter: + insert below & drag handle
      const gutter = document.createElement("div");
      gutter.className = "block-gutter";
      gutter.contentEditable = "false";

      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "block-add-after-btn";
      addBtn.title = "Inserir bloco abaixo (use / para comandos)";
      addBtn.textContent = "+";
      addBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        blocks.splice(idx + 1, 0, { id: nextBlockId(), raw: "", type: "paragraph" });
        renderAll(idx + 1);
      });

      const handle = document.createElement("span");
      handle.className = "drag-handle";
      handle.title = "Arrastar para reordenar";
      handle.textContent = "⋮⋮";

      gutter.append(addBtn, handle);
      wrap.appendChild(gutter);

      // Drag & drop reorder
      wrap.addEventListener("dragstart", (e) => {
        dragIndex = idx;
        wrap.classList.add("dragging");
        e.dataTransfer?.setData("text/plain", String(idx));
      });
      wrap.addEventListener("dragend", () => {
        dragIndex = -1;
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

      const openRawEdit = (): void => {
        if (wrap.classList.contains("editing")) return;
        wrap.classList.add("editing");
        wrap.draggable = false;
        const ta = document.createElement("textarea");
        ta.className = "block-textarea";
        ta.value = block.raw;
        ta.placeholder = "Digite Markdown ou / para comandos…";
        ta.spellcheck = false;
        const prevContent = wrap.querySelector(".block-body");
        prevContent?.replaceWith(ta);
        autoResize(ta);
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);

        const cleanupSlash = attachSlashMenu(ta, () => autoResize(ta));

        ta.addEventListener("input", () => {
          block.raw = ta.value;
          block.type = classifyBlock(ta.value);
          autoResize(ta);
        });
        ta.addEventListener("keydown", (e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            ta.blur();
          }
        });
        ta.addEventListener("blur", () => {
          cleanupSlash();
          window.setTimeout(() => {
            if (block.raw.trim() === "" && blocks.length > 1) {
              blocks.splice(idx, 1);
            }
            commit();
            renderAll();
          }, 140);
        });
      };

      // Interactive Table Block
      if (block.type === "table") {
        const parsed = parseMarkdownTable(block.raw);
        if (parsed) {
          const body = document.createElement("div");
          body.className = "block-body table-wrap";

          const toolbar = document.createElement("div");
          toolbar.className = "table-toolbar";
          const mkBtn = (label: string, fn: () => void): HTMLButtonElement => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "table-tb-btn";
            b.textContent = label;
            b.addEventListener("click", (e) => {
              e.stopPropagation();
              fn();
            });
            return b;
          };
          toolbar.append(
            mkBtn("+ Linha", () => {
              parsed.rows.push(parsed.headers.map(() => ""));
              block.raw = serializeMarkdownTable(parsed);
              commit();
              renderAll();
            }),
            mkBtn("+ Coluna", () => {
              parsed.headers.push(`Coluna ${parsed.headers.length + 1}`);
              parsed.aligns.push("left");
              parsed.rows.forEach((r) => r.push(""));
              block.raw = serializeMarkdownTable(parsed);
              commit();
              renderAll();
            }),
            mkBtn("- Linha", () => {
              if (parsed.rows.length > 0) parsed.rows.pop();
              block.raw = serializeMarkdownTable(parsed);
              commit();
              renderAll();
            }),
            mkBtn("- Coluna", () => {
              if (parsed.headers.length > 1) {
                parsed.headers.pop();
                parsed.aligns.pop();
                parsed.rows.forEach((r) => r.pop());
                block.raw = serializeMarkdownTable(parsed);
                commit();
                renderAll();
              }
            }),
            mkBtn("Alinhar", () => {
              const next: Record<string, "left" | "center" | "right"> = {
                left: "center",
                center: "right",
                right: "left",
              };
              parsed.aligns = parsed.aligns.map((a) => next[a]);
              block.raw = serializeMarkdownTable(parsed);
              commit();
              renderAll();
            }),
            mkBtn("Markdown", () => openRawEdit()),
          );
          body.appendChild(toolbar);

          const table = document.createElement("table");
          table.className = "md-table";
          const thead = document.createElement("thead");
          const htr = document.createElement("tr");
          parsed.headers.forEach((h, cIdx) => {
            const th = document.createElement("th");
            th.contentEditable = "true";
            th.style.textAlign = parsed.aligns[cIdx];
            th.textContent = h;
            th.addEventListener("input", () => {
              parsed.headers[cIdx] = th.textContent ?? "";
              block.raw = serializeMarkdownTable(parsed);
              commit();
            });
            htr.appendChild(th);
          });
          thead.appendChild(htr);
          table.appendChild(thead);

          const tbody = document.createElement("tbody");
          parsed.rows.forEach((row, rIdx) => {
            const tr = document.createElement("tr");
            row.forEach((cell, cIdx) => {
              const td = document.createElement("td");
              td.contentEditable = "true";
              td.style.textAlign = parsed.aligns[cIdx];
              td.textContent = cell;
              td.addEventListener("input", () => {
                parsed.rows[rIdx][cIdx] = td.textContent ?? "";
                block.raw = serializeMarkdownTable(parsed);
                commit();
              });
              tr.appendChild(td);
            });
            tbody.appendChild(tr);
          });
          table.appendChild(tbody);
          body.appendChild(table);
          wrap.appendChild(body);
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

      // Interactive checklist toggle
      const checkboxes = body.querySelectorAll<HTMLInputElement>("input.task-checkbox");
      checkboxes.forEach((cb, cbIdx) => {
        cb.disabled = false;
        cb.addEventListener("click", (e) => {
          e.stopPropagation();
          let seen = 0;
          block.raw = block.raw.replace(/^(\s*[-*+]\s+\[)([ xX])(\])/gm, (m, p1, ch, p3) => {
            const cur = seen++;
            if (cur === cbIdx) {
              return `${p1}${ch.toLowerCase() === "x" ? " " : "x"}${p3}`;
            }
            return m;
          });
          commit();
          renderAll();
        });
      });

      body.addEventListener("click", (e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest("a, button, input.task-checkbox")) return;
        openRawEdit();
      });

      wrap.appendChild(body);
      container.appendChild(wrap);

      if (idx === focusIndex) {
        openRawEdit();
      }
    });

    // Click area below last block adds a new block
    const tail = document.createElement("div");
    tail.className = "block-tail";
    tail.addEventListener("click", () => {
      blocks.push({ id: nextBlockId(), raw: "", type: "paragraph" });
      renderAll(blocks.length - 1);
    });
    container.appendChild(tail);

    void renderMermaidIn(container, mode, generation, isCurrent);
  };

  renderAll();
}
