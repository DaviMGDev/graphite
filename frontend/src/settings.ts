import type { FontInfo, IconPackInfo, Settings, ThemeInfo } from "../bindings/github.com/DaviMGDev/graphite/models.js";
import { hydrateIcons, iconSvg, previewIconSvg } from "./icons.js";
import { BUILTIN_FONTS, LIGATURE_SAMPLE } from "./themes.js";
import { escapeHtml } from "./markdown.js";
import { showToast, trapTabKey } from "./overlay.js";

export interface SettingsContext {
  settings: Settings;
  themes: ThemeInfo[];
  iconPacks: IconPackInfo[];
  fonts: FontInfo[];
  appVersion: string;
  dataDir: string;
  documentsDir: string;
}

export interface SettingsHooks {
  context(): SettingsContext;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  importTheme(): Promise<void>;
  deleteTheme(id: string): Promise<void>;
  importIconPack(): Promise<void>;
  deleteIconPack(id: string): Promise<void>;
  importFont(): Promise<void>;
  deleteFont(id: string): Promise<void>;
  openExternal(url: string): Promise<void>;
}

type SectionId = "appearance" | "icons" | "typography" | "about";

const SECTIONS: Array<{ id: SectionId; label: string; icon: string }> = [
  { id: "appearance", label: "Aparência", icon: "palette" },
  { id: "icons", label: "Ícones", icon: "icons" },
  { id: "typography", label: "Tipografia", icon: "type" },
  { id: "about", label: "Sobre", icon: "info" },
];

const ICON_PREVIEW_NAMES = ["tabs", "files", "settings", "save", "open", "search", "preview", "source", "reading", "new-file", "trash", "palette"];

const REPO_URL = "https://github.com/DaviMGDev/graphite";

let backdrop: HTMLElement | null = null;
let panel: HTMLElement | null = null;
let contentEl: HTMLElement | null = null;
let modalHooks: SettingsHooks | null = null;
let activeSection: SectionId = "appearance";
let previousFocus: HTMLElement | null = null;

export function isSettingsOpen(): boolean {
  return backdrop !== null;
}

export function closeSettingsModal(): void {
  if (!backdrop) return;
  backdrop.remove();
  backdrop = null;
  panel = null;
  contentEl = null;
  modalHooks = null;
  if (previousFocus && document.contains(previousFocus)) {
    previousFocus.focus({ preventScroll: true });
  }
  previousFocus = null;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return String(error);
}

