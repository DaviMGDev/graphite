import type { ThemeInfo } from "../bindings/github.com/DaviMGDev/graphite/models.js";

type Mode = "dark" | "light";

interface BuiltinTheme {
  id: string;
  name: string;
  description: string;
  modes: Mode[];
  defaultMode: Mode;
  defaultIconPack: string;
  swatch: string[];
  tokens: Record<Mode, Record<string, string>>;
  customCss: string;
}

const GRAPHITE_SHARED: Record<string, string> = {
  "--radius": "6px",
  "--radius-sm": "6px",
  "--radius-lg": "8px",
  "--titlebar-btn-radius": "6px",
  "--font-ui": '"Inter", "Segoe UI", system-ui, sans-serif',
  "--font-hand": '"Inter", "Segoe UI", system-ui, sans-serif',
};

const GRAPHITE_CSS = `
.app-shell {
  background-color: var(--bg-panel);
  background-image: none;
}
.titlebar {
  background: transparent;
}
.sidebar {
  border-right: none;
  box-shadow: none;
}
.top-tab {
  border-radius: 9px 9px 0 0;
  border: 2px solid transparent;
  border-bottom: none;
}
.top-tab:not(.active)::before {
  border-radius: 6px;
}
.top-tab:not(.active):hover::before {
  background: var(--bg-hover);
  border-color: var(--border);
}
.top-tab.active {
  color: var(--text-primary);
}
.tab-slide-bg {
  background: var(--bg-editor);
  border: 2px solid var(--border-strong);
  border-bottom: none;
  border-radius: 9px 9px 0 0;
  box-shadow: none;
}
.tab-slide-bg::before,
.tab-slide-bg::after {
  content: "";
  position: absolute;
  bottom: 0;
  width: 10px;
  height: 10px;
  pointer-events: none;
  z-index: 3;
}
.tab-slide-bg::before {
  left: -10px;
  background: radial-gradient(circle at 0 0, transparent 7.6px, var(--border-strong) 8px, var(--border-strong) 9.6px, var(--bg-editor) 10px);
}
.tab-slide-bg::after {
  right: -10px;
  background: radial-gradient(circle at 100% 0, transparent 7.6px, var(--border-strong) 8px, var(--border-strong) 9.6px, var(--bg-editor) 10px);
}
.list-item {
  border: 1.5px solid transparent;
  border-radius: var(--radius-sm);
}
.list-item:hover {
  background: var(--bg-hover);
  border-color: var(--border);
}
.list-item.active {
  background: var(--bg-active);
  border: 2px solid var(--border-strong);
  box-shadow: var(--shadow-sm);
}
.main-pane {
  border: 2px solid var(--border-strong);
  border-radius: var(--radius-lg);
  background: var(--bg-editor);
  box-shadow: var(--shadow);
}
.brand-toggle-btn:hover,
.tab-add-btn:hover,
.tab-scroll-btn:hover:not(:disabled),
.titlebar-icon-btn:hover,
.titlebar-icon-btn.active {
  background: var(--bg-hover);
  border-color: var(--border) !important;
}
.btn {
  background: var(--bg-elevated);
  border: 2px solid var(--border-strong);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-sm);
  transition: transform 0.08s ease, box-shadow 0.08s ease, background-color 0.12s ease;
}
.btn:hover {
  transform: translate(-1px, -1px);
  box-shadow: var(--shadow);
}
.btn:active {
  transform: translate(2px, 2px);
  box-shadow: none;
}
.btn-primary {
  background: var(--accent);
  color: var(--text-on-accent);
  border-color: var(--border-strong);
}
.btn-primary:hover {
  background: var(--accent-hover);
}
.btn-danger {
  background: var(--danger);
  color: var(--bg-panel);
  border-color: var(--border-strong);
}
.btn-ghost {
  background: transparent;
  border-color: transparent;
  box-shadow: none;
}
.btn-ghost:hover {
  background: var(--bg-hover);
  border-color: var(--border);
  box-shadow: none;
  transform: none;
}
.settings-nav-btn.active {
  background: var(--bg-active);
  border: 2px solid var(--accent);
  box-shadow: var(--shadow-sm);
  color: var(--text-primary);
}
.segmented {
  border: 2px solid var(--border-strong);
  background: var(--bg-input);
}
.segmented-btn.active {
  background: var(--accent);
  color: var(--text-on-accent);
  border-color: var(--border-strong);
  box-shadow: none;
}
.select, .switch-row, .about-card, .settings-details {
  border: 1.5px solid var(--border-strong);
}
.doc-header {
  border-bottom: none;
}
.doc-title:focus {
  outline: none;
}
.statusbar {
  border-top: none;
  background: transparent;
}
.dropdown-menu,
.modal-panel,
.confirm-panel,
.toast,
.slash-menu,
.find-bar,
.palette-panel {
  background: var(--bg-elevated);
  border: 2px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
}
.menu-item {
  border-radius: var(--radius-sm);
}
.menu-item:hover {
  background: var(--bg-hover);
}
.theme-card,
.font-item,
.icon-pack-card {
  background: var(--bg-elevated);
  border: 1.5px solid var(--border);
  border-radius: var(--radius-sm);
}
.theme-card:hover,
.icon-pack-card:hover {
  border-color: var(--border-strong);
  transform: translate(-1px, -1px);
  box-shadow: var(--shadow-sm);
}
.theme-card.active,
.icon-pack-card.active {
  border: 2px solid var(--accent);
  background: var(--bg-active);
  box-shadow: var(--shadow);
}
.fm-card {
  border: 2px solid var(--border-strong);
  box-shadow: var(--shadow-sm);
}
.fm-chip {
  border: 1.5px solid var(--border-strong);
  border-radius: 3px;
}
.markdown-body h1 {
  border-bottom: 1.5px solid var(--border);
  padding-bottom: .3em;
}
.markdown-body h2 {
  border-bottom: 1px solid var(--border);
  padding-bottom: .25em;
}
.markdown-body blockquote {
  border-left: 3px solid var(--accent);
  background: var(--bg-elevated);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  padding: .5em 1em;
}
.markdown-body pre,
.markdown-body table:not(.obsidian-table),
.markdown-body .mermaid-block {
  border: 2px solid var(--border-strong);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-sm);
}
table.obsidian-table {
  border: 2px solid var(--border-strong) !important;
  box-shadow: var(--shadow-sm);
}
.markdown-body table {
  background: var(--bg-editor);
}
.markdown-body th {
  background: var(--bg-hover);
}
.markdown-body hr {
  border: none;
  border-top: 1.5px solid var(--border);
  margin: 1.25em 0;
}
.markdown-body .wikilink {
  color: var(--accent);
  text-decoration: none;
  border-bottom: 1.5px solid color-mix(in srgb, var(--accent) 65%, transparent);
}
.markdown-body .wikilink.unresolved {
  opacity: .72;
  border-bottom-style: dashed;
}
.markdown-body img {
  border: 1.5px solid var(--border);
  border-radius: var(--radius-sm);
}
.source-editor {
  background: transparent;
}
`;

