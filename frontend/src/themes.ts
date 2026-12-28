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
  "--radius": "10px",
  "--radius-sm": "6px",
  "--radius-lg": "16px",
  "--font-ui": '"Kalam", "Segoe Print", "Comic Sans MS", cursive',
};

const GRAPHITE_CSS = `
.app-shell {
  background-color: var(--bg-app);
  background-image: radial-gradient(var(--paper-dot) 1px, transparent 1.2px);
  background-size: 22px 22px;
}
.topbar { background-image: linear-gradient(180deg, rgba(255,255,255,.035), transparent); }
.brand-word, .doc-title, .modal-title, .settings-title, .empty-doc-title, .panel-heading, .menu-heading {
  font-family: var(--font-hand, var(--font-ui));
  letter-spacing: .015em;
}
.brand-word { font-size: 1.55rem; font-weight: 700; transform: rotate(-1.4deg); display: inline-block; }
.tab-title, .doc-label, .btn, .sidebar-tab, .view-btn, .status-item, .list-item-title, .menu-item, .field-label, .doc-subtitle {
  font-family: var(--font-hand, var(--font-ui));
}
.btn, .icon-btn, .tab, .sidebar-tab, .view-switch, .view-btn, .theme-card, .dropdown-menu, .modal-panel, .toast, .confirm-panel, .select, .font-item, .icon-pack-card, .settings-nav-btn {
  border-radius: 255px 14px 225px 14px / 14px 225px 14px 255px;
}
.btn, .icon-btn, .theme-card, .font-item, .icon-pack-card, .tab.active {
  border: 1.6px solid var(--border-strong);
  box-shadow: var(--shadow-sm);
}
.icon-btn { background: var(--bg-elevated); }
.btn { background: var(--bg-elevated); }
.icon-btn:hover, .btn:hover, .tab.active:hover, .font-item:hover, .icon-pack-card:hover {
  transform: translate(-1px, -1px) rotate(-.35deg);
  box-shadow: var(--shadow);
}
.icon-btn:active, .btn:active { transform: translate(1px, 1px) rotate(.3deg); box-shadow: none; }
.btn-primary { background: var(--accent); color: var(--text-on-accent); border-color: color-mix(in srgb, var(--accent) 55%, #000); }
.btn-primary:hover { background: var(--accent-hover); }
.btn-danger { background: var(--danger); color: #fff8f0; border-color: color-mix(in srgb, var(--danger) 55%, #000); }
.btn-ghost { background: transparent; border-color: transparent; box-shadow: none; }
.btn-ghost:hover { background: var(--bg-hover); border-color: var(--border-strong); box-shadow: var(--shadow-sm); }
.view-switch { border: 1.6px solid var(--border-strong); background: var(--bg-input); padding: 2px; gap: 2px; }
.view-btn { border: 1.4px solid transparent; box-shadow: none; background: transparent; }
.view-btn.active { background: var(--bg-elevated); border-color: var(--border-strong); box-shadow: var(--shadow-sm); transform: rotate(-.7deg); }
.headerbar .icon-btn {
  border: none;
  box-shadow: none;
  background: transparent;
}
.headerbar .icon-btn:hover {
  background: var(--bg-hover);
  transform: none;
  box-shadow: none;
}
.sidebar { border-right: none; box-shadow: none; }
.sidebar-switcher {
  border: 1.6px solid var(--border-strong);
  background: var(--bg-elevated);
  border-radius: 12px 8px 13px 9px / 8px 12px 9px 13px;
}
.switcher-btn.active {
  background: var(--bg-app);
  border: 1.4px solid var(--border-strong);
  box-shadow: var(--shadow-sm);
}
.main-pane {
  border: 1.6px solid var(--border-strong);
  border-radius: 16px 12px 18px 12px / 12px 18px 12px 16px;
}
.sidebar-tabs { border-bottom: 1.5px dashed var(--border-strong); }
.sidebar-tab { border: 1.5px solid transparent; background: transparent; }
.sidebar-tab:hover { background: var(--bg-hover); }
.sidebar-tab.active { background: var(--bg-elevated); border-color: var(--border-strong); box-shadow: var(--shadow-sm); transform: rotate(-.8deg); }
.list-item { border: 1.5px solid transparent; border-radius: 12px 8px 13px 9px / 8px 12px 9px 13px; }
.list-item:hover { background: var(--bg-hover); border-color: var(--border); border-style: dashed; }
.list-item.active { background: var(--bg-elevated); border-color: var(--border-strong); box-shadow: var(--shadow-sm); transform: rotate(-.25deg); }
.doc-header { border-bottom: none; }
.doc-title:focus { outline: none; border-bottom: 2px dashed var(--accent); }
.doc-subtitle { font-size: .82rem; }
.statusbar { border-top: none; background: transparent; }
.dropdown-menu, .modal-panel, .confirm-panel, .toast { border: 1.7px solid var(--border-strong); box-shadow: var(--shadow-lg); }
.modal-panel { border-radius: 18px 13px 20px 12px / 13px 19px 12px 18px; }
.menu-item { border-radius: 10px 7px 11px 8px / 8px 10px 7px 11px; }
.menu-item:hover { background: var(--bg-hover); transform: translateX(2px); }
.badge { border: 1.4px solid var(--border-strong); border-radius: 50% 44% 54% 46%; box-shadow: 1px 1px 0 var(--shadow-sm); }
.theme-card { background: var(--bg-elevated); }
.theme-card:hover { transform: translate(-1px, -1px) rotate(-.4deg); box-shadow: var(--shadow); }
.theme-card.active { border-color: var(--accent); box-shadow: var(--shadow), 0 0 0 2px var(--accent-soft); }
.theme-swatch { border: 1.5px solid var(--border-strong); border-radius: 8px 5px 9px 6px / 6px 8px 5px 9px; }
.kbd, kbd { border: 1.4px solid var(--border-strong); border-bottom-width: 2.4px; border-radius: 6px 7px 5px 8px; background: var(--bg-elevated); font-family: var(--font-mono); }
.empty-doc-mark { border: 2px solid var(--border-strong); border-radius: 46% 54% 48% 52% / 52% 46% 54% 48%; box-shadow: var(--shadow); background: var(--bg-elevated); transform: rotate(-2deg); }
.markdown-body { font-family: var(--font-ui); }
.markdown-body h1, .markdown-body h2, .markdown-body h3, .markdown-body h4, .markdown-body h5, .markdown-body h6 {
  font-family: var(--font-hand, var(--font-ui)); letter-spacing: .01em;
}
.markdown-body h1 { border-bottom: 2.5px dashed var(--border-strong); padding-bottom: .3em; }
.markdown-body h2 { border-bottom: 1.6px dashed var(--border); padding-bottom: .25em; }
.markdown-body blockquote {
  border-left: 3.5px solid var(--accent); background: var(--accent-soft);
  border-radius: 4px 14px 12px 4px / 14px 4px 14px 4px; padding: .5em 1em; transform: rotate(-.2deg);
}
.markdown-body pre, .markdown-body table, .markdown-body .mermaid-block {
  border: 1.6px solid var(--border-strong); box-shadow: var(--shadow-sm);
  border-radius: 12px 8px 13px 9px / 9px 12px 8px 13px;
}
.markdown-body table { background: var(--bg-elevated); border-collapse: separate; border-spacing: 0; overflow: hidden; display: table; }
.markdown-body th { background: var(--bg-hover); font-family: var(--font-hand, var(--font-ui)); }
.markdown-body th, .markdown-body td { border-color: var(--border); }
.markdown-body tr:nth-child(even) td { background: color-mix(in srgb, var(--bg-hover) 35%, transparent); }
.markdown-body hr { border: none; height: 2px; background: repeating-linear-gradient(90deg, var(--border-strong) 0 9px, transparent 9px 15px); margin: 2em 0; }
.markdown-body .wikilink { text-decoration: none; border-bottom: 1.7px dashed var(--accent); color: var(--accent); }
.markdown-body .wikilink.unresolved { opacity: .82; border-bottom-style: dotted; }
.markdown-body img { border: 1.5px solid var(--border-strong); border-radius: 8px 5px 9px 6px / 6px 8px 5px 9px; box-shadow: var(--shadow-sm); padding: 3px; background: var(--bg-elevated); }
.markdown-body code { border-radius: 5px 7px 4px 6px; }
.markdown-body pre { border-radius: 12px 8px 13px 9px / 9px 12px 8px 13px; }
.markdown-body .task-checkbox { accent-color: var(--accent); }
.markdown-body .image-missing { border: 1.5px dashed var(--border-strong); border-radius: 8px 12px 9px 11px; }
.toast { background: var(--bg-elevated); }
.source-editor { background-color: var(--bg-editor); background-image: linear-gradient(90deg, transparent 0, transparent 3.2rem, var(--border) 3.2rem, var(--border) 3.3rem, transparent 3.3rem); }
`;