function formatBytes(size: number): string {
  if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(size / 1024))} KB`;
}

function modeLabel(mode: string): string {
  return mode === "light" ? "claro" : "escuro";
}

function currentTheme(ctx: SettingsContext): ThemeInfo {
  return ctx.themes.find((t) => t.id === ctx.settings.theme) ?? ctx.themes[0];
}

function renderAppearance(ctx: SettingsContext): string {
  const activeTheme = currentTheme(ctx);
  const activeMode = activeTheme.modes?.includes(ctx.settings.mode) ? ctx.settings.mode : activeTheme.defaultMode;
  const cards = ctx.themes
    .map((theme) => {
      const active = theme.id === activeTheme.id;
      const swatch = (theme.swatch ?? [])
        .map((color) => `<span style="background:${escapeHtml(color)}"></span>`)
        .join("");
      const modes = (theme.modes ?? [])
        .map((mode) => (mode === "light" ? "claro" : "escuro"))
        .join(" / ");
      return `<button type="button" class="theme-card ${active ? "active" : ""}" data-settings-action="select-theme" data-theme-id="${escapeHtml(theme.id)}" data-focus-key="theme-${escapeHtml(theme.id)}" aria-pressed="${active}">
        <span class="theme-card-top"><span class="theme-swatch">${swatch}</span><span class="badge">${theme.builtin ? "Interno" : "Importado"}</span></span>
        <span class="theme-card-name">${escapeHtml(theme.name)}</span>
        <span class="theme-card-desc">${escapeHtml(theme.description || "Tema personalizado.")}</span>
        <span class="theme-card-meta">v${escapeHtml(theme.version || "1.0.0")} · ${escapeHtml(modes || "escuro")}${theme.builtin ? "" : " · CSS próprio"}</span>
      </button>`;
    })
    .join("");

  const modes = activeTheme.modes ?? ["dark"];
  const bothModes = modes.includes("light") && modes.includes("dark");
  const modeSetting = ctx.settings.mode === "system" ? "system" : activeMode;
  const modeButtons = (["light", "dark", "system"] as const)
    .map((mode) => {
      const supported = mode === "system" ? bothModes : modes.includes(mode);
      const selected = modeSetting === mode;
      const icon = mode === "light" ? "sun" : mode === "dark" ? "moon" : "settings";
      const label = mode === "light" ? "Claro" : mode === "dark" ? "Escuro" : "Sistema";
      return `<button type="button" class="segmented-btn ${selected ? "active" : ""}" data-settings-action="select-mode" data-mode="${mode}" data-focus-key="mode-${mode}" aria-pressed="${selected}" ${supported ? "" : "disabled"} data-icon="${icon}"><span>${label}</span></button>`;
    })
    .join("");

  return `
    <section class="settings-section">
      <h2 class="settings-title">Tema</h2>
      <p class="settings-desc">Escolha o tema do aplicativo. Temas importados são pacotes .zip com tokens de cor, aparência e CSS opcional — o Graphite e o Fluent usam exatamente o mesmo mecanismo.</p>
      <div class="theme-grid">${cards}</div>
      <div class="settings-inline">
        <div class="field-group">
          <span class="field-label">Modo de cor${activeTheme.modes && activeTheme.modes.length === 1 ? ` (${escapeHtml(activeTheme.name)} só oferece modo ${modeLabel(modes[0])})` : ""}</span>
          <div class="segmented" role="group" aria-label="Modo de cor">${modeButtons}</div>
        </div>
        <div class="settings-actions">
          <button type="button" class="btn btn-primary" data-settings-action="import-theme" data-focus-key="import-theme" data-icon="import"><span>Importar tema (.zip)</span></button>
          ${activeTheme.builtin ? "" : `<button type="button" class="btn btn-danger" data-settings-action="delete-theme" data-theme-id="${escapeHtml(activeTheme.id)}" data-focus-key="delete-theme" data-icon="trash"><span>Remover tema importado</span></button>`}
        </div>
      </div>
      <div class="settings-inline">
        <div class="field-group">
          <span class="field-label">Salvamento automático (Auto-save)</span>
          <span class="settings-hint" style="margin:0">Salva automaticamente arquivos já existentes em disco ao editar. Rascunhos novos continuam exigindo Ctrl+S.</span>
        </div>
        <button type="button" class="btn ${ctx.settings.autoSave ? "btn-primary" : ""}" data-settings-action="toggle-auto-save" aria-pressed="${Boolean(ctx.settings.autoSave)}">
          <span>${ctx.settings.autoSave ? "Ligado" : "Desligado"}</span>
        </button>
      </div>
      <p class="settings-hint">Temas importados ficam em <code>%APPDATA%\\Graphite\\themes</code>. O CSS do pacote é limitado ao próprio tema e não pode carregar recursos remotos.</p>
      <details class="settings-details">
        <summary>Formato de um pacote de tema (.zip)</summary>
        <p>Inclua <code>theme.json</code> na raiz do zip (ou dentro de uma única pasta) e, opcionalmente, <code>theme.css</code>.</p>
        <pre>{
  "schemaVersion": 1,
  "id": "papel-azul",
  "name": "Papel Azul",
  "version": "1.0.0",
  "description": "Meu tema personalizado",
  "modes": ["dark", "light"],
  "defaultMode": "dark",
  "defaultIconPack": "fluent",
  "swatch": ["#60a5fa", "#1e293b"],
  "tokens": {
    "dark": { "--bg-app": "#111827", "--text-primary": "#f8fafc" },
    "light": { "--bg-app": "#f8fafc", "--text-primary": "#0f172a" }
  }
}</pre>
      </details>
    </section>`;
}

function packDisplayName(id: string, ctx: SettingsContext): string {
  if (id === "auto") return "Automático";
  if (id === "sketch") return "Graphite Sketch";
  if (id === "fluent") return "Fluent";
  const custom = ctx.iconPacks.find((p) => p.id === id);
  return custom ? custom.name : id;
}

function renderIconPackCard(
  ctx: SettingsContext,
  opts: { value: string; title: string; description: string; badge: string; themeDefault: string },
): string {
  const selected = ctx.settings.iconPack === opts.value;
  const previews = ICON_PREVIEW_NAMES.map(
    (name) => `<span class="icon-preview">${previewIconSvg(ctx.iconPacks, opts.value, opts.themeDefault, name)}</span>`,
  ).join("");
  return `<button type="button" class="icon-pack-card ${selected ? "active" : ""}" data-settings-action="select-icon-pack" data-pack-id="${escapeHtml(opts.value)}" data-focus-key="pack-${escapeHtml(opts.value)}" aria-pressed="${selected}">
    <span class="icon-pack-head"><span class="icon-pack-name">${escapeHtml(opts.title)}</span><span class="badge">${escapeHtml(opts.badge)}</span></span>
    <span class="icon-grid" aria-hidden="true">${previews}</span>
    <span class="icon-pack-desc">${escapeHtml(opts.description)}</span>
  </button>`;
}

function renderIcons(ctx: SettingsContext): string {
  const theme = currentTheme(ctx);
  const themeDefault = theme.defaultIconPack || "sketch";
  const resolvedDefault = ctx.settings.iconPack === "auto" ? themeDefault : ctx.settings.iconPack;
  const cards = [
    renderIconPackCard(ctx, {
      value: "auto",
      title: "Automático",
      description: `Segue o tema atual: ${theme.name} → ${packDisplayName(themeDefault, ctx)}.`,
      badge: ctx.settings.iconPack === "auto" ? "Em uso" : "Segue o tema",
      themeDefault,
    }),
    renderIconPackCard(ctx, {
      value: "sketch",
      title: "Graphite Sketch",
      description: "Traço desenhado à mão, com leve tremor e contorno duplo.",
      badge: "Interno",
      themeDefault,
    }),
    renderIconPackCard(ctx, {
      value: "fluent",
      title: "Fluent",
      description: "Ícones limpos de traço uniforme, no estilo do Windows 11.",
      badge: "Interno",
      themeDefault,
    }),
    ...ctx.iconPacks.map((pack) =>
      renderIconPackCard(ctx, {
        value: pack.id,
        title: pack.name,
        description: `${Object.keys(pack.icons ?? {}).length} ícone(s) personalizado(s); os ausentes usam o pacote padrão.`,
        badge: "Importado",
        themeDefault,
      }),
    ),
  ].join("");

  const selectedCustom = ctx.iconPacks.find((p) => p.id === ctx.settings.iconPack);
  return `
    <section class="settings-section">
      <h2 class="settings-title">Pacote de ícones</h2>
      <p class="settings-desc">Todos os ícones da interface vêm de um registro semântico. Troque o pacote de forma independente do tema ou deixe que ele siga o tema atual.</p>
      <div class="icon-pack-grid">${cards}</div>
      <div class="settings-inline">
        <p class="settings-hint">Pacote em uso: <strong>${escapeHtml(packDisplayName(resolvedDefault, ctx))}</strong>.</p>
        <div class="settings-actions">
          <button type="button" class="btn btn-primary" data-settings-action="import-icon-pack" data-focus-key="import-icon-pack" data-icon="import"><span>Importar pacote (.zip)</span></button>
          ${selectedCustom ? `<button type="button" class="btn btn-danger" data-settings-action="delete-icon-pack" data-pack-id="${escapeHtml(selectedCustom.id)}" data-focus-key="delete-icon-pack" data-icon="trash"><span>Remover pacote</span></button>` : ""}
        </div>
      </div>
      <p class="settings-hint">Um pacote pode substituir só os ícones que quiser: os nomes ausentes continuam com o visual do pacote padrão. SVGs personalizados passam por sanitização antes de serem salvos em <code>%APPDATA%\\Graphite\\iconpacks</code>.</p>
      <details class="settings-details">
        <summary>Formato de um pacote de ícones (.zip)</summary>
        <p>Inclua <code>pack.json</code> e os arquivos SVG. Nomes semânticos disponíveis incluem <code>tabs</code>, <code>files</code>, <code>outline</code>, <code>save</code>, <code>open</code>, <code>settings</code>, <code>search</code>, <code>preview</code>, <code>source</code>, <code>reading</code>, <code>new-file</code>, <code>close</code>, <code>trash</code>, <code>palette</code>, <code>type</code> e <code>icons</code>.</p>
        <pre>{
  "schemaVersion": 1,
  "id": "meu-pack",
  "name": "Meu Pacote",
  "icons": {
    "tabs": "icons/tabs.svg",
    "save": "icons/save.svg"
  }
}</pre>
        <p>Use SVGs monocromáticos 24×24 com <code>stroke="currentColor"</code> ou <code>fill="currentColor"</code>; scripts, eventos e links externos são rejeitados.</p>
      </details>
    </section>`;
}

function fontLabel(font: FontInfo): string {
  return `${font.name} (${font.ext.replace(".", "").toUpperCase()})`;
}

function renderTypography(ctx: SettingsContext): string {
  const customFonts = ctx.fonts;
  const uiOptions = [
    `<option value="" ${ctx.settings.fontUi === "" ? "selected" : ""}>Padrão do tema</option>`,
    ...BUILTIN_FONTS.filter((f) => f.kind === "ui" || f.kind === "both").map(
      (f) => `<option value="${f.id}" ${ctx.settings.fontUi === f.id ? "selected" : ""}>${escapeHtml(f.name)} — ${escapeHtml(f.hint)}</option>`,
    ),
    ...customFonts.map(
      (f) =>
        `<option value="custom:${escapeHtml(f.id)}" ${ctx.settings.fontUi === `custom:${f.id}` ? "selected" : ""}>${escapeHtml(fontLabel(f))}</option>`,
    ),
  ].join("");
  const currentMono = ctx.settings.fontMono === "jetbrains-mono" ? "" : ctx.settings.fontMono;
  const monoOptions = [
    `<option value="" ${currentMono === "" ? "selected" : ""}>JetBrains Mono — padrão com ligaduras</option>`,
    ...customFonts.map(
      (f) =>
        `<option value="custom:${escapeHtml(f.id)}" ${currentMono === `custom:${f.id}` ? "selected" : ""}>${escapeHtml(fontLabel(f))}</option>`,
    ),
  ].join("");

  const fontsList =
    customFonts.length === 0
      ? `<p class="empty-hint">Nenhuma fonte personalizada importada ainda.</p>`
      : `<div class="font-list">${customFonts
          .map(
            (f) => `<div class="font-item">
              <span class="font-item-icon" data-icon="type"></span>
              <span class="font-item-main"><span class="font-item-name">${escapeHtml(f.name)}</span><span class="font-item-meta">${escapeHtml(f.ext.replace(".", "").toUpperCase())} · ${formatBytes(f.size)} · ${escapeHtml(f.fileName)}</span></span>
              <button type="button" class="icon-btn icon-btn-plain" data-settings-action="delete-font" data-font-id="${escapeHtml(f.id)}" data-focus-key="delete-font-${escapeHtml(f.id)}" title="Remover fonte ${escapeHtml(f.name)}" aria-label="Remover fonte ${escapeHtml(f.name)}" data-icon="trash"></button>
            </div>`,
          )
          .join("")}</div>`;

  return `
    <section class="settings-section">
      <h2 class="settings-title">Tipografia</h2>
      <p class="settings-desc">Fontes são embutidas no aplicativo e carregadas do disco — nada é baixado da internet. Você pode importar seus próprios arquivos TTF, OTF ou WOFF2.</p>
      <div class="settings-form">
        <label class="field-group">
          <span class="field-label">Fonte da interface e do texto</span>
          <select class="select" data-setting="fontUi" data-focus-key="font-ui" aria-label="Fonte da interface">${uiOptions}</select>
          <span class="settings-hint">Também é usada no texto renderizado. “Padrão do tema” usa a fonte definida pelo tema atual (Kalam no Graphite, Segoe UI no Fluent).</span>
        </label>
        <label class="field-group">
          <span class="field-label">Fonte do editor e de código</span>
          <select class="select" data-setting="fontMono" data-focus-key="font-mono" aria-label="Fonte do editor e de código">${monoOptions}</select>
          <span class="settings-hint">Aplicada ao editor de código-fonte e aos blocos de código do Markdown.</span>
        </label>
        <div class="switch-row">
          <label class="switch-label" for="setting-ligatures">
            <span class="switch-title">Ligaduras tipográficas</span>
            <span class="settings-hint">Transforma sequências como <code>-&gt;</code>, <code>=&gt;</code>, <code>!=</code> e <code>===</code> em glifos únicos quando a fonte escolhida suporta os recursos OpenType <code>liga</code> e <code>calt</code>.</span>
          </label>
          <input type="checkbox" id="setting-ligatures" class="switch-input" data-setting="ligatures" data-focus-key="ligatures" ${ctx.settings.ligatures ? "checked" : ""} />
        </div>
        <pre class="ligature-sample" aria-label="Amostra de ligaduras">${escapeHtml(LIGATURE_SAMPLE)}</pre>
        <div class="switch-row">
          <label class="switch-label" for="setting-inline-title">
            <span class="switch-title">Título editável acima do documento</span>
            <span class="settings-hint">Mostra o nome do arquivo como título editável. Clique nele para renomear o arquivo no disco.</span>
          </label>
          <input type="checkbox" id="setting-inline-title" class="switch-input" data-setting="inlineTitle" data-focus-key="inline-title" ${ctx.settings.inlineTitle ? "checked" : ""} />
        </div>
      </div>
      <div class="settings-subhead">
        <h3 class="settings-subtitle">Fontes personalizadas</h3>
        <button type="button" class="btn btn-primary" data-settings-action="import-font" data-focus-key="import-font" data-icon="import"><span>Importar fonte</span></button>
      </div>
      ${fontsList}
      <p class="settings-hint">As fontes importadas ficam em <code>%APPDATA%\\Graphite\\fonts</code> (limite de 15 MB por arquivo). Ligaduras só aparecem se a fonte contiver os glifos correspondentes; JetBrains Mono, embutida, já inclui as ligaduras mais comuns. Fontes embutidas: Kalam, Inter e JetBrains Mono (SIL Open Font License 1.1).</p>
    </section>`;
}

function renderAbout(ctx: SettingsContext): string {
  const shortcuts: Array<[string, string]> = [
    ["Ctrl + N", "Nova aba"],
    ["Ctrl + O", "Abrir arquivo(s)"],
    ["Ctrl + S", "Salvar"],
    ["Ctrl + Shift + S", "Salvar como"],
    ["Ctrl + W", "Fechar aba"],
    ["Ctrl + Tab", "Próxima aba"],
    ["Ctrl + 1 / 2 / 3", "Visualizar / Fonte / Leitura"],
    ["Ctrl + \\", "Mostrar ou ocultar painel lateral"],
    ["Ctrl + ,", "Configurações"],
  ];
  return `
    <section class="settings-section">
      <div class="about-brand">
        <span class="about-mark" aria-hidden="true">${iconSvg("logo")}</span>
        <div>
          <div class="about-name">Graphite</div>
          <div class="about-version">Versão ${escapeHtml(ctx.appVersion)} · licença MIT</div>
        </div>
      </div>
      <p class="settings-desc">Editor Markdown desktop local-first: arquivos reais, visualização com tabelas, matemática e diagramas Mermaid, temas, ícones e fontes customizáveis — tudo funcionando offline.</p>
      <div class="about-grid">
        <div class="about-card">
          <span class="about-card-label">Dados do aplicativo</span>
          <code class="about-path">${escapeHtml(ctx.dataDir)}</code>
          <span class="settings-hint">Configurações, sessão, temas, ícones e fontes importados.</span>
        </div>
        <div class="about-card">
          <span class="about-card-label">Documentos</span>
          <code class="about-path">${escapeHtml(ctx.documentsDir)}</code>
          <span class="settings-hint">Pasta inicial sugerida em “Salvar como”. Os arquivos ficam onde você escolher.</span>
        </div>
      </div>
      <div class="settings-subhead">
        <h3 class="settings-subtitle">Atalhos de teclado</h3>
      </div>
      <div class="shortcut-grid">
        ${shortcuts
          .map(
            ([keys, label]) =>
              `<div class="shortcut-row"><span class="shortcut-keys">${keys.split(" + ").map((k) => `<kbd>${escapeHtml(k)}</kbd>`).join(" + ")}</span><span class="shortcut-label">${escapeHtml(label)}</span></div>`,
          )
          .join("")}
      </div>
      <div class="settings-subhead">
        <h3 class="settings-subtitle">Projeto</h3>
        <button type="button" class="btn" data-settings-action="open-repo" data-focus-key="open-repo" data-icon="external-link"><span>github.com/DaviMGDev/graphite</span></button>
      </div>
      <p class="settings-hint">Graphite não envia seus documentos para lugar nenhum. Recursos como KaTeX, Mermaid, markdown-it e highlight.js são empacotados localmente, e a política de segurança da janela bloqueia scripts e recursos remotos.</p>
    </section>`;
}

function renderContent(ctx: SettingsContext): string {
  switch (activeSection) {
    case "appearance":
      return renderAppearance(ctx);
    case "icons":
      return renderIcons(ctx);
    case "typography":
      return renderTypography(ctx);
    case "about":
      return renderAbout(ctx);
  }
}

function renderSettings(focusKey?: string): void {
  if (!backdrop || !panel || !contentEl || !modalHooks) return;
  const ctx = modalHooks.context();
  const active = document.activeElement as HTMLElement | null;
  const previousKey = focusKey ?? (active && panel.contains(active) ? active.dataset.focusKey : undefined);
  panel.querySelectorAll<HTMLElement>(".settings-nav-btn").forEach((btn) => {
    const selected = btn.dataset.section === activeSection;
    btn.classList.toggle("active", selected);
    btn.setAttribute("aria-selected", String(selected));
    btn.tabIndex = selected ? 0 : -1;
  });
  contentEl.innerHTML = renderContent(ctx);
  hydrateIcons(panel);
  if (previousKey) {
    const next = panel.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(previousKey)}"]`);
    if (next) next.focus({ preventScroll: true });
  }
}