const GRAPHITE_DARK_TOKENS: Record<string, string> = {
  ...GRAPHITE_SHARED,
  "--bg-app": "#141414",
  "--bg-panel": "#141414",
  "--bg-elevated": "#242424",
  "--bg-editor": "#1C1C1C",
  "--bg-hover": "#2A2A2A",
  "--bg-active": "#323232",
  "--bg-input": "#121212",
  "--text-primary": "#ECECEC",
  "--text-secondary": "#B2B2B2",
  "--text-muted": "#7C7C7C",
  "--text-on-accent": "#121212",
  "--border": "#323232",
  "--border-strong": "#7A7A7A",
  "--accent": "#E6E6E6",
  "--accent-hover": "#FFFFFF",
  "--accent-soft": "rgba(255,255,255,.08)",
  "--danger": "#D8D8D8",
  "--warning": "#B8B8B8",
  "--success": "#DCDCDC",
  "--brutal-shadow": "#000000",
  "--shadow-sm": "2px 2px 0 var(--brutal-shadow)",
  "--shadow": "4px 4px 0 var(--brutal-shadow)",
  "--shadow-lg": "6px 6px 0 var(--brutal-shadow)",
  "--code-bg": "#161616",
  "--code-border": "#323232",
  "--hl-keyword": "#c4b5fd",
  "--hl-string": "#86efac",
  "--hl-number": "#fdba74",
  "--hl-comment": "#7c8594",
  "--hl-function": "#7dd3fc",
  "--hl-title": "#fde047",
};

