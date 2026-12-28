import {
  joinMarkdownBlocks,
  splitMarkdownBlocks,
  parseMarkdownTable,
  serializeMarkdownTable,
} from "./blocks.js";
import { hydrateIcons } from "./icons.js";
import { showToast } from "./overlay.js";
import { prefersReducedMotion } from "./util.js";

export type FindViewMode = "preview" | "source" | "reading";

export interface FindHooks {
  getViewMode(): FindViewMode;
  getContent(): string;
  getSourceEditor(): HTMLTextAreaElement;
  getPreviewArticle(): HTMLElement;
  getEditorArea(): HTMLElement;
  applyPreviewReplace(nextContent: string): void;
  pushSourceUndo(prevContent: string): void;
  onSourceReplaced(): void;
}

interface PreviewMatch {
  range: Range;
  blockIndex: number;
  blockOccurIdx: number;
  text: string;
}

interface SourceMatch {
  start: number;
  end: number;
}

const HIGHLIGHT_ALL = "graphite-find";
const HIGHLIGHT_ACTIVE = "graphite-find-active";

const SKIP_SELECTOR = [
  ".block-gutter",
  ".block-placeholder",
  ".code-copy",
  ".fm-toggle-btn",
  ".table-edge-add",
  ".katex-mathml",
  ".mermaid-src",
  "svg",
  "style",
  "script",
  "textarea",
  "input",
].join(",");

const READING_BLOCK_SELECTOR = "p, li, h1, h2, h3, h4, h5, h6, td, th, pre, blockquote, .fm-key, .fm-val";

let hooks: FindHooks | null = null;
let barEl: HTMLElement | null = null;
let findInput: HTMLInputElement | null = null;
let replaceInput: HTMLInputElement | null = null;
let replaceRow: HTMLElement | null = null;
let replaceToggleBtn: HTMLButtonElement | null = null;
let countEl: HTMLElement | null = null;
let inputWrapEl: HTMLElement | null = null;
let caseBtn: HTMLButtonElement | null = null;
let wordBtn: HTMLButtonElement | null = null;
let regexBtn: HTMLButtonElement | null = null;

let isOpen = false;
let replaceExpanded = false;
let caseSensitive = false;
let wholeWord = false;
let useRegex = false;
let lastQuery = "";
let activeIdx = -1;
let previewMatches: PreviewMatch[] = [];
let sourceMatches: SourceMatch[] = [];
let mirrorEl: HTMLDivElement | null = null;

function supportsCssHighlights(): boolean {
  return typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight !== "undefined";
}