function errorToString(error: unknown): string {
  return errorMessage(error);
}

async function runAction(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (error) {
    console.error(error);
    const msg = errorToString(error);
    showToast(msg ? `Não foi possível concluir: ${msg}` : "Não foi possível concluir a ação.", "error");
  }
}

async function handleSettingsClick(event: MouseEvent): Promise<void> {
  if (!modalHooks || !panel) return;
  const target = (event.target as HTMLElement).closest<HTMLElement>("[data-settings-action]");
  if (!target || !panel.contains(target)) return;
  const action = target.dataset.settingsAction;
  const hooks = modalHooks;
  if (!action) return;
  switch (action) {
    case "select-theme": {
      const theme = hooks.context().themes.find((t) => t.id === target.dataset.themeId);
      if (theme) {
        await runAction(async () => {
          const ctx = hooks.context();
          const mode = (theme.modes ?? []).includes(ctx.settings.mode) ? ctx.settings.mode : theme.defaultMode;
          await hooks.updateSettings({ theme: theme.id, mode });
          renderSettings();
        });
      }
      break;
    }
    case "toggle-auto-save": {
      await runAction(async () => {
        const ctx = hooks.context();
        await hooks.updateSettings({ autoSave: !ctx.settings.autoSave });
        renderSettings();
      });
      break;
    }
    case "select-mode": {
      const raw = target.dataset.mode;
      const mode = raw === "light" ? "light" : raw === "system" ? "system" : "dark";
      if (target.hasAttribute("disabled")) return;
      await runAction(async () => {
        await hooks.updateSettings({ mode });
        renderSettings();
      });
      break;
    }
    case "select-icon-pack": {
      const packId = target.dataset.packId ?? "auto";
      await runAction(async () => {
        await hooks.updateSettings({ iconPack: packId });
        renderSettings();
      });
      break;
    }
    case "import-theme":
      await runAction(async () => {
        await hooks.importTheme();
        renderSettings();
      });
      break;
    case "delete-theme": {
      const id = target.dataset.themeId;
      if (id) {
        await runAction(async () => {
          await hooks.deleteTheme(id);
          renderSettings();
        });
      }
      break;
    }
    case "import-icon-pack":
      await runAction(async () => {
        await hooks.importIconPack();
        renderSettings();
      });
      break;
    case "delete-icon-pack": {
      const id = target.dataset.packId;
      if (id) {
        await runAction(async () => {
          await hooks.deleteIconPack(id);
          renderSettings();
        });
      }
      break;
    }
    case "import-font":
      await runAction(async () => {
        await hooks.importFont();
        renderSettings();
      });
      break;
    case "delete-font": {
      const id = target.dataset.fontId;
      if (id) {
        await runAction(async () => {
          await hooks.deleteFont(id);
          renderSettings();
        });
      }
      break;
    }
    case "open-repo":
      await runAction(async () => {
        await hooks.openExternal(REPO_URL);
      });
      break;
    case "close-settings":
      closeSettingsModal();
      break;
  }
}