const GRAPHITE_LIGHT_TOKENS: Record<string, string> = {
  ...GRAPHITE_SHARED,
  "--bg-app": "#F3F3F1",
  "--bg-panel": "#F3F3F1",
  "--bg-elevated": "#FFFFFF",
  "--bg-editor": "#FCFCFA",
  "--bg-hover": "#EAEAE6",
  "--bg-active": "#E2E2DC",
  "--bg-input": "#F7F7F5",
  "--text-primary": "#1C1C1C",
  "--text-secondary": "#525252",
  "--text-muted": "#787878",
  "--text-on-accent": "#FAFAFA",
  "--border": "#CFCFC9",
  "--border-strong": "#262626",
  "--accent": "#1C1C1C",
  "--accent-hover": "#000000",
  "--accent-soft": "rgba(28,28,28,.07)",
  "--danger": "#262626",
  "--warning": "#525252",
  "--success": "#1C1C1C",
  "--brutal-shadow": "#141414",
  "--shadow-sm": "2px 2px 0 var(--brutal-shadow)",
  "--shadow": "4px 4px 0 var(--brutal-shadow)",
  "--shadow-lg": "6px 6px 0 var(--brutal-shadow)",
  "--code-bg": "#F0F0EC",
  "--code-border": "#CFCFC9",
  "--hl-keyword": "#6d28d9",
  "--hl-string": "#15803d",
  "--hl-number": "#c2410c",
  "--hl-comment": "#6b7280",
  "--hl-function": "#0369a1",
  "--hl-title": "#a16207",
};

const FLUENT_SHARED: Record<string, string> = {
  "--radius": "8px",
  "--radius-sm": "5px",
  "--radius-lg": "12px",
  "--titlebar-btn-radius": "8px",
  "--font-ui": '"Segoe UI Variable Text", "Segoe UI", "Inter", sans-serif',
};

