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
  "--font-ui": '"Inter", "Segoe UI", system-ui, sans-serif',
  "--font-hand": '"Inter", "Segoe UI", system-ui, sans-serif',
};

const GRAPHITE_CSS = `
.app-shell {
  background-color: var(--bg-panel);
  background-image: none;
}
.sidebar {
  border-right: none;
  box-shadow: none;
}
.sidebar-switcher {
  border: 2px solid var(--border-strong);
  background: var(--bg-elevated);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-sm);
}
.switcher-btn.active {
  background: var(--text-primary);
  color: var(--bg-panel);
  border: 1.5px solid var(--border-strong);
  box-shadow: none;
}
.list-item {
  border: 1.5px solid transparent;
  border-radius: var(--radius-sm);
}
.list-item:hover {
  background: var(--bg-hover);
  border-color: var(--border-strong);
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
.headerbar .icon-btn {
  border: 1.5px solid transparent;
  background: transparent;
  box-shadow: none;
}
.headerbar .icon-btn:hover {
  background: var(--bg-hover);
  border-color: var(--border-strong);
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
  border-color: var(--accent);
}
.btn-primary:hover {
  background: var(--accent-hover);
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
  border-color: var(--border-strong);
  background: var(--bg-active);
  box-shadow: var(--shadow-sm);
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
  border-left: 3px solid var(--border-strong);
  background: var(--bg-elevated);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  padding: .5em 1em;
}
.markdown-body pre,
.markdown-body table,
.markdown-body .md-table,
.markdown-body .mermaid-block {
  border: 2px solid var(--border-strong);
  border-radius: var(--radius-sm);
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
  color: var(--text-primary);
  text-decoration: none;
  border-bottom: 1.5px solid var(--border-strong);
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
  "--bg-app": "#161616",
  "--bg-panel": "#161616",
  "--bg-elevated": "#262626",
  "--bg-editor": "#1F1F1F",
  "--bg-hover": "#2C2C2C",
  "--bg-active": "#343434",
  "--bg-input": "#141414",
  "--text-primary": "#ECECEC",
  "--text-secondary": "#B2B2B2",
  "--text-muted": "#7C7C7C",
  "--text-on-accent": "#141414",
  "--border": "#383838",
  "--border-strong": "#C8C8C8",
  "--accent": "#E6E6E6",
  "--accent-hover": "#FFFFFF",
  "--accent-soft": "rgba(255,255,255,.08)",
  "--danger": "#D0D0D0",
  "--warning": "#B8B8B8",
  "--success": "#DCDCDC",
  "--brutal-shadow": "#000000",
  "--shadow-sm": "2px 2px 0 var(--brutal-shadow)",
  "--shadow": "4px 4px 0 var(--brutal-shadow)",
  "--shadow-lg": "6px 6px 0 var(--brutal-shadow)",
  "--paper-line": "rgba(255,255,255,.03)",
  "--paper-dot": "rgba(255,255,255,.04)",
  "--code-bg": "#181818",
  "--code-border": "#383838",
  "--hl-keyword": "#FFFFFF",
  "--hl-string": "#CFCFCF",
  "--hl-number": "#E0E0E0",
  "--hl-comment": "#767676",
  "--hl-function": "#E8E8E8",
  "--hl-title": "#F2F2F2",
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
  "--danger": "#3A3A3A",
  "--warning": "#525252",
  "--success": "#1C1C1C",
  "--brutal-shadow": "#141414",
  "--shadow-sm": "2px 2px 0 var(--brutal-shadow)",
  "--shadow": "4px 4px 0 var(--brutal-shadow)",
  "--shadow-lg": "6px 6px 0 var(--brutal-shadow)",
  "--paper-line": "rgba(28,28,28,.03)",
  "--paper-dot": "rgba(28,28,28,.04)",
  "--code-bg": "#F0F0EC",
  "--code-border": "#CFCFC9",
  "--hl-keyword": "#111111",
  "--hl-string": "#4A4A4A",
  "--hl-number": "#2E2E2E",
  "--hl-comment": "#888888",
  "--hl-function": "#1F1F1F",
  "--hl-title": "#111111",
};

const FLUENT_SHARED: Record<string, string> = {
  "--radius": "8px",
  "--radius-sm": "5px",
  "--radius-lg": "12px",
  "--font-ui": '"Segoe UI Variable Text", "Segoe UI", "Inter", sans-serif',
};

const FLUENT_CSS = `
.app-shell {
  background-color: var(--bg-app);
  background-image: radial-gradient(1100px 560px at 8% -10%, var(--accent-soft), transparent 62%), radial-gradient(900px 500px at 108% 112%, var(--accent-soft), transparent 58%);
}
.brand-word { font-family: "Segoe UI Variable Display", "Segoe UI", var(--font-ui); font-weight: 600; letter-spacing: -.02em; }
.topbar { background: color-mix(in srgb, var(--bg-panel) 86%, transparent); backdrop-filter: blur(18px); }
.icon-btn, .btn { border: 1px solid var(--border); box-shadow: none; }
.icon-btn:hover, .btn:hover { background: var(--bg-hover); }
.btn { background: var(--bg-elevated); }
.btn-primary { background: var(--accent); color: var(--text-on-accent); border-color: transparent; }
.btn-primary:hover { background: var(--accent-hover); }
.btn-danger { background: var(--danger); color: #fff; border-color: transparent; }
.btn-ghost { background: transparent; border-color: transparent; }
.btn-ghost:hover { background: var(--bg-hover); }
.view-switch { background: var(--bg-input); border: 1px solid var(--border); padding: 2px; }
.view-btn { border: 1px solid transparent; background: transparent; }
.view-btn:hover { background: var(--bg-hover); }
.view-btn.active { background: var(--bg-elevated); border-color: var(--border); box-shadow: var(--shadow-sm); }
.headerbar .icon-btn {
  border: none;
  box-shadow: none;
  background: transparent;
}
.headerbar .icon-btn:hover {
  background: var(--bg-hover);
}
.sidebar { border-right: none; }
.sidebar-tabs { border-bottom: 1px solid var(--border); }
.sidebar-tab { border: 1px solid transparent; border-radius: var(--radius-sm); }
.sidebar-tab:hover { background: var(--bg-hover); }
.sidebar-tab.active { background: var(--accent-soft); color: var(--accent); border-color: transparent; }
.list-item { border: 1px solid transparent; border-radius: var(--radius-sm); }
.list-item:hover { background: var(--bg-hover); }
.list-item.active { background: var(--accent-soft); border-color: color-mix(in srgb, var(--accent) 35%, transparent); color: var(--accent); }
.doc-header { border-bottom: none; }
.doc-title:focus { outline: none; box-shadow: inset 0 -2px 0 var(--accent); }
.statusbar { border-top: none; background: transparent; }
.dropdown-menu, .modal-panel, .confirm-panel, .toast { background: var(--bg-elevated); border: 1px solid var(--border); box-shadow: var(--shadow-lg); border-radius: var(--radius-lg); }
.menu-item { border-radius: var(--radius-sm); }
.menu-item:hover { background: var(--bg-hover); }
.badge { border: 1px solid var(--border); }
.theme-card, .font-item, .icon-pack-card { background: var(--bg-elevated); border: 1px solid var(--border); border-radius: var(--radius); }
.theme-card:hover, .icon-pack-card:hover { border-color: var(--border-strong); background: var(--bg-hover); }
.theme-card.active, .icon-pack-card.active { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft); background: var(--accent-soft); }
.theme-swatch { border-radius: 50%; border: 1px solid var(--border); }
.kbd, kbd { border: 1px solid var(--border); border-bottom-width: 2px; border-radius: 4px; background: var(--bg-input); font-family: var(--font-mono); }
.empty-doc-mark { border: 1px solid var(--border); border-radius: 22px; box-shadow: var(--shadow); background: linear-gradient(145deg, var(--bg-elevated), var(--bg-hover)); }
.markdown-body h1, .markdown-body h2, .markdown-body h3 { font-family: "Segoe UI Variable Display", "Segoe UI", var(--font-ui); letter-spacing: -.015em; }
.markdown-body h1 { border-bottom: 1px solid var(--border); padding-bottom: .3em; }
.markdown-body blockquote { border-left: 3px solid var(--accent); background: var(--accent-soft); border-radius: 0 var(--radius-sm) var(--radius-sm) 0; }
.markdown-body pre, .markdown-body .mermaid-block { border: 1px solid var(--code-border); border-radius: var(--radius); }
.markdown-body table { border-collapse: collapse; }
.markdown-body th, .markdown-body td { border-color: var(--border); }
.markdown-body th { background: var(--bg-hover); }
.markdown-body hr { border: none; border-top: 1px solid var(--border); }
.markdown-body .wikilink { text-decoration: none; color: var(--accent); border-bottom: 1px solid color-mix(in srgb, var(--accent) 55%, transparent); }
.markdown-body .wikilink.unresolved { opacity: .8; border-bottom-style: dashed; }
.markdown-body img { border-radius: var(--radius); border: 1px solid var(--border); box-shadow: var(--shadow); }
.markdown-body .image-missing { border: 1px dashed var(--border-strong); border-radius: var(--radius); }
.source-editor { background-color: var(--bg-editor); }
`;

const FLUENT_DARK_TOKENS: Record<string, string> = {
  ...FLUENT_SHARED,
  "--bg-app": "#1b1b1f",
  "--bg-panel": "#242429",
  "--bg-elevated": "#2d2d33",
  "--bg-editor": "#202024",
  "--bg-hover": "#35353c",
  "--bg-active": "#3f3f48",
  "--bg-input": "#1a1a1e",
  "--text-primary": "#f3f3f5",
  "--text-secondary": "#c9c9d1",
  "--text-muted": "#9494a0",
  "--text-on-accent": "#ffffff",
  "--border": "#3a3a42",
  "--border-strong": "#5a5a66",
  "--accent": "#60a5fa",
  "--accent-hover": "#7db7fb",
  "--accent-soft": "rgba(96,165,250,.16)",
  "--danger": "#f87171",
  "--warning": "#fbbf24",
  "--success": "#4ade80",
  "--shadow-sm": "0 1px 2px rgba(0,0,0,.3)",
  "--shadow": "0 4px 14px rgba(0,0,0,.35)",
  "--shadow-lg": "0 18px 48px rgba(0,0,0,.5)",
  "--paper-line": "transparent",
  "--paper-dot": "transparent",
  "--font-hand": '"Segoe UI Variable Display", "Segoe UI", "Inter", sans-serif',
  "--code-bg": "#17171a",
  "--code-border": "#33333b",
  "--hl-keyword": "#c586c0",
  "--hl-string": "#ce9178",
  "--hl-number": "#b5cea8",
  "--hl-comment": "#6a9955",
  "--hl-function": "#dcdcaa",
  "--hl-title": "#569cd6",
};

const FLUENT_LIGHT_TOKENS: Record<string, string> = {
  ...FLUENT_SHARED,
  "--bg-app": "#f3f3f3",
  "--bg-panel": "#f9f9fb",
  "--bg-elevated": "#ffffff",
  "--bg-editor": "#ffffff",
  "--bg-hover": "#ececf1",
  "--bg-active": "#e2e2ea",
  "--bg-input": "#ffffff",
  "--text-primary": "#1b1b1f",
  "--text-secondary": "#45454f",
  "--text-muted": "#70707c",
  "--text-on-accent": "#ffffff",
  "--border": "#dedee6",
  "--border-strong": "#a6a6b4",
  "--accent": "#0f6cbd",
  "--accent-hover": "#115ea3",
  "--accent-soft": "rgba(15,108,189,.12)",
  "--danger": "#c42b1c",
  "--warning": "#9d5d00",
  "--success": "#0f7b0f",
  "--shadow-sm": "0 1px 2px rgba(0,0,0,.08)",
  "--shadow": "0 4px 14px rgba(0,0,0,.1)",
  "--shadow-lg": "0 18px 48px rgba(0,0,0,.18)",
  "--paper-line": "transparent",
  "--paper-dot": "transparent",
  "--font-hand": '"Segoe UI Variable Display", "Segoe UI", "Inter", sans-serif',
  "--code-bg": "#f6f8fa",
  "--code-border": "#d8dee4",
  "--hl-keyword": "#cf222e",
  "--hl-string": "#0a3069",
  "--hl-number": "#0550ae",
  "--hl-comment": "#6e7781",
  "--hl-function": "#8250df",
  "--hl-title": "#953800",
};

const BUILTIN_THEMES: BuiltinTheme[] = [
  {
    id: "graphite",
    name: "Graphite",
    description: "Monocromático e tátil: papel cru no claro, grafite escuro no escuro, bordas limpas e sombra seca.",
    modes: ["dark", "light"],
    defaultMode: "dark",
    defaultIconPack: "sketch",
    swatch: ["#161616", "#262626", "#9E9E9E", "#F3F3F1"],
    tokens: { dark: GRAPHITE_DARK_TOKENS, light: GRAPHITE_LIGHT_TOKENS },
    customCss: GRAPHITE_CSS,
  },
  {
    id: "fluent",
    name: "Fluent",
    description: "Visual limpo inspirado no Windows 11, com superfícies suaves e acento azul.",
    modes: ["dark", "light"],
    defaultMode: "dark",
    defaultIconPack: "fluent",
    swatch: ["#60a5fa", "#2d2d33", "#f3f3f5", "#0f6cbd"],
    tokens: { dark: FLUENT_DARK_TOKENS, light: FLUENT_LIGHT_TOKENS },
    customCss: FLUENT_CSS,
  },
];

function buildThemeCss(
  id: string,
  modes: string[],
  tokens: Record<string, Record<string, string>>,
  customCss: string,
): string {
  let out = "";
  for (const mode of modes) {
    const bag = tokens[mode];
    if (!bag) continue;
    const keys = Object.keys(bag).sort();
    out += `[data-theme="${id}"][data-mode="${mode}"]{`;
    for (const key of keys) out += `${key}:${bag[key]};`;
    out += "}\n";
  }
  if (customCss.trim()) {
    out += `@scope ([data-theme="${id}"]) {\n${customCss}\n}\n`;
  }
  return out;
}

export function builtinThemes(): ThemeInfo[] {
  return BUILTIN_THEMES.map((t) => ({
    id: t.id,
    name: t.name,
    version: "1.0.0",
    description: t.description,
    builtin: true,
    modes: [...t.modes],
    defaultMode: t.defaultMode,
    defaultIconPack: t.defaultIconPack,
    css: buildThemeCss(t.id, t.modes, t.tokens, t.customCss),
    swatch: [...t.swatch],
  }));
}

export interface BuiltinFont {
  id: string;
  name: string;
  hint: string;
  kind: "ui" | "mono" | "both";
}

export const BUILTIN_FONTS: BuiltinFont[] = [
  { id: "kalam", name: "Kalam", hint: "Manuscrita (UI)", kind: "ui" },
  { id: "inter", name: "Inter", hint: "Sem serifa (UI)", kind: "ui" },
  { id: "jetbrains-mono", name: "JetBrains Mono", hint: "Monoespaçada com ligaduras", kind: "mono" },
];

export function builtinUiFontStack(choice: string): string | null {
  switch (choice) {
    case "kalam":
      return '"Kalam", "Segoe Print", "Comic Sans MS", cursive';
    case "inter":
      return '"Inter", "Segoe UI", sans-serif';
    default:
      return null;
  }
}

export function builtinMonoFontStack(choice: string): string | null {
  if (choice === "jetbrains-mono") {
    return '"JetBrains Mono", "Cascadia Code", Consolas, monospace';
  }
  return null;
}

export function customFontStack(fontId: string, fallback: string): string {
  return `"Graphite Custom ${fontId}", ${fallback}`;
}

export const DEFAULT_FALLBACK_UI = '"Inter", "Segoe UI", sans-serif';
export const DEFAULT_FALLBACK_MONO = '"JetBrains Mono", "Cascadia Code", Consolas, monospace';

/** Sample characters used to preview fonts and ligatures in Settings. */
export const LIGATURE_SAMPLE = "const fn = (a, b) => a != b ? a?.value : a === b;\n/* -> ==> <= >= != === !== */";