async function handleSettingsChange(event: Event): Promise<void> {
  if (!modalHooks) return;
  const target = event.target as HTMLInputElement | HTMLSelectElement;
  const key = target.dataset.setting;
  if (!key) return;
  const hooks = modalHooks;
  await runAction(async () => {
    if (key === "fontUi") await hooks.updateSettings({ fontUi: target.value });
    else if (key === "fontMono") await hooks.updateSettings({ fontMono: target.value });
    else if (key === "ligatures" && target instanceof HTMLInputElement) await hooks.updateSettings({ ligatures: target.checked });
    else if (key === "inlineTitle" && target instanceof HTMLInputElement) await hooks.updateSettings({ inlineTitle: target.checked });
    renderSettings(target.dataset.focusKey);
  });
}

export function openSettingsModal(hooks: SettingsHooks): void {
  if (backdrop) {
    modalHooks = hooks;
    renderSettings();
    return;
  }
  modalHooks = hooks;
  previousFocus = document.activeElement as HTMLElement | null;
  const root = document.getElementById("modal-root");
  if (!root) return;

  backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop settings-backdrop";
  panel = document.createElement("div");
  panel.className = "modal-panel settings-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "settings-modal-title");
  panel.tabIndex = -1;

  const nav = SECTIONS.map(
    (section) =>
      `<button type="button" class="settings-nav-btn ${section.id === activeSection ? "active" : ""}" role="tab" aria-selected="${section.id === activeSection}" data-settings-action="nav" data-section="${section.id}" data-focus-key="nav-${section.id}" data-icon="${section.icon}" tabindex="${section.id === activeSection ? "0" : "-1"}"><span>${section.label}</span></button>`,
  ).join("");

  panel.innerHTML = `
    <header class="modal-header">
      <h1 class="modal-title" id="settings-modal-title">Configurações</h1>
      <button type="button" class="icon-btn icon-btn-plain" data-settings-action="close-settings" data-focus-key="close-x" aria-label="Fechar configurações" title="Fechar (Esc)" data-icon="close"></button>
    </header>
    <div class="settings-layout">
      <nav class="settings-nav" role="tablist" aria-label="Seções das configurações" aria-orientation="vertical">${nav}</nav>
      <div class="settings-content" id="settings-content" tabindex="-1"></div>
    </div>
    <footer class="settings-footer">
      <span class="settings-footer-hint">As alterações são aplicadas e salvas automaticamente.</span>
      <button type="button" class="btn btn-primary" data-settings-action="close-settings" data-focus-key="close-done"><span>Concluir</span></button>
    </footer>`;
  backdrop.appendChild(panel);
  contentEl = panel.querySelector<HTMLElement>("#settings-content");
  root.appendChild(backdrop);

  panel.addEventListener("click", (event) => {
    const navBtn = (event.target as HTMLElement).closest<HTMLElement>('.settings-nav-btn[data-settings-action="nav"]');
    if (navBtn && panel?.contains(navBtn)) {
      const section = navBtn.dataset.section as SectionId;
      if (section && SECTIONS.some((s) => s.id === section)) {
        activeSection = section;
        renderSettings(`nav-${section}`);
        contentEl?.scrollTo({ top: 0 });
      }
      return;
    }
    void handleSettingsClick(event);
  });
  panel.addEventListener("change", (event) => {
    void handleSettingsChange(event);
  });
  panel.addEventListener("keydown", (event) => {
    // Another modal (e.g. the delete confirmation) may be stacked above this one.
    if (!panel?.contains(event.target as Node)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeSettingsModal();
      return;
    }
    if (event.key === "Tab") {
      trapTabKey(event, panel!);
      return;
    }
    const navBtn = (event.target as HTMLElement).closest<HTMLElement>('.settings-nav-btn[data-settings-action="nav"]');
    if (navBtn && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const current = SECTIONS.findIndex((s) => s.id === activeSection);
      const next = (current + (event.key === "ArrowDown" ? 1 : SECTIONS.length - 1)) % SECTIONS.length;
      activeSection = SECTIONS[next].id;
      renderSettings(`nav-${activeSection}`);
      panel?.querySelector<HTMLElement>(`[data-focus-key="nav-${activeSection}"]`)?.focus();
    }
  });
  backdrop.addEventListener("mousedown", (event) => {
    if (event.target === backdrop) closeSettingsModal();
  });

  renderSettings();
  window.setTimeout(() => {
    panel?.querySelector<HTMLElement>(`[data-focus-key="nav-${activeSection}"]`)?.focus();
  }, 0);
}
