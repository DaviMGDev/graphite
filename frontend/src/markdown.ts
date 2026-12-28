import MarkdownIt from "markdown-it";
import DOMPurify from "dompurify";
import katex from "katex";
import hljs from "highlight.js/lib/common";
import powershell from "highlight.js/lib/languages/powershell";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import mermaid from "mermaid";

if (!hljs.getLanguage("powershell")) {
  hljs.registerLanguage("powershell", powershell);
}
if (!hljs.getLanguage("dockerfile")) {
  hljs.registerLanguage("dockerfile", dockerfile);
}

const LANG_ALIASES: Record<string, string> = {
  ps1: "powershell",
  pwsh: "powershell",
  ps: "powershell",
  docker: "dockerfile",
  tsx: "typescript",
  jsx: "javascript",
  sh: "bash",
  zsh: "bash",
  shell: "bash",
  yml: "yaml",
  md: "markdown",
  py: "python",
  rs: "rust",
  ts: "typescript",
  js: "javascript",
  cs: "csharp",
  rb: "ruby",
};

export interface OutlineItem {
  id: string;
  text: string;
  level: number;
}

export interface RenderResult {
  html: string;
  outline: OutlineItem[];
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function slugifyHeading(text: string): string {
  const base = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
  return base || "secao";
}

function highlightCode(code: string, lang: string): string {
  const rawLang = (lang || "").trim().toLowerCase();
  const mapped = LANG_ALIASES[rawLang] || rawLang;
  const language = mapped && hljs.getLanguage(mapped) ? mapped : "";
  if (language) {
    try {
      const value = hljs.highlight(code, { language, ignoreIllegals: true }).value;
      return `<pre class="hljs" data-lang="${escapeHtml(language)}"><code class="hljs language-${escapeHtml(language)}">${value}</code></pre>`;
    } catch {
      // fall through to escaped text
    }
  }
  return `<pre class="hljs"${rawLang ? ` data-lang="${escapeHtml(rawLang)}"` : ""}><code class="hljs">${escapeHtml(code)}</code></pre>`;
}

function renderKatex(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: "ignore",
      trust: false,
    });
  } catch {
    return `<code class="math-error">${escapeHtml(tex)}</code>`;
  }
}

function mathInlineRule(state: any, silent: boolean): boolean {
  const src: string = state.src;
  const start: number = state.pos;
  const max: number = state.posMax;
  if (src.charCodeAt(start) !== 0x24) return false;
  if (start + 1 >= max) return false;
  if (src.charCodeAt(start + 1) === 0x24) return false;
  const first = src.charCodeAt(start + 1);
  if (first === 0x20 || first === 0x09 || first === 0x0a) return false;
  let end = start + 1;
  for (; end < max; end++) {
    const ch = src.charCodeAt(end);
    if (ch === 0x0a) return false;
    if (ch === 0x24) {
      if (src.charCodeAt(end - 1) === 0x5c) continue;
      if (end === start + 1) return false;
      if (src.charCodeAt(end - 1) === 0x20) continue;
      break;
    }
  }
  if (end >= max) return false;
  if (end + 1 < max) {
    const after = src.charCodeAt(end + 1);
    if (after >= 0x30 && after <= 0x39) return false;
  }
  const content = src.slice(start + 1, end);
  if (!content.trim()) return false;
  if (!silent) {
    const token = state.push("math_inline", "math", 0);
    token.content = content;
    token.markup = "$";
  }
  state.pos = end + 1;
  return true;
}

function mathBlockRule(state: any, startLine: number, endLine: number, silent: boolean): boolean {
  if (state.sCount[startLine] - state.blkIndent >= 4) return false;
  let pos = state.bMarks[startLine] + state.tShift[startLine];
  let max = state.eMarks[startLine];
  const firstLine: string = state.src.slice(pos, max);
  if (!firstLine.startsWith("$$")) return false;
  if (silent) return true;

  let content = "";
  let nextLine = startLine;
  let closed = false;
  const rest = firstLine.slice(2);
  const restTrim = rest.trim();
  if (restTrim.length >= 2 && restTrim.endsWith("$$")) {
    content = restTrim.slice(0, -2);
    nextLine = startLine + 1;
    closed = true;
  } else {
    content = rest;
    for (nextLine = startLine + 1; nextLine < endLine; nextLine++) {
      pos = state.bMarks[nextLine] + state.tShift[nextLine];
      max = state.eMarks[nextLine];
      const lineText: string = state.src.slice(pos, max);
      const closeAt = lineText.indexOf("$$");
      if (closeAt >= 0) {
        content += (content && !content.endsWith("\n") ? "\n" : "") + lineText.slice(0, closeAt);
        nextLine += 1;
        closed = true;
        break;
      }
      content += "\n" + lineText;
    }
  }
  if (!closed) return false;
  const token = state.push("math_block", "math", 0);
  token.block = true;
  token.content = content.trim();
  token.markup = "$$";
  token.map = [startLine, nextLine];
  state.line = nextLine;
  return true;
}