function clearCssHighlights(): void {
  if (!supportsCssHighlights()) return;
  try {
    (CSS as unknown as { highlights: Map<string, unknown> }).highlights.delete(HIGHLIGHT_ALL);
    (CSS as unknown as { highlights: Map<string, unknown> }).highlights.delete(HIGHLIGHT_ACTIVE);
  } catch {
    // Ignore unsupported runtime errors
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compileRegex(query: string): { regex: RegExp | null; error: string | null } {
  if (!query) return { regex: null, error: null };
  try {
    let source = useRegex ? query : escapeRegExp(query);
    if (wholeWord) {
      source = `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`;
    }
    const flags = caseSensitive ? "gu" : "giu";
    return { regex: new RegExp(source, flags), error: null };
  } catch (err) {
    return { regex: null, error: err instanceof Error ? err.message : String(err) };
  }
}

function updateCountUI(total: number, error: string | null): void {
  if (!countEl || !inputWrapEl) return;
  if (error) {
    inputWrapEl.classList.add("is-error");
    countEl.textContent = "Inválido";
    countEl.title = error;
    return;
  }
  inputWrapEl.classList.remove("is-error");
  countEl.title = "";
  if (!lastQuery) {
    countEl.textContent = "";
    return;
  }
  countEl.textContent = total === 0 ? "0 / 0" : `${activeIdx + 1} / ${total}`;
}

function syncToggleUI(): void {
  caseBtn?.setAttribute("aria-pressed", String(caseSensitive));
  wordBtn?.setAttribute("aria-pressed", String(wholeWord));
  regexBtn?.setAttribute("aria-pressed", String(useRegex));
  replaceToggleBtn?.setAttribute("aria-expanded", String(replaceExpanded));
  replaceToggleBtn?.classList.toggle("is-expanded", replaceExpanded);

  const isReading = hooks?.getViewMode() === "reading";
  if (replaceRow) replaceRow.hidden = !replaceExpanded || isReading;
  if (replaceToggleBtn) replaceToggleBtn.hidden = isReading;
}

function getMirror(): HTMLDivElement {
  if (!mirrorEl) {
    mirrorEl = document.createElement("div");
    mirrorEl.style.position = "fixed";
    mirrorEl.style.top = "-99999px";
    mirrorEl.style.left = "-99999px";
    mirrorEl.style.visibility = "hidden";
    mirrorEl.style.pointerEvents = "none";
    mirrorEl.style.whiteSpace = "pre-wrap";
    mirrorEl.style.wordWrap = "break-word";
    mirrorEl.style.overflow = "hidden";
    document.body.appendChild(mirrorEl);
  }
  return mirrorEl;
}

function scrollTextareaToOffset(ta: HTMLTextAreaElement, charIndex: number): void {
  const cs = window.getComputedStyle(ta);
  const mirror = getMirror();
  mirror.style.width = `${ta.clientWidth}px`;
  mirror.style.fontFamily = cs.fontFamily;
  mirror.style.fontSize = cs.fontSize;
  mirror.style.fontWeight = cs.fontWeight;
  mirror.style.lineHeight = cs.lineHeight;
  mirror.style.letterSpacing = cs.letterSpacing;
  mirror.style.padding = cs.padding;
  mirror.style.border = cs.border;
  mirror.style.boxSizing = cs.boxSizing;

  mirror.textContent = ta.value.slice(0, charIndex);
  const marker = document.createElement("span");
  marker.textContent = "\u200b";
  mirror.appendChild(marker);

  const top = marker.offsetTop;
  ta.scrollTop = Math.max(0, top - ta.clientHeight * 0.35);
}

function collectBlockTextNodes(root: Element): Array<{ node: Text; start: number; end: number; text: string }> {
  const nodes: Array<{ node: Text; start: number; end: number; text: string }> = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest(SKIP_SELECTOR)) return NodeFilter.FILTER_REJECT;
      return node.nodeValue && node.nodeValue.length > 0 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    },
  });
  let offset = 0;
  let current: Node | null;
  while ((current = walker.nextNode())) {
    const textNode = current as Text;
    const len = textNode.nodeValue?.length ?? 0;
    nodes.push({ node: textNode, start: offset, end: offset + len, text: textNode.nodeValue ?? "" });
    offset += len;
  }
  return nodes;
}

function makeRangeFromOffsets(
  nodes: Array<{ node: Text; start: number; end: number }>,
  matchStart: number,
  matchEnd: number,
): Range | null {
  let startNode: Text | null = null;
  let startOffset = 0;
  let endNode: Text | null = null;
  let endOffset = 0;

  for (const entry of nodes) {
    if (!startNode && entry.end > matchStart) {
      startNode = entry.node;
      startOffset = Math.max(0, matchStart - entry.start);
    }
    if (entry.end >= matchEnd) {
      endNode = entry.node;
      endOffset = Math.max(0, matchEnd - entry.start);
      break;
    }
  }
  if (!startNode || !endNode) return null;
  try {
    const r = document.createRange();
    r.setStart(startNode, startOffset);
    r.setEnd(endNode, endOffset);
    return r;
  } catch {
    return null;
  }
}