const FLUENT_CSS = `
.app-shell {
  background-color: var(--bg-app);
  background-image: radial-gradient(1100px 560px at 8% -10%, var(--accent-soft), transparent 62%), radial-gradient(900px 500px at 108% 112%, var(--accent-soft), transparent 58%);
}
.titlebar {
  background: transparent;
}
.btn {
  border: 1px solid var(--border);
  box-shadow: none;
  background: var(--bg-elevated);
}
.btn:hover {
  background: var(--bg-hover);
}
.btn-primary {
  background: var(--accent);
  color: var(--text-on-accent);
  border-color: transparent;
}
.btn-primary:hover {
  background: var(--accent-hover);
}
.btn-danger {
  background: var(--danger);
  color: #fff;
  border-color: transparent;
}
.btn-ghost {
  background: transparent;
  border-color: transparent;
}
.btn-ghost:hover {
  background: var(--bg-hover);
}
.sidebar {
  border-right: none;
}
.main-pane {
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--bg-editor);
  box-shadow: var(--shadow-sm);
}
.top-tab {
  border: 1px solid transparent;
  border-bottom: none;
  border-radius: 10px 10px 0 0;
}
.top-tab:not(.active)::before {
  border-radius: 8px;
  border-color: transparent;
}
.top-tab:not(.active):hover::before {
  background: color-mix(in srgb, var(--bg-hover) 78%, transparent);
}
.top-tab.active {
  color: var(--text-primary);
}
.tab-slide-bg {
  background: var(--bg-editor);
  border: 1px solid var(--border);
  border-bottom: none;
  border-radius: 10px 10px 0 0;
  box-shadow: none;
}
.tab-slide-bg::before,
.tab-slide-bg::after {
  content: "";
  position: absolute;
  bottom: 0;
  width: 10px;
  height: 10px;
  pointer-events: none;
  z-index: 3;
}
.brand-toggle-btn:hover,
.tab-add-btn:hover,
.tab-scroll-btn:hover:not(:disabled),
.titlebar-icon-btn:hover,
.titlebar-icon-btn.active {
  background: color-mix(in srgb, var(--bg-hover) 78%, transparent);
  border-color: transparent !important;
}
.tab-slide-bg::before {
  left: -10px;
  background: radial-gradient(circle at 0 0, transparent 8.5px, var(--border) 8.9px, var(--border) 9.7px, var(--bg-editor) 10px);
}
.tab-slide-bg::after {
  right: -10px;
  background: radial-gradient(circle at 100% 0, transparent 8.5px, var(--border) 8.9px, var(--border) 9.7px, var(--bg-editor) 10px);
}
.list-item {
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
}
.list-item:hover {
  background: var(--bg-hover);
}
.list-item.active,
.settings-nav-btn.active {
  background: var(--bg-hover);
  border-color: transparent;
  box-shadow: none;
  color: var(--text-primary);
  position: relative;
}
.list-item.active::before,
.settings-nav-btn.active::before {
  content: "";
  position: absolute;
  left: 0;
  top: 8px;
  bottom: 8px;
  width: 3px;
  border-radius: 999px;
  background: var(--accent);
}
.doc-header {
  border-bottom: none;
}
.doc-title:focus {
  outline: none;
  box-shadow: inset 0 -2px 0 var(--accent);
}
.statusbar {
  border-top: none;
  background: transparent;
}
.modal-backdrop {
  backdrop-filter: blur(4px);
}
.dropdown-menu,
.hamburger-dropdown,
.modal-panel,
.confirm-panel,
.toast,
.slash-menu,
.find-bar,
.palette-panel {
  background: color-mix(in srgb, var(--bg-elevated) 94%, transparent);
  backdrop-filter: blur(20px);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-lg);
  border-radius: var(--radius-lg);
}
.palette-input {
  border-bottom: 1px solid var(--border);
}
.slash-item.active,
.palette-item.active {
  background: var(--accent-soft);
  color: var(--text-primary);
}
.find-toggle-btn[aria-pressed="true"] {
  background: var(--accent-soft);
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
  color: var(--accent);
}
::highlight(graphite-find) {
  background-color: color-mix(in srgb, var(--warning, #fbbf24) 34%, transparent);
}
::highlight(graphite-find-active) {
  background-color: var(--accent);
  color: var(--text-on-accent);
}
.menu-item {
  border-radius: var(--radius-sm);
}
.menu-item:hover {
  background: var(--bg-hover);
}
.badge {
  border: 1px solid var(--border);
}
.theme-card,
.font-item,
.icon-pack-card {
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.theme-card:hover,
.icon-pack-card:hover {
  border-color: var(--border-strong);
  background: var(--bg-hover);
}
.theme-card.active,
.icon-pack-card.active {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
  background: var(--accent-soft);
}
.fm-card {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: none;
}
.fm-chip {
  border: 1px solid color-mix(in srgb, var(--accent) 28%, transparent);
  border-radius: 999px;
  background: var(--accent-soft);
}
.md-block {
  border: 1px solid transparent;
}
.md-block.editing {
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
}
.md-block.block-selected {
  background: var(--accent-soft) !important;
  border-color: color-mix(in srgb, var(--accent) 45%, transparent) !important;
}
.marquee-box {
  border: 1px solid var(--accent);
  background: var(--accent-soft);
  border-radius: 4px;
}
table.obsidian-table {
  border: 1px solid var(--border) !important;
  border-radius: var(--radius);
}
.obsidian-table th[data-c] {
  border-bottom: 1px solid var(--border-strong) !important;
}
.kbd, kbd {
  border: 1px solid var(--border);
  border-bottom-width: 2px;
  border-radius: 4px;
  background: var(--bg-input);
  font-family: var(--font-mono);
}
.markdown-body h1, .markdown-body h2, .markdown-body h3 {
  font-family: "Segoe UI Variable Display", "Segoe UI", var(--font-ui);
  letter-spacing: -.015em;
}
.markdown-body h1 {
  border-bottom: 1px solid var(--border);
  padding-bottom: .3em;
}
.markdown-body blockquote {
  border-left: 3px solid var(--accent);
  background: var(--accent-soft);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}
.markdown-body pre, .markdown-body .mermaid-block {
  border: 1px solid var(--code-border);
  border-radius: var(--radius);
}
.markdown-body hr {
  border: none;
  border-top: 1px solid var(--border);
}
.markdown-body .wikilink {
  text-decoration: none;
  color: var(--accent);
  border-bottom: 1px solid color-mix(in srgb, var(--accent) 55%, transparent);
}
.markdown-body .wikilink.unresolved {
  opacity: .8;
  border-bottom-style: dashed;
}
.markdown-body img {
  border-radius: var(--radius);
  border: 1px solid var(--border);
  box-shadow: var(--shadow);
}
`;