const GRAPHITE_DARK_TOKENS: Record<string, string> = {
  ...GRAPHITE_SHARED,
  "--bg-app": "#151618",
  "--bg-panel": "#1c1e21",
  "--bg-elevated": "#24262a",
  "--bg-editor": "#191b1e",
  "--bg-hover": "#2a2d32",
  "--bg-active": "#34383f",
  "--bg-input": "#121315",
  "--text-primary": "#f1eadc",
  "--text-secondary": "#c7bfb0",
  "--text-muted": "#928b7e",
  "--text-on-accent": "#1d1608",
  "--border": "#3b3e44",
  "--border-strong": "#6e685d",
  "--accent": "#e2b25a",
  "--accent-hover": "#f0c470",
  "--accent-soft": "rgba(226,178,90,.14)",
  "--danger": "#ef7d7d",
  "--warning": "#e9c46a",
  "--success": "#8fce91",
  "--shadow-sm": "1px 1px 0 rgba(0,0,0,.45)",
  "--shadow": "3px 3px 0 rgba(0,0,0,.45)",
  "--shadow-lg": "6px 6px 0 rgba(0,0,0,.5)",
  "--paper-line": "rgba(241,234,220,.045)",
  "--paper-dot": "rgba(241,234,220,.07)",
  "--font-hand": '"Kalam", "Segoe Print", "Comic Sans MS", cursive',
  "--code-bg": "#111316",
  "--code-border": "#30343a",
  "--hl-keyword": "#e6a4ff",
  "--hl-string": "#a5d6a7",
  "--hl-number": "#f0b37e",
  "--hl-comment": "#8a8f98",
  "--hl-function": "#82c4ff",
  "--hl-title": "#f3d28a",
};