function applyCssHighlights(shouldScroll: boolean): void {
  if (!supportsCssHighlights() || !hooks) return;
  const highlights = (CSS as unknown as { highlights: Map<string, unknown> }).highlights;
  if (previewMatches.length === 0) {
    highlights.delete(HIGHLIGHT_ALL);
    highlights.delete(HIGHLIGHT_ACTIVE);
    return;
  }
  const allRanges = previewMatches.map((m) => m.range);
  highlights.set(HIGHLIGHT_ALL, new Highlight(...allRanges));

  const active = previewMatches[activeIdx];
  if (active) {
    highlights.set(HIGHLIGHT_ACTIVE, new Highlight(active.range));
    if (shouldScroll) {
      const area = hooks.getEditorArea();
      const rect = active.range.getBoundingClientRect();
      const areaRect = area.getBoundingClientRect();
      if (rect.height > 0 || rect.width > 0) {
        if (rect.top < areaRect.top + 96 || rect.bottom > areaRect.bottom - 32) {
          area.scrollBy({
            top: rect.top - areaRect.top - areaRect.height * 0.35,
            behavior: prefersReducedMotion() ? "auto" : "smooth",
          });
        }
      }
    }
  } else {
    highlights.delete(HIGHLIGHT_ACTIVE);
  }
}