const FLUENT_DARK_TOKENS: Record<string, string> = {
  ...FLUENT_SHARED,
  "--bg-app": "#202020",
  "--bg-panel": "#202020",
  "--bg-elevated": "#2c2c2c",
  "--bg-editor": "#272727",
  "--bg-hover": "#353535",
  "--bg-active": "#3d3d3d",
  "--bg-input": "#1d1d1d",
  "--text-primary": "#f3f3f3",
  "--text-secondary": "#cfcfcf",
  "--text-muted": "#9a9a9a",
  "--text-on-accent": "#09131c",
  "--border": "#3c3c3c",
  "--border-strong": "#5a5a5a",
  "--accent": "#60cdff",
  "--accent-hover": "#7dd3fc",
  "--accent-soft": "rgba(96,205,255,.14)",
  "--danger": "#f87171",
  "--warning": "#fbbf24",
  "--success": "#4ade80",
  "--shadow-sm": "0 1px 3px rgba(0,0,0,.32)",
  "--shadow": "0 4px 14px rgba(0,0,0,.36)",
  "--shadow-lg": "0 16px 42px rgba(0,0,0,.52)",
  "--code-bg": "#1b1b1b",
  "--code-border": "#383838",
  "--hl-keyword": "#93c5fd",
  "--hl-string": "#86efac",
  "--hl-number": "#fdba74",
  "--hl-comment": "#8a8f98",
  "--hl-function": "#67e8f9",
  "--hl-title": "#fde047",
};