const GRAPHITE_LIGHT_TOKENS: Record<string, string> = {
  ...GRAPHITE_SHARED,
  "--bg-app": "#ece4d3",
  "--bg-panel": "#f5eee0",
  "--bg-elevated": "#fffaf0",
  "--bg-editor": "#fbf6eb",
  "--bg-hover": "#e9dfcb",
  "--bg-active": "#dfd2b8",
  "--bg-input": "#fffdf7",
  "--text-primary": "#2b2925",
  "--text-secondary": "#524d45",
  "--text-muted": "#7f776a",
  "--text-on-accent": "#fffaf0",
  "--border": "#c8bca5",
  "--border-strong": "#80745f",
  "--accent": "#b05e18",
  "--accent-hover": "#944b0e",
  "--accent-soft": "rgba(176,94,24,.13)",
  "--danger": "#b3363a",
  "--warning": "#9a6a12",
  "--success": "#3c7a45",
  "--shadow-sm": "1px 1px 0 rgba(74,58,36,.2)",
  "--shadow": "3px 3px 0 rgba(74,58,36,.2)",
  "--shadow-lg": "6px 6px 0 rgba(74,58,36,.22)",
  "--paper-line": "rgba(73,55,28,.055)",
  "--paper-dot": "rgba(73,55,28,.075)",
  "--font-hand": '"Kalam", "Segoe Print", "Comic Sans MS", cursive',
  "--code-bg": "#f1e8d5",
  "--code-border": "#cdbfa4",
  "--hl-keyword": "#8a3fa0",
  "--hl-string": "#2f6b3a",
  "--hl-number": "#a14e12",
  "--hl-comment": "#8a8174",
  "--hl-function": "#1c5f9e",
  "--hl-title": "#8a5a12",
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
    name: "Graphite Sketch",
    description: "Papel e grafite: bordas desenhadas à mão, sombras deslocadas e tipografia manuscrita.",
    modes: ["dark", "light"],
    defaultMode: "dark",
    defaultIconPack: "sketch",
    swatch: ["#e2b25a", "#f1eadc", "#1c1e21", "#b05e18"],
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