function wikilinkRule(state: any, silent: boolean): boolean {
  const src: string = state.src;
  const start: number = state.pos;
  if (src.charCodeAt(start) !== 0x5b || src.charCodeAt(start + 1) !== 0x5b) return false;
  const end = src.indexOf("]]", start + 2);
  if (end < 0 || end > state.posMax) return false;
  const inner = src.slice(start + 2, end);
  if (!inner.trim() || inner.includes("\n") || inner.length > 300) return false;
  // Do not swallow markdown link syntax like [[text](url)].
  if (/\]\(/.test(inner)) return false;
  let target = inner;
  let label = inner;
  const pipe = inner.indexOf("|");
  if (pipe >= 0) {
    target = inner.slice(0, pipe);
    label = inner.slice(pipe + 1) || target;
  }
  target = target.trim();
  label = label.trim();
  if (!target) return false;
  if (!silent) {
    const token = state.push("wikilink", "a", 0);
    token.meta = { target, label };
    token.content = label;
  }
  state.pos = end + 2;
  return true;
}

function inlineText(token: any): string {
  if (!token) return "";
  if (Array.isArray(token.children) && token.children.length > 0) {
    let out = "";
    for (const child of token.children) {
      if (child.type === "text" || child.type === "code_inline" || child.type === "wikilink") {
        out += child.content;
      } else if (child.type === "image") {
        out += child.content ?? "";
      } else if (child.type === "softbreak" || child.type === "hardbreak") {
        out += " ";
      }
    }
    if (out) return out;
  }
  return token.content ?? "";
}

function taskListRule(state: any): void {
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type !== "inline" || !token.children || token.children.length === 0) continue;
    const prev = tokens[i - 1];
    const prevPrev = tokens[i - 2];
    if (!prev || prev.type !== "paragraph_open" || !prevPrev || prevPrev.type !== "list_item_open") continue;
    const first = token.children[0];
    if (!first || first.type !== "text") continue;
    const match = /^\[([ xX])\](?:\s+|$)/.exec(first.content);
    if (!match) continue;
    first.content = first.content.slice(match[0].length);
    const box = new state.Token("task_checkbox", "", 0);
    box.meta = { checked: match[1].toLowerCase() === "x" };
    token.children.unshift(box);
    prevPrev.attrJoin("class", "task-item");
  }
}

const md = new MarkdownIt({
  html: true,
  linkify: true,
  breaks: false,
  typographer: false,
  highlight: highlightCode,
});

md.block.ruler.before("fence", "math_block", mathBlockRule, {
  alt: ["paragraph", "reference", "blockquote", "list"],
});
md.inline.ruler.after("escape", "math_inline", mathInlineRule);
md.inline.ruler.before("link", "wikilink", wikilinkRule);
md.core.ruler.after("inline", "task_lists", taskListRule);

md.renderer.rules.task_checkbox = (tokens, idx) => {
  const checked = tokens[idx].meta?.checked ? " checked" : "";
  return `<input type="checkbox" class="task-checkbox"${checked}> `;
};
md.renderer.rules.math_inline = (tokens, idx) => renderKatex(tokens[idx].content, false);
md.renderer.rules.math_block = (tokens, idx) => `<div class="math-block">${renderKatex(tokens[idx].content, true)}</div>\n`;
md.renderer.rules.wikilink = (tokens, idx) => {
  const meta = tokens[idx].meta as { target: string; label: string };
  return `<a href="#" class="wikilink" data-wikilink="${escapeHtml(meta.target)}" title="Abrir ${escapeHtml(meta.target)}">${escapeHtml(meta.label)}</a>`;
};

const defaultFence = md.renderer.rules.fence!;
md.renderer.rules.fence = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const info = token.info ? token.info.trim() : "";
  const lang = info.split(/\s+/g)[0].toLowerCase();
  if (lang === "mermaid") {
    return `<div class="mermaid-block"><pre class="mermaid-src">${escapeHtml(token.content)}</pre></div>\n`;
  }
  return defaultFence(tokens, idx, options, env, self);
};

function sanitizeGeneratedHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true, svg: true, svgFilters: true, mathMl: true },
    ALLOW_DATA_ATTR: true,
    ADD_TAGS: ["input"],
    ADD_ATTR: ["type", "class", "disabled", "checked", "align", "width", "height", "colspan", "rowspan", "open"],
    FORBID_TAGS: ["script", "style", "form", "iframe", "object", "embed", "link", "meta"],
  });
}

interface ParsedDoc {
  tokens: any[];
  env: Record<string, unknown>;
  outline: OutlineItem[];
}

export type FrontmatterKind = "text" | "list" | "boolean";

export interface FrontmatterEntry {
  key: string;
  kind: FrontmatterKind;
  values: string[];
}

function unquoteYamlScalar(v: string): string {
  const s = v.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

function quoteYamlScalar(v: string): string {
  if (v === "") return "";
  if (/[:#[\]{},&*?|<>=!%@`]|^\s|\s$/.test(v) || /^(true|false|null|~)$/i.test(v)) {
    return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  }
  return v;
}

export function parseFrontmatter(source: string): { raw: string; entries: FrontmatterEntry[]; body: string } | null {
  const normalized = source.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const match = /^---[ \t]*\n([\s\S]*?)(?:\n|^)(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(normalized);
  if (!match) return null;
  const raw = match[0].replace(/\n$/, "");
  const yaml = match[1] ?? "";
  const body = normalized.slice(match[0].length);
  const entries: FrontmatterEntry[] = [];
  let current: FrontmatterEntry | null = null;
  for (const line of yaml.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (current && /^\s*-\s+(.*)$/.test(line)) {
      const item = unquoteYamlScalar(/^\s*-\s+(.*)$/.exec(line)![1]);
      current.kind = "list";
      if (item) current.values.push(item);
      continue;
    }
    const kv = /^([^\s:#][^:#]*?):\s*(.*)$/.exec(line);
    if (kv) {
      const key = kv[1].trim();
      const val = kv[2].trim();
      if (val.startsWith("[") && val.endsWith("]")) {
        const inner = val.slice(1, -1).trim();
        current = {
          key,
          kind: "list",
          values: inner ? inner.split(",").map((v) => unquoteYamlScalar(v)).filter(Boolean) : [],
        };
      } else if (val === "") {
        current = { key, kind: "text", values: [] };
      } else if (/^(true|false)$/i.test(val)) {
        current = { key, kind: "boolean", values: [val.toLowerCase()] };
      } else {
        current = { key, kind: "text", values: [unquoteYamlScalar(val)] };
      }
      entries.push(current);
    }
  }
  return { raw, entries, body };
}

export function serializeFrontmatter(entries: FrontmatterEntry[]): string {
  const lines: string[] = ["---"];
  for (const entry of entries) {
    const key = entry.key.trim();
    if (!key) continue;
    if (entry.kind === "list") {
      const vals = entry.values.map((v) => v.trim()).filter(Boolean);
      if (vals.length === 0) {
        lines.push(`${key}: []`);
      } else {
        lines.push(`${key}:`);
        for (const v of vals) lines.push(`  - ${quoteYamlScalar(v)}`);
      }
    } else if (entry.kind === "boolean") {
      lines.push(`${key}: ${entry.values[0] === "true" ? "true" : "false"}`);
    } else {
      const v = entry.values[0] ?? "";
      lines.push(v === "" ? `${key}: ` : `${key}: ${quoteYamlScalar(v)}`);
    }
  }
  lines.push("---");
  return lines.join("\n");
}

export function renderFrontmatterCardHtml(entries: FrontmatterEntry[], opts: { collapsible?: boolean } = {}): string {
  const collapsible = opts.collapsible !== false;
  const rows =
    entries.length === 0
      ? `<div class="fm-empty">Sem propriedades</div>`
      : entries
          .map((e) => {
            let valHtml: string;
            if (e.kind === "list") {
              valHtml =
                e.values.length > 0
                  ? e.values.map((v) => `<span class="fm-chip">${escapeHtml(v)}</span>`).join("")
                  : `<span class="fm-muted">[]</span>`;
            } else if (e.kind === "boolean") {
              const checked = e.values[0] === "true" ? " checked" : "";
              valHtml = `<label class="fm-bool-wrap"><input type="checkbox" class="fm-bool-input" disabled${checked}><span>${e.values[0] === "true" ? "true" : "false"}</span></label>`;
            } else {
              valHtml = `<span class="fm-text">${escapeHtml(e.values[0] ?? "")}</span>`;
            }
            return `<div class="fm-key">${escapeHtml(e.key)}</div><div class="fm-val">${valHtml}</div>`;
          })
          .join("");
  const toggleBtn = collapsible ? `<button type="button" class="fm-toggle-btn fm-action-btn">Ocultar</button>` : "";
  return `<div class="fm-card" data-fm="true">
    <div class="fm-header">
      <span class="fm-header-left"><span>Propriedades</span><span class="fm-count">${entries.length}</span></span>
      <span class="fm-header-actions">${toggleBtn}</span>
    </div>
    <div class="fm-body">${rows}</div>
  </div>`;
}

function parseWithOutline(source: string): ParsedDoc {
  const fm = parseFrontmatter(source);
  const body = fm ? fm.body : source;
  const env: Record<string, unknown> = {};
  const tokens = md.parse(body, env) as any[];
  const outline: OutlineItem[] = [];
  const used = new Map<string, number>();
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type !== "heading_open") continue;
    const inline = tokens[i + 1];
    const text = inlineText(inline).trim() || "Seção";
    const base = slugifyHeading(text);
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    const id = `h-${base}${count > 0 ? `-${count}` : ""}`;
    token.attrSet("id", id);
    outline.push({ id, text, level: Number(token.tag.slice(1)) || 2 });
  }
  return { tokens, env, outline };
}

export function extractOutline(source: string): OutlineItem[] {
  return parseWithOutline(source).outline;
}

export function renderMarkdown(source: string): RenderResult {
  const fm = parseFrontmatter(source);
  const { tokens, env, outline } = parseWithOutline(source);
  const raw = md.renderer.render(tokens, md.options, env);
  const fmHtml = fm ? renderFrontmatterCardHtml(fm.entries) : "";
  return { html: fmHtml + sanitizeGeneratedHtml(raw), outline };
}

// ---------- Mermaid ----------

let mermaidTheme: "dark" | "default" | null = null;

function ensureMermaid(mode: "light" | "dark"): void {
  const theme = mode === "dark" ? "dark" : "default";
  if (mermaidTheme === theme) return;
  mermaidTheme = theme;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    htmlLabels: false,
    theme,
    themeVariables: {
      primaryTextColor: mode === "dark" ? "#ECECEC" : "#1C1C1C",
      textColor: mode === "dark" ? "#ECECEC" : "#1C1C1C",
      nodeTextColor: mode === "dark" ? "#ECECEC" : "#1C1C1C",
      lineColor: mode === "dark" ? "#A0A0A0" : "#333333",
    },
    suppressErrorRendering: true,
    fontFamily: '"Inter", "Segoe UI", sans-serif',
    flowchart: { htmlLabels: false, useMaxWidth: true },
    sequence: { useMaxWidth: true },
    er: { useMaxWidth: true },
  });
}

function removeMermaidOrphans(id: string): void {
  for (const candidate of [`d${id}`, id]) {
    const el = document.getElementById(candidate);
    if (el && el.tagName.toLowerCase() !== "svg") el.remove();
    else if (el && !el.closest(".mermaid-block")) el.remove();
  }
}

export async function renderMermaidIn(
  container: HTMLElement,
  mode: "light" | "dark",
  generation: number,
  isCurrent: () => boolean,
): Promise<void> {
  const blocks = Array.from(container.querySelectorAll<HTMLElement>(".mermaid-block"));
  if (blocks.length === 0) return;
  ensureMermaid(mode);
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (!isCurrent()) return;
    const code = block.dataset.mermaid || block.querySelector(".mermaid-src")?.textContent || "";
    const id = `mermaid-${generation}-${i}`;
    block.setAttribute("data-state", "rendering");
    try {
      const result = await mermaid.render(id, code);
      if (!isCurrent()) return;
      const clean = DOMPurify.sanitize(result.svg, {
        USE_PROFILES: { html: true, svg: true, svgFilters: true },
        ADD_TAGS: ["style", "foreignObject"],
        ADD_ATTR: ["xmlns", "xmlns:xlink", "dominant-baseline", "text-anchor"],
      });
      block.innerHTML = clean;
      block.setAttribute("data-state", "ready");
    } catch (err) {
      if (!isCurrent()) return;
      removeMermaidOrphans(id);
      block.setAttribute("data-state", "error");
      const box = document.createElement("div");
      box.className = "mermaid-error";
      const title = document.createElement("div");
      title.className = "mermaid-error-title";
      title.textContent = "Não foi possível renderizar o diagrama Mermaid";
      const msg = document.createElement("div");
      msg.className = "mermaid-error-message";
      msg.textContent = err instanceof Error ? err.message : String(err);
      const pre = document.createElement("pre");
      pre.textContent = code;
      box.append(title, msg, pre);
      block.replaceChildren(box);
    }
  }
}