const FLUENT_LIGHT_TOKENS: Record<string, string> = {
  ...FLUENT_SHARED,
  "--bg-app": "#f3f3f3",
  "--bg-panel": "#f3f3f3",
  "--bg-elevated": "#ffffff",
  "--bg-editor": "#ffffff",
  "--bg-hover": "#ebebeb",
  "--bg-active": "#e2e6ec",
  "--bg-input": "#f7f7f7",
  "--text-primary": "#1a1a1a",
  "--text-secondary": "#4f4f4f",
  "--text-muted": "#737373",
  "--text-on-accent": "#ffffff",
  "--border": "#e0e0e0",
  "--border-strong": "#c2c2c2",
  "--accent": "#0067c0",
  "--accent-hover": "#005a9e",
  "--accent-soft": "rgba(0,103,192,.1)",
  "--danger": "#c42b1c",
  "--warning": "#9d5d00",
  "--success": "#0f7b0f",
  "--shadow-sm": "0 1px 2px rgba(0,0,0,.06)",
  "--shadow": "0 4px 14px rgba(0,0,0,.08)",
  "--shadow-lg": "0 16px 40px rgba(0,0,0,.14)",
  "--code-bg": "#f6f6f6",
  "--code-border": "#e0e0e0",
  "--hl-keyword": "#0050a3",
  "--hl-string": "#0b6b2f",
  "--hl-number": "#9a3412",
  "--hl-comment": "#6e7781",
  "--hl-function": "#0e7490",
  "--hl-title": "#713f12",
};

const BUILTIN_THEMES: BuiltinTheme[] = [
  {
    id: "graphite",
    name: "Graphite",
    description: "Monocromático e tátil: papel cru no claro, grafite escuro no escuro, bordas limpas e sombra seca.",
    modes: ["dark", "light"],
    defaultMode: "dark",
    defaultIconPack: "sketch",
    swatch: ["#141414", "#242424", "#7A7A7A", "#F3F3F1"],
    tokens: { dark: GRAPHITE_DARK_TOKENS, light: GRAPHITE_LIGHT_TOKENS },
    customCss: GRAPHITE_CSS,
  },
  {
    id: "fluent",
    name: "Fluent",
    description: "Visual limpo inspirado no Windows 11, com superfícies Mica suaves e acento azul.",
    modes: ["dark", "light"],
    defaultMode: "dark",
    defaultIconPack: "fluent",
    swatch: ["#60cdff", "#ffffff", "#202020", "#0067c0"],
    tokens: { dark: FLUENT_DARK_TOKENS, light: FLUENT_LIGHT_TOKENS },
    customCss: FLUENT_CSS,
  },
];

function tokensToCss(tokens: Record<string, string>): string {
  return Object.entries(tokens)
    .map(([key, value]) => `  ${key}: ${value};`)
    .join("\n");
}

function buildThemeCss(theme: BuiltinTheme): string {
  const parts: string[] = [];
  for (const mode of theme.modes) {
    parts.push(`[data-theme="${theme.id}"][data-mode="${mode}"] {\n${tokensToCss(theme.tokens[mode])}\n}`);
  }
  const scoped = theme.customCss
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      if (line.startsWith("@") || line.startsWith("}") || line.startsWith("/*")) return line;
      const brace = line.indexOf("{");
      if (brace < 0) return line;
      const selectors = line
        .slice(0, brace)
        .split(",")
        .map((sel) => sel.trim())
        .filter(Boolean)
        .map((sel) => (sel.startsWith(":root") ? sel : `[data-theme="${theme.id}"] ${sel}`))
        .join(", ");
      return `${selectors} ${line.slice(brace)}`;
    })
    .join("\n");
  parts.push(scoped);
  return parts.join("\n\n");
}

export const builtinThemes: ThemeInfo[] = BUILTIN_THEMES.map((theme) => ({
  id: theme.id,
  name: theme.name,
  version: "1.0.0",
  description: theme.description,
  builtin: true,
  modes: theme.modes,
  defaultMode: theme.defaultMode,
  defaultIconPack: theme.defaultIconPack,
  swatch: theme.swatch,
  css: buildThemeCss(theme),
}));

const UI_FONT_STACKS: Record<string, string> = {
  "": "",
  inter: '"Inter", "Segoe UI", system-ui, sans-serif',
  kalam: '"Kalam", "Segoe Print", "Comic Sans MS", cursive',
  "segoe-ui": '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
  system: 'system-ui, -apple-system, "Segoe UI", sans-serif',
};