function runSearch(shouldScroll: boolean, preserveIndex = false): void {
  if (!hooks) return;
  const mode = hooks.getViewMode();
  const query = findInput?.value ?? lastQuery;
  lastQuery = query;

  const { regex, error } = compileRegex(query);
  if (error || !regex) {
    previewMatches = [];
    sourceMatches = [];
    activeIdx = -1;
    clearCssHighlights();
    updateCountUI(0, error);
    return;
  }

  if (mode === "source") {
    clearCssHighlights();
    previewMatches = [];
    const ta = hooks.getSourceEditor();
    const text = ta.value;
    const found: SourceMatch[] = [];
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      if (m[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      found.push({ start: m.index, end: m.index + m[0].length });
      if (found.length > 5000) break;
    }
    sourceMatches = found;
    if (found.length === 0) {
      activeIdx = -1;
    } else if (preserveIndex && activeIdx >= 0) {
      activeIdx = Math.min(activeIdx, found.length - 1);
    } else {
      activeIdx = 0;
    }
    updateCountUI(found.length, null);
    if (shouldScroll && activeIdx >= 0) {
      const cur = found[activeIdx];
      ta.setSelectionRange(cur.start, cur.end);
      scrollTextareaToOffset(ta, cur.start);
    }
    return;
  }

  // Preview or Reading mode
  sourceMatches = [];
  const article = hooks.getPreviewArticle();
  const found: PreviewMatch[] = [];
  const containers: Element[] =
    mode === "preview"
      ? Array.from(article.querySelectorAll(".md-block"))
      : Array.from(article.querySelectorAll(READING_BLOCK_SELECTOR));

  const targets = containers.length > 0 ? containers : [article];

  targets.forEach((el, idx) => {
    const blockIndexAttr = el.getAttribute("data-block-index");
    const blockIndex = blockIndexAttr !== null ? Number(blockIndexAttr) : idx;
    const nodes = collectBlockTextNodes(el);
    if (nodes.length === 0) return;
    const fullText = nodes.map((n) => n.text).join("");
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    let occurIdx = 0;
    while ((m = regex.exec(fullText)) !== null) {
      if (m[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      const range = makeRangeFromOffsets(nodes, m.index, m.index + m[0].length);
      if (range) {
        found.push({ range, blockIndex, blockOccurIdx: occurIdx, text: m[0] });
        occurIdx++;
      }
      if (found.length > 5000) break;
    }
  });

  previewMatches = found;
  if (found.length === 0) {
    activeIdx = -1;
  } else if (preserveIndex && activeIdx >= 0) {
    activeIdx = Math.min(activeIdx, found.length - 1);
  } else {
    activeIdx = 0;
  }
  updateCountUI(found.length, null);
  applyCssHighlights(shouldScroll);
}

// Compute unprotected text spans inside a markdown block raw string
function unprotectedSpans(raw: string): Array<{ start: number; end: number }> {
  const protectedRanges: Array<[number, number]> = [];
  const lines = raw.split("\n");
  let offset = 0;

  for (const line of lines) {
    const lineEnd = offset + line.length;
    // Skip fence lines, hr lines, frontmatter delimiters
    if (/^\s*```/.test(line) || /^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      protectedRanges.push([offset, lineEnd]);
    } else {
      // Heading prefix
      const h = /^(\s*#{1,6}\s+)/.exec(line);
      if (h) protectedRanges.push([offset, offset + h[1].length]);
      // Task checkbox prefix
      const task = /^(\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s+)/.exec(line);
      if (task) protectedRanges.push([offset, offset + task[1].length]);
      // Blockquote prefix
      const bq = /^(\s*>+\s?)/.exec(line);
      if (bq) protectedRanges.push([offset, offset + bq[1].length]);
      // Link / image URLs: ](...)
      const urlRe = /\]\(([^)\n]+)\)/g;
      let um: RegExpExecArray | null;
      while ((um = urlRe.exec(line)) !== null) {
        const urlStart = offset + um.index + 2;
        protectedRanges.push([urlStart, urlStart + um[1].length]);
      }
    }
    offset = lineEnd + 1;
  }

  protectedRanges.sort((a, b) => a[0] - b[0]);
  const spans: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  for (const [ps, pe] of protectedRanges) {
    if (ps > cursor) spans.push({ start: cursor, end: ps });
    cursor = Math.max(cursor, pe);
  }
  if (cursor < raw.length) spans.push({ start: cursor, end: raw.length });
  return spans;
}

function replaceInSpans(
  raw: string,
  regex: RegExp,
  replacement: string,
  targetOccurIdx: number | null,
): { next: string; count: number; matched: boolean } {
  const spans = unprotectedSpans(raw);
  let count = 0;
  let globalIdx = 0;
  const edits: Array<{ start: number; end: number; value: string }> = [];

  for (const span of spans) {
    const slice = raw.slice(span.start, span.end);
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(slice)) !== null) {
      if (m[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      if (targetOccurIdx === null || globalIdx === targetOccurIdx) {
        const value = useRegex ? m[0].replace(new RegExp(regex.source, regex.flags.replace("g", "")), replacement) : replacement;
        edits.push({ start: span.start + m.index, end: span.start + m.index + m[0].length, value });
        count++;
        if (targetOccurIdx !== null) break;
      }
      globalIdx++;
    }
    if (targetOccurIdx !== null && count > 0) break;
  }

  if (edits.length === 0) return { next: raw, count: 0, matched: false };

  let next = raw;
  for (let i = edits.length - 1; i >= 0; i--) {
    const e = edits[i];
    next = next.slice(0, e.start) + e.value + next.slice(e.end);
  }
  return { next, count, matched: true };
}

function replaceInTableRaw(
  raw: string,
  regex: RegExp,
  replacement: string,
  targetOccurIdx: number | null,
): { next: string; count: number; matched: boolean } {
  const table = parseMarkdownTable(raw);
  if (!table) return { next: raw, count: 0, matched: false };
  let count = 0;
  let globalIdx = 0;
  const singleRe = new RegExp(regex.source, regex.flags.replace("g", ""));

  const replaceCell = (cell: string): string => {
    regex.lastIndex = 0;
    let out = "";
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(cell)) !== null) {
      if (m[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      if (targetOccurIdx === null || globalIdx === targetOccurIdx) {
        const val = useRegex ? m[0].replace(singleRe, replacement) : replacement;
        out += cell.slice(last, m.index) + val;
        last = m.index + m[0].length;
        count++;
        if (targetOccurIdx !== null) {
          globalIdx++;
          break;
        }
      }
      globalIdx++;
    }
    out += cell.slice(last);
    return out;
  };

  table.headers = table.headers.map(replaceCell);
  table.rows = table.rows.map((row) => row.map(replaceCell));

  if (count === 0) return { next: raw, count: 0, matched: false };
  return { next: serializeMarkdownTable(table), count, matched: true };
}

function replaceCurrent(): void {
  if (!hooks) return;
  const mode = hooks.getViewMode();
  if (mode === "reading") {
    showToast("Substituir não está disponível no Modo Leitura.", "info");
    return;
  }
  const query = findInput?.value ?? "";
  const replacement = replaceInput?.value ?? "";
  const { regex, error } = compileRegex(query);
  if (error || !regex) return;

  if (mode === "source") {
    if (sourceMatches.length === 0 || activeIdx < 0) return;
    const match = sourceMatches[activeIdx];
    const ta = hooks.getSourceEditor();
    const prev = ta.value;
    const rawSlice = prev.slice(match.start, match.end);
    const singleRe = new RegExp(regex.source, regex.flags.replace("g", ""));
    const newSlice = useRegex ? rawSlice.replace(singleRe, replacement) : replacement;

    hooks.pushSourceUndo(prev);
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(match.start, match.end);
    document.execCommand("insertText", false, newSlice);
    replaceInput?.focus({ preventScroll: true });
    hooks.onSourceReplaced();
    runSearch(true, true);
    return;
  }

  // Preview mode
  if (previewMatches.length === 0 || activeIdx < 0) return;
  const match = previewMatches[activeIdx];
  const prev = hooks.getContent();
  const blocks = splitMarkdownBlocks(prev);
  const block = blocks[match.blockIndex];
  if (!block) return;

  const res =
    block.type === "table"
      ? replaceInTableRaw(block.raw, regex, replacement, match.blockOccurIdx)
      : replaceInSpans(block.raw, regex, replacement, match.blockOccurIdx);

  if (!res.matched) {
    showToast("Esta ocorrência cruza formatação Markdown — use o Modo Fonte (Ctrl+2) para substituir.", "info");
    return;
  }

  blocks[match.blockIndex] = { ...block, raw: res.next };
  const nextContent = joinMarkdownBlocks(blocks);
  hooks.applyPreviewReplace(nextContent);
  runSearch(true, true);
}

function replaceAll(): void {
  if (!hooks) return;
  const mode = hooks.getViewMode();
  if (mode === "reading") {
    showToast("Substituir não está disponível no Modo Leitura.", "info");
    return;
  }
  const query = findInput?.value ?? "";
  const replacement = replaceInput?.value ?? "";
  const { regex, error } = compileRegex(query);
  if (error || !regex) return;

  if (mode === "source") {
    if (sourceMatches.length === 0) return;
    const ta = hooks.getSourceEditor();
    const prev = ta.value;
    let count = 0;
    const next = prev.replace(regex, (...args) => {
      count++;
      if (!useRegex) return replacement;
      return args[0].replace(new RegExp(regex.source, regex.flags.replace("g", "")), replacement);
    });
    if (count === 0) return;

    hooks.pushSourceUndo(prev);
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(0, prev.length);
    document.execCommand("insertText", false, next);
    replaceInput?.focus({ preventScroll: true });
    hooks.onSourceReplaced();
    runSearch(false, false);
    showToast(`${count} ${count === 1 ? "substituição realizada" : "substituições realizadas"}.`, "info");
    return;
  }

  // Preview mode
  const prev = hooks.getContent();
  const blocks = splitMarkdownBlocks(prev);
  let totalCount = 0;
  const nextBlocks = blocks.map((block) => {
    if (block.type === "frontmatter" || block.type === "hr") return block;
    const res =
      block.type === "table"
        ? replaceInTableRaw(block.raw, regex, replacement, null)
        : replaceInSpans(block.raw, regex, replacement, null);
    if (res.count > 0) {
      totalCount += res.count;
      return { ...block, raw: res.next };
    }
    return block;
  });

  if (totalCount === 0) {
    showToast("Nenhuma substituição segura encontrada. Use o Modo Fonte (Ctrl+2) se cruzar formatação.", "info");
    return;
  }

  hooks.applyPreviewReplace(joinMarkdownBlocks(nextBlocks));
  runSearch(false, false);
  showToast(`${totalCount} ${totalCount === 1 ? "substituição realizada" : "substituições realizadas"}.`, "info");
}

export function isFindBarOpen(): boolean {
  return isOpen;
}

export function findNext(): void {
  if (!hooks) return;
  if (!isOpen) {
    if (lastQuery) {
      openFindBar({ replace: false });
    }
    return;
  }
  const mode = hooks.getViewMode();
  const total = mode === "source" ? sourceMatches.length : previewMatches.length;
  if (total === 0) {
    runSearch(true, false);
    return;
  }
  activeIdx = (activeIdx + 1) % total;
  updateCountUI(total, null);
  if (mode === "source") {
    const ta = hooks.getSourceEditor();
    const cur = sourceMatches[activeIdx];
    ta.setSelectionRange(cur.start, cur.end);
    scrollTextareaToOffset(ta, cur.start);
  } else {
    applyCssHighlights(true);
  }
}

export function findPrev(): void {
  if (!hooks) return;
  if (!isOpen) {
    if (lastQuery) {
      openFindBar({ replace: false });
    }
    return;
  }
  const mode = hooks.getViewMode();
  const total = mode === "source" ? sourceMatches.length : previewMatches.length;
  if (total === 0) {
    runSearch(true, false);
    return;
  }
  activeIdx = (activeIdx - 1 + total) % total;
  updateCountUI(total, null);
  if (mode === "source") {
    const ta = hooks.getSourceEditor();
    const cur = sourceMatches[activeIdx];
    ta.setSelectionRange(cur.start, cur.end);
    scrollTextareaToOffset(ta, cur.start);
  } else {
    applyCssHighlights(true);
  }
}

export function refreshFindBar(): void {
  if (!isOpen) {
    clearCssHighlights();
    return;
  }
  syncToggleUI();
  runSearch(false, true);
}

export function closeFindBar(): void {
  if (!isOpen || !barEl || !hooks) return;
  isOpen = false;
  barEl.hidden = true;
  clearCssHighlights();

  const mode = hooks.getViewMode();
  if (mode === "source") {
    hooks.getSourceEditor().focus({ preventScroll: true });
  } else {
    hooks.getEditorArea().focus({ preventScroll: true });
  }
}

function captureSelectionText(): string {
  if (!hooks) return "";
  const active = document.activeElement;
  if (active instanceof HTMLTextAreaElement) {
    const sel = active.value.slice(active.selectionStart, active.selectionEnd);
    if (sel && !sel.includes("\n") && sel.length < 120) return sel;
  }
  const winSel = window.getSelection()?.toString() ?? "";
  if (winSel && !winSel.includes("\n") && winSel.length < 120) return winSel;
  return "";
}

export function openFindBar(opts?: { replace?: boolean }): void {
  if (!hooks || !barEl || !findInput) return;

  const selected = captureSelectionText();

  // Blur any active block textarea in preview mode so all blocks render uniformly
  if (hooks.getViewMode() === "preview") {
    const active = document.activeElement;
    if (active instanceof HTMLTextAreaElement && active.classList.contains("block-textarea")) {
      active.blur();
    }
  }

  const isReading = hooks.getViewMode() === "reading";
  if (opts?.replace) {
    if (isReading) {
      replaceExpanded = false;
      showToast("Substituir não está disponível no Modo Leitura.", "info");
    } else {
      replaceExpanded = true;
    }
  }

  isOpen = true;
  barEl.hidden = false;

  if (selected) {
    findInput.value = selected;
    lastQuery = selected;
  }

  syncToggleUI();
  runSearch(Boolean(findInput.value), false);

  if (opts?.replace && !isReading && findInput.value) {
    replaceInput?.focus({ preventScroll: true });
    replaceInput?.select();
  } else {
    findInput.focus({ preventScroll: true });
    findInput.select();
  }
}

export function initFindBar(h: FindHooks): void {
  hooks = h;
  barEl = document.getElementById("find-bar");
  if (!barEl) return;

  barEl.innerHTML = `
    <button type="button" class="find-replace-toggle" data-find-action="toggle-replace" title="Expandir substituir (Ctrl+H)" aria-label="Mostrar ou ocultar substituir" aria-expanded="false" data-icon="chevron-right"></button>
    <div class="find-rows">
      <div class="find-row">
        <div class="find-input-wrap">
          <input type="text" class="find-input" placeholder="Localizar…" aria-label="Localizar" spellcheck="false" />
          <div class="find-toggles">
            <button type="button" class="find-toggle-btn" data-find-toggle="case" title="Diferenciar maiúsculas/minúsculas" aria-label="Diferenciar maiúsculas e minúsculas" aria-pressed="false">Aa</button>
            <button type="button" class="find-toggle-btn" data-find-toggle="word" title="Palavra inteira" aria-label="Palavra inteira" aria-pressed="false">Ab</button>
            <button type="button" class="find-toggle-btn" data-find-toggle="regex" title="Expressão regular" aria-label="Expressão regular" aria-pressed="false">.*</button>
          </div>
        </div>
        <span class="find-count" aria-live="polite"></span>
        <button type="button" class="find-icon-btn" data-find-action="prev" title="Anterior (Shift+F3)" aria-label="Ocorrência anterior" data-icon="chevron-up"></button>
        <button type="button" class="find-icon-btn" data-find-action="next" title="Próxima (F3)" aria-label="Próxima ocorrência" data-icon="chevron-down"></button>
        <button type="button" class="find-icon-btn" data-find-action="close" title="Fechar (Esc)" aria-label="Fechar busca" data-icon="close"></button>
      </div>
      <div class="find-row find-replace-row" hidden>
        <input type="text" class="find-replace-input" placeholder="Substituir…" aria-label="Substituir" spellcheck="false" />
        <button type="button" class="find-action-btn" data-find-action="replace" title="Substituir ocorrência (Enter)">Substituir</button>
        <button type="button" class="find-action-btn" data-find-action="replace-all" title="Substituir tudo (Ctrl+Enter)">Tudo</button>
      </div>
    </div>`;

  hydrateIcons(barEl);

  findInput = barEl.querySelector<HTMLInputElement>(".find-input");
  replaceInput = barEl.querySelector<HTMLInputElement>(".find-replace-input");
  replaceRow = barEl.querySelector<HTMLElement>(".find-replace-row");
  replaceToggleBtn = barEl.querySelector<HTMLButtonElement>(".find-replace-toggle");
  countEl = barEl.querySelector<HTMLElement>(".find-count");
  inputWrapEl = barEl.querySelector<HTMLElement>(".find-input-wrap");
  caseBtn = barEl.querySelector<HTMLButtonElement>('[data-find-toggle="case"]');
  wordBtn = barEl.querySelector<HTMLButtonElement>('[data-find-toggle="word"]');
  regexBtn = barEl.querySelector<HTMLButtonElement>('[data-find-toggle="regex"]');

  findInput?.addEventListener("input", () => {
    runSearch(true, false);
  });

  findInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey) findPrev();
      else findNext();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeFindBar();
    }
  });

  replaceInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) replaceAll();
      else replaceCurrent();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeFindBar();
    }
  });

  barEl.addEventListener("click", (e) => {
    const target = e.target as HTMLElement | null;
    const toggleBtn = target?.closest<HTMLButtonElement>("[data-find-toggle]");
    if (toggleBtn) {
      const kind = toggleBtn.dataset.findToggle;
      if (kind === "case") caseSensitive = !caseSensitive;
      else if (kind === "word") wholeWord = !wholeWord;
      else if (kind === "regex") useRegex = !useRegex;
      syncToggleUI();
      runSearch(true, false);
      findInput?.focus({ preventScroll: true });
      return;
    }

    const actionBtn = target?.closest<HTMLButtonElement>("[data-find-action]");
    if (!actionBtn) return;
    const action = actionBtn.dataset.findAction;
    if (action === "toggle-replace") {
      replaceExpanded = !replaceExpanded;
      syncToggleUI();
      if (replaceExpanded) replaceInput?.focus({ preventScroll: true });
      else findInput?.focus({ preventScroll: true });
    } else if (action === "prev") {
      findPrev();
    } else if (action === "next") {
      findNext();
    } else if (action === "close") {
      closeFindBar();
    } else if (action === "replace") {
      replaceCurrent();
    } else if (action === "replace-all") {
      replaceAll();
    }
  });
}