const MONO_FONT_STACKS: Record<string, string> = {
  "": '"JetBrains Mono", "Cascadia Code", Consolas, monospace',
  "jetbrains-mono": '"JetBrains Mono", "Cascadia Code", Consolas, monospace',
  "cascadia-code": '"Cascadia Code", "JetBrains Mono", Consolas, monospace',
  consolas: 'Consolas, "Courier New", monospace',
};

export function builtinUiFontStack(id: string): string | null {
  return Object.prototype.hasOwnProperty.call(UI_FONT_STACKS, id) ? UI_FONT_STACKS[id] : null;
}

export function builtinMonoFontStack(id: string): string | null {
  return Object.prototype.hasOwnProperty.call(MONO_FONT_STACKS, id) ? MONO_FONT_STACKS[id] : null;
}

export const DEFAULT_FALLBACK_UI = '"Inter", "Segoe UI", system-ui, sans-serif';
export const DEFAULT_FALLBACK_MONO = '"JetBrains Mono", "Cascadia Code", Consolas, monospace';

export const LIGATURE_SAMPLE = "->  =>  !=  ===  <=  >=  ::  /* */";

export interface BuiltinFontOption {
  id: string;
  name: string;
  kind: "ui" | "mono" | "both";
  hint: string;
  description: string;
  stack: string;
}

export const BUILTIN_FONTS: BuiltinFontOption[] = [
  { id: "", name: "Padrão do tema", kind: "ui", hint: "tema", description: "Usa a fonte definida pelo tema ativo.", stack: "" },
  { id: "inter", name: "Inter", kind: "ui", hint: "sans", description: "Sem serifa limpa e legível.", stack: UI_FONT_STACKS.inter },
  { id: "segoe-ui", name: "Segoe UI", kind: "ui", hint: "nativa", description: "Fonte nativa do Windows 11.", stack: UI_FONT_STACKS["segoe-ui"] },
  { id: "kalam", name: "Kalam", kind: "ui", hint: "manuscrita", description: "Manuscrita casual.", stack: UI_FONT_STACKS.kalam },
  { id: "system", name: "Sistema", kind: "ui", hint: "OS", description: "Fonte padrão do sistema operacional.", stack: UI_FONT_STACKS.system },
  { id: "jetbrains-mono", name: "JetBrains Mono", kind: "mono", hint: "ligaduras", description: "Monoespaçada com suporte a ligaduras.", stack: MONO_FONT_STACKS["jetbrains-mono"] },
  { id: "cascadia-code", name: "Cascadia Code", kind: "mono", hint: "ligaduras", description: "Monoespaçada da Microsoft com ligaduras.", stack: MONO_FONT_STACKS["cascadia-code"] },
  { id: "consolas", name: "Consolas", kind: "mono", hint: "clássica", description: "Monoespaçada clássica do Windows.", stack: MONO_FONT_STACKS.consolas },
];

export interface AccentPreset {
  id: string;
  name: string;
  hex: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { id: "default", name: "Padrão do tema", hex: "" },
  { id: "graphite-light", name: "Grafite Claro", hex: "#e6e6e6" },
  { id: "graphite-dark", name: "Grafite Escuro", hex: "#1c1c1c" },
  { id: "fluent-blue", name: "Azul Fluent", hex: "#60cdff" },
  { id: "cobalt", name: "Azul Cobalto", hex: "#2563eb" },
  { id: "violet", name: "Violeta", hex: "#a855f7" },
  { id: "emerald", name: "Esmeralda", hex: "#10b981" },
  { id: "teal", name: "Turquesa", hex: "#14b8a6" },
  { id: "amber", name: "Âmbar", hex: "#f59e0b" },
  { id: "orange", name: "Laranja", hex: "#f97316" },
  { id: "rose", name: "Rosa", hex: "#f43f5e" },
];

export function customFontStack(familyName: string, fallback: string): string {
  const safe = familyName.replace(/"/g, "");
  return `"${safe}", ${fallback}`;
}
