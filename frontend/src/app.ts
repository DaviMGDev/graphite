import * as AppService from "../bindings/github.com/DaviMGDev/graphite/appservice.js";
import type {
  FileDoc,
  FileEntry,
  FontInfo,
  IconPackInfo,
  SaveRequest,
  SaveResult,
  SessionState,
  SessionTab,
  Settings,
  ThemeInfo,
} from "../bindings/github.com/DaviMGDev/graphite/models.js";
import { Events, Window as WailsWindow } from "@wailsio/runtime";
import { applyAppearance } from "./appearance.js";
import { hydrateIcons, iconSvg } from "./icons.js";
import { ACCENT_PRESETS, builtinMonoFontStack, builtinThemes, builtinUiFontStack, BUILTIN_FONTS } from "./themes.js";
import {
  escapeHtml,
  extractOutline,
  renderMarkdown,
  renderMermaidIn,
  slugifyHeading,
  type OutlineItem,
} from "./markdown.js";
import { attachSlashMenu, destroyBlockEditor, renderBlockEditor } from "./blocks.js";
import {
  closeCommandPalette,
  isCommandPaletteOpen,
  openCommandPalette,
  type PaletteItem,
  type PalettePage,
} from "./palette.js";
import { closePopupMenu, openPopupMenu, type MenuEntry } from "./menu.js";
import {
  closeFindBar,
  findNext,
  findPrev,
  initFindBar,
  isFindBarOpen,
  openFindBar,
  refreshFindBar,
} from "./find.js";
import { showConfirm, showToast } from "./overlay.js";
import {
  isSettingsOpen,
  openSettingsModal,
  type SettingsContext,
  type SettingsHooks,
} from "./settings.js";
import {
  basename,
  countWords,
  dirname,
  errorMessage,
  formatDisplayPath,
  normalizePathKey,
  prefersReducedMotion,
  stripExtension,
} from "./util.js";

type ViewMode = "preview" | "source" | "reading";
type SidebarPanel = "tabs" | "files" | "outline";

interface Tab {
  id: string;
  path: string;
  title: string;
  content: string;
  savedContent: string;
  doc: FileDoc | null;
  dirty: boolean;
  hasBaseline: boolean;
  outline: OutlineItem[];
  undoStack: string[];
  redoStack: string[];
}

interface AppState {
  settings: Settings;
  themes: ThemeInfo[];
  iconPacks: IconPackInfo[];
  fonts: FontInfo[];
  tabs: Tab[];
  activeId: string;
  viewMode: ViewMode;
  sidebarOpen: boolean;
  sidebarPanel: SidebarPanel;
  folderFiles: FileEntry[];
  folderDir: string;
  folderLoading: boolean;
  menuOpen: boolean;
  lastAppliedMode: "dark" | "light";
  boot: { appVersion: string; dataDir: string; documentsDir: string };
}

interface DomRefs {
  app: HTMLElement;
  sidebar: HTMLElement;
  editorArea: HTMLElement;
  tabStrip: HTMLElement;
  tabStripItems: HTMLElement;
  tabSlideBg: HTMLElement;
  btnTabScrollLeft: HTMLButtonElement;
  btnTabScrollRight: HTMLButtonElement;
  btnNewTab: HTMLButtonElement;
  panelOutline: HTMLElement;
  docHeader: HTMLElement;
  docTitle: HTMLElement;
  docSubtitle: HTMLElement;
  viewPreview: HTMLElement;
  previewArticle: HTMLElement;
  viewSource: HTMLElement;
  sourceEditor: HTMLTextAreaElement;
  btnSidebar: HTMLButtonElement;
  btnMenu: HTMLButtonElement;
  statusState: HTMLElement;
  statusPath: HTMLElement;
  statusPosition: HTMLElement;
  statusCounts: HTMLElement;
  statusTheme: HTMLElement;
  fileDropOverlay: HTMLElement;
}

const MAX_TABS = 40;
const MAX_UNDO_HISTORY = 100;

let state: AppState;
let dom: DomRefs;
let eventsWired = false;
let tabSeq = 0;
let editorTabId = "";
let editorDirtyFlag = false;
let folderLoadSeq = 0;
let previewGeneration = 0;
let previewKey = "";
let outlineTimer = 0;
let sessionTimer = 0;
let sessionPending = false;
let sessionChain: Promise<void> = Promise.resolve();
let settingsSaveChain: Promise<void> = Promise.resolve();
let lastWindowTitle = "";
let lastFontWarning = "";
let recentSaveErrorShown = false;
let openDialogBusy = false;
let menuFocusIndex = 0;
let titleEditOriginal = "";
let titleEditCancel = false;
let closeEventRegistered = false;

function requireElement<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Elemento #${id} não encontrado na interface.`);
  return node as T;
}

let autoSaveTimer = 0;

function initDom(): void {
  dom = {
    app: requireElement("app"),
    sidebar: requireElement("sidebar"),
    editorArea: requireElement("editorArea"),
    tabStrip: requireElement("tab-strip"),
    tabStripItems: requireElement("tab-strip-items"),
    tabSlideBg: requireElement("tab-slide-bg"),
    btnTabScrollLeft: requireElement<HTMLButtonElement>("btn-tab-scroll-left"),
    btnTabScrollRight: requireElement<HTMLButtonElement>("btn-tab-scroll-right"),
    btnNewTab: requireElement("btn-new-tab"),
    panelOutline: requireElement("panel-outline"),
    docHeader: requireElement("doc-header"),
    docTitle: requireElement("doc-title"),
    docSubtitle: requireElement("doc-subtitle"),
    viewPreview: requireElement("view-preview"),
    previewArticle: requireElement("preview-article"),
    viewSource: requireElement("view-source"),
    sourceEditor: requireElement<HTMLTextAreaElement>("source-editor"),
    btnSidebar: requireElement("btn-sidebar"),
    btnMenu: requireElement("btn-menu"),
    statusState: requireElement("status-state"),
    statusPath: requireElement("status-path"),
    statusPosition: requireElement("status-position"),
    statusCounts: requireElement("status-counts"),
    statusTheme: requireElement("status-theme"),
    fileDropOverlay: requireElement("file-drop-overlay"),
  };
  dom.sourceEditor.placeholder =
    "Escreva em Markdown… use # para títulos, [[nome]] para links entre notas e ```mermaid para diagramas.";
}

// ---------- Tab helpers ----------

function activeTab(): Tab | undefined {
  return state.tabs.find((tab) => tab.id === state.activeId) ?? state.tabs[0];
}

function newTabId(): string {
  tabSeq += 1;
  return `tab-${tabSeq}`;
}

function makeTab(options: Partial<Tab> & Pick<Tab, "title" | "content">): Tab {
  const { title, content, ...rest } = options;
  return {
    id: newTabId(),
    path: "",
    savedContent: "",
    doc: null,
    dirty: false,
    hasBaseline: true,
    outline: [],
    undoStack: [],
    redoStack: [],
    ...rest,
    title,
    content,
  };
}

function pushUndoSnapshot(tab: Tab, prevContent: string): void {
  if (tab.undoStack[tab.undoStack.length - 1] === prevContent) return;
  tab.undoStack.push(prevContent);
  if (tab.undoStack.length > MAX_UNDO_HISTORY) tab.undoStack.shift();
  tab.redoStack.length = 0;
}

function applyHistorySnapshot(tab: Tab, nextContent: string): void {
  const scrollTop = dom.editorArea.scrollTop;
  tab.content = nextContent;
  syncDirty(tab);
  tab.outline = extractOutline(nextContent);
  dom.sourceEditor.value = nextContent;
  previewKey = "";
  renderDocLabel();
  renderSidebarPanels();
  updateStatus();
  updateWindowTitle();
  scheduleAutoSave(tab);
  scheduleSessionSave();
  if (state.viewMode !== "source") {
    void renderPreview(true).then(() => {
      dom.editorArea.scrollTop = scrollTop;
    });
  }
}

function undoActiveTab(): void {
  const tab = activeTab();
  if (!tab || tab.undoStack.length === 0) return;
  const prev = tab.undoStack.pop()!;
  tab.redoStack.push(tab.content);
  if (tab.redoStack.length > MAX_UNDO_HISTORY) tab.redoStack.shift();
  applyHistorySnapshot(tab, prev);
}

function redoActiveTab(): void {
  const tab = activeTab();
  if (!tab || tab.redoStack.length === 0) return;
  const next = tab.redoStack.pop()!;
  tab.undoStack.push(tab.content);
  if (tab.undoStack.length > MAX_UNDO_HISTORY) tab.undoStack.shift();
  applyHistorySnapshot(tab, next);
}

function nextUntitledTitle(): string {
  const used = new Set(state.tabs.map((tab) => tab.title.toLowerCase()));
  if (!used.has("sem título")) return "Sem título";
  let n = 2;
  while (used.has(`sem título ${n}`)) n += 1;
  return `Sem título ${n}`;
}

function createUntitledTab(title?: string): Tab {
  return makeTab({ title: title ?? nextUntitledTitle(), content: "", savedContent: "", dirty: false });
}

function createTabFromDoc(doc: FileDoc): Tab {
  return makeTab({
    title: doc.name,
    path: doc.path,
    content: doc.content,
    savedContent: doc.content,
    doc,
    dirty: false,
    hasBaseline: true,
    outline: extractOutline(doc.content),
  });
}

function syncDirty(tab: Tab): void {
  tab.dirty = !tab.hasBaseline || tab.content !== tab.savedContent;
}

function currentTheme(): ThemeInfo {
  return state.themes.find((theme) => theme.id === state.settings.theme) ?? state.themes[0];
}

// ---------- Settings persistence & recents ----------

function queueSettingsSave(snapshot: Settings): Promise<Settings> {
  const task = settingsSaveChain.catch(() => undefined).then(() => AppService.SaveSettings(snapshot));
  settingsSaveChain = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

function recentsEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function cleanRecents(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const path = item.trim();
    const key = normalizePathKey(path);
    if (!path || seen.has(key)) continue;
    seen.add(key);
    out.push(path);
    if (out.length === 10) break;
  }
  return out;
}

function updateRecentFiles(mutator: (current: string[]) => string[]): void {
  const current = state.settings.recentFiles ?? [];
  const next = cleanRecents(mutator([...current]));
  if (recentsEqual(current, next)) return;
  const snapshot: Settings = { ...state.settings, recentFiles: next };
  state.settings = snapshot;
  renderSidebarPanels();
  queueSettingsSave(snapshot)
    .then((saved) => {
      if (state.settings === snapshot) {
        state.settings = { ...snapshot, recentFiles: saved.recentFiles ?? snapshot.recentFiles ?? [] };
      }
    })
    .catch((error) => {
      console.error("Falha ao salvar arquivos recentes:", error);
      if (!recentSaveErrorShown) {
        recentSaveErrorShown = true;
        showToast("Não foi possível salvar a lista de arquivos recentes.", "error");
      }
    });
}

function addRecent(path: string): void {
  const key = normalizePathKey(path);
  updateRecentFiles((list) => [path, ...list.filter((item) => normalizePathKey(item) !== key)]);
}

function removeRecent(path: string): void {
  const key = normalizePathKey(path);
  updateRecentFiles((list) => list.filter((item) => normalizePathKey(item) !== key));
}

function replaceRecent(oldPath: string, newPath: string): void {
  const oldKey = normalizePathKey(oldPath);
  const newKey = normalizePathKey(newPath);
  updateRecentFiles((list) => {
    const mapped = list.map((item) => (normalizePathKey(item) === oldKey ? newPath : item));
    return [newPath, ...mapped.filter((item) => normalizePathKey(item) !== newKey)];
  });
}

function updateRecentsCleared(): void {
  updateRecentFiles(() => []);
}

// ---------- Settings hooks ----------

function settingsContext(): SettingsContext {
  return {
    settings: state.settings,
    themes: state.themes,
    iconPacks: state.iconPacks,
    fonts: state.fonts,
    appVersion: state.boot.appVersion,
    dataDir: state.boot.dataDir,
    documentsDir: state.boot.documentsDir,
  };
}

function isCancelError(error: unknown): boolean {
  return /cancel/i.test(errorMessage(error));
}

async function updateSettings(patch: Partial<Settings>): Promise<void> {
  const next: Settings = {
    ...state.settings,
    ...patch,
    recentFiles: patch.recentFiles ?? state.settings.recentFiles ?? [],
  };
  state.settings = next;
  const applied = await applyAppearance(state.themes, state.iconPacks, state.fonts, next);
  const modeChanged = applied.mode !== state.lastAppliedMode;
  state.lastAppliedMode = applied.mode;
  if (next.mode !== "system" && next.mode !== applied.mode) next.mode = applied.mode;

  if (applied.warnings.length > 0) {
    if (applied.warnings[0] !== lastFontWarning) {
      lastFontWarning = applied.warnings[0];
      showToast(`Aviso: ${applied.warnings[0]}`, "info", 7000);
    }
  } else {
    lastFontWarning = "";
  }

  updateModeButton();
  updateSidebarVisibility();
  updateDocHeader();
  applyViewMode();
  updateStatus();
  updateWindowTitle();
  if (modeChanged) void renderPreview(true);

  try {
    const saved = await queueSettingsSave(next);
    if (state.settings === next) {
      state.settings = {
        ...next,
        ...saved,
        recentFiles: saved.recentFiles ?? next.recentFiles ?? [],
      };
    }
  } catch (error) {
    console.error("Falha ao salvar configurações:", error);
    throw new Error(`não foi possível salvar as configurações: ${errorMessage(error)}`);
  }
}

async function importTheme(): Promise<void> {
  let info: ThemeInfo;
  try {
    info = await AppService.ImportThemeDialog();
  } catch (error) {
    if (isCancelError(error)) {
      showToast("Importação de tema cancelada.", "info", 2400);
      return;
    }
    throw new Error(`não foi possível importar o tema: ${errorMessage(error)}`);
  }
  state.themes = [...state.themes.filter((theme) => theme.id !== info.id), info];
  const modes = info.modes ?? [];
  const mode = modes.includes(info.defaultMode) ? info.defaultMode : (modes[0] ?? "dark");
  await updateSettings({ theme: info.id, mode });
  showToast(`Tema “${info.name}” importado e aplicado.`, "success");
  renderSidebarPanels();
}

async function deleteTheme(id: string): Promise<void> {
  const theme = state.themes.find((item) => item.id === id);
  if (!theme) return;
  const choice = await showConfirm({
    title: "Remover tema importado?",
    message: `O tema “${theme.name}” será removido do Graphite.`,
    detail: "O pacote apagado não poderá ser restaurado; para usá-lo de novo será preciso importar o arquivo .zip outra vez.",
    icon: "trash",
    buttons: [
      { label: "Cancelar", value: "cancel" },
      { label: "Remover tema", value: "remove", kind: "danger" },
    ],
    cancelValue: "cancel",
  });
  if (choice !== "remove") return;
  try {
    await AppService.DeleteTheme(id);
  } catch (error) {
    throw new Error(`não foi possível remover o tema: ${errorMessage(error)}`);
  }
  state.themes = state.themes.filter((item) => item.id !== id);
  if (state.settings.theme === id) {
    await updateSettings({ theme: "graphite" });
  }
  showToast(`Tema “${theme.name}” removido.`, "success");
  renderSidebarPanels();
}

async function importIconPack(): Promise<void> {
  let info: IconPackInfo;
  try {
    info = await AppService.ImportIconPackDialog();
  } catch (error) {
    if (isCancelError(error)) {
      showToast("Importação de pacote de ícones cancelada.", "info", 2400);
      return;
    }
    throw new Error(`não foi possível importar o pacote de ícones: ${errorMessage(error)}`);
  }
  state.iconPacks = [...state.iconPacks.filter((pack) => pack.id !== info.id), info];
  await updateSettings({ iconPack: info.id });
  showToast(`Pacote de ícones “${info.name}” importado e aplicado.`, "success");
}

async function deleteIconPack(id: string): Promise<void> {
  const pack = state.iconPacks.find((item) => item.id === id);
  if (!pack) return;
  const choice = await showConfirm({
    title: "Remover pacote de ícones?",
    message: `O pacote “${pack.name}” será removido do Graphite.`,
    detail: "Os ícones que ele substituía voltarão a usar o pacote padrão do tema.",
    icon: "trash",
    buttons: [
      { label: "Cancelar", value: "cancel" },
      { label: "Remover pacote", value: "remove", kind: "danger" },
    ],
    cancelValue: "cancel",
  });
  if (choice !== "remove") return;
  try {
    await AppService.DeleteIconPack(id);
  } catch (error) {
    throw new Error(`não foi possível remover o pacote de ícones: ${errorMessage(error)}`);
  }
  state.iconPacks = state.iconPacks.filter((item) => item.id !== id);
  if (state.settings.iconPack === id) {
    await updateSettings({ iconPack: "auto" });
  } else {
    hydrateIcons(document);
  }
  showToast(`Pacote de ícones “${pack.name}” removido.`, "success");
}

async function importFont(): Promise<void> {
  let info: FontInfo;
  try {
    info = await AppService.ImportFontDialog();
  } catch (error) {
    if (isCancelError(error)) {
      showToast("Importação de fonte cancelada.", "info", 2400);
      return;
    }
    throw new Error(`não foi possível importar a fonte: ${errorMessage(error)}`);
  }
  state.fonts = [...state.fonts.filter((font) => font.id !== info.id), info].sort((a, b) =>
    a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }),
  );
  showToast(`Fonte “${info.name}” importada. Escolha-a na seção Tipografia.`, "success", 5200);
}

async function deleteFont(id: string): Promise<void> {
  const font = state.fonts.find((item) => item.id === id);
  if (!font) return;
  const choice = await showConfirm({
    title: "Remover fonte importada?",
    message: `A fonte “${font.name}” será removida do Graphite.`,
    detail: "Se ela estiver em uso, a interface voltará para a fonte padrão do tema.",
    icon: "trash",
    buttons: [
      { label: "Cancelar", value: "cancel" },
      { label: "Remover fonte", value: "remove", kind: "danger" },
    ],
    cancelValue: "cancel",
  });
  if (choice !== "remove") return;
  try {
    await AppService.DeleteFont(id);
  } catch (error) {
    throw new Error(`não foi possível remover a fonte: ${errorMessage(error)}`);
  }
  state.fonts = state.fonts.filter((item) => item.id !== id);
  const choiceKey = `custom:${id}`;
  const patch: Partial<Settings> = {};
  if (state.settings.fontUi === choiceKey) patch.fontUi = "";
  if (state.settings.fontMono === choiceKey) patch.fontMono = "";
  if (Object.keys(patch).length > 0) {
    await updateSettings(patch);
  }
  showToast(`Fonte “${font.name}” removida.`, "success");
}

async function openExternal(url: string): Promise<void> {
  try {
    await AppService.OpenExternal(url);
  } catch (error) {
    throw new Error(`não foi possível abrir o link: ${errorMessage(error)}`);
  }
}

const settingsHooks: SettingsHooks = {
  context: settingsContext,
  updateSettings,
  importTheme,
  deleteTheme,
  importIconPack,
  deleteIconPack,
  importFont,
  deleteFont,
  openExternal,
};

function openSettings(): void {
  closeMenu(false);
  if (isSettingsOpen()) return;
  openSettingsModal(settingsHooks);
}

// ---------- Session persistence ----------

function sessionSnapshot(): SessionState {
  const tabs: SessionTab[] = state.tabs.map((tab) => ({
    path: tab.path,
    title: tab.path ? tab.title : tab.title || "Sem título",
    draft: tab.dirty ? tab.content : "",
    dirty: tab.dirty,
  }));
  const activeIndex = Math.max(
    0,
    state.tabs.findIndex((tab) => tab.id === state.activeId),
  );
  return {
    tabs,
    active: activeIndex,
    viewMode: state.viewMode,
    sidebarOpen: state.sidebarOpen,
    sidebarPanel: state.sidebarPanel,
  };
}

function flushSessionQueued(): Promise<void> {
  if (sessionTimer) {
    window.clearTimeout(sessionTimer);
    sessionTimer = 0;
  }
  if (!sessionPending) return sessionChain;
  sessionPending = false;
  const snapshot = sessionSnapshot();
  sessionChain = sessionChain
    .catch(() => undefined)
    .then(async () => {
      await AppService.SaveSession(snapshot);
    })
    .catch((error) => {
      console.error("Falha ao salvar a sessão:", error);
    });
  return sessionChain;
}

function scheduleSessionSave(delay = 450): void {
  sessionPending = true;
  if (sessionTimer) window.clearTimeout(sessionTimer);
  sessionTimer = window.setTimeout(() => {
    sessionTimer = 0;
    void flushSessionQueued();
  }, delay);
}

function flushSessionNow(): void {
  if (!state) return;
  sessionPending = true;
  void flushSessionQueued();
}

// The Go side intercepts the native window close and emits this event first so
// the latest tabs and drafts are written before the window is torn down.
async function handleBeforeClose(): Promise<void> {
  try {
    if (state) {
      sessionPending = true;
      await flushSessionQueued();
    }
  } catch (error) {
    console.error("Falha ao salvar a sessão antes de fechar:", error);
  } finally {
    try {
      await AppService.ApproveClose();
    } catch (error) {
      console.error("Falha ao confirmar o fechamento:", error);
    }
  }
}

async function restoreTabs(
  session: SessionState,
): Promise<{ warnings: string[]; tabs: Tab[]; activeId: string }> {
  const warnings: string[] = [];
  const tabs: Tab[] = [];
  const restoredByOriginalIndex: Array<string | undefined> = [];
  const savedTabs = session.tabs ?? [];

  for (let index = 0; index < savedTabs.length && tabs.length < MAX_TABS; index++) {
    const saved = savedTabs[index];
    const savedPath = (saved.path ?? "").trim();
    const draft = saved.draft ?? "";
    const savedTitle = (saved.title ?? "").trim();
    const wasDirty = !!saved.dirty;

    if (savedPath) {
      const key = normalizePathKey(savedPath);
      const existing = tabs.find((tab) => tab.path && normalizePathKey(tab.path) === key);
      if (existing) {
        restoredByOriginalIndex[index] = existing.id;
        continue;
      }
      let doc: FileDoc;
      try {
        doc = await AppService.ReadFile(savedPath);
      } catch (error) {
        if (wasDirty) {
          const tab = makeTab({
            title: savedTitle || basename(savedPath),
            path: savedPath,
            content: draft,
            savedContent: "",
            doc: null,
            dirty: true,
            hasBaseline: false,
            outline: extractOutline(draft),
          });
          tabs.push(tab);
          restoredByOriginalIndex[index] = tab.id;
          warnings.push(`“${basename(savedPath)}” não pôde ser reaberto (${errorMessage(error)}); o rascunho foi preservado na aba.`);
        } else {
          warnings.push(`“${basename(savedPath)}” não está mais disponível e foi retirado das abas.`);
        }
        continue;
      }
      const content = wasDirty ? draft : doc.content;
      const dirty = wasDirty && content !== doc.content;
      const tab = makeTab({
        title: doc.name,
        path: doc.path,
        content,
        savedContent: doc.content,
        doc,
        dirty,
        hasBaseline: true,
        outline: extractOutline(content),
      });
      tabs.push(tab);
      restoredByOriginalIndex[index] = tab.id;
    } else {
      const content = draft;
      const dirty = wasDirty || content.length > 0;
      const tab = makeTab({
        title: savedTitle || nextUntitledTitle(),
        content,
        savedContent: "",
        dirty,
        hasBaseline: true,
        outline: extractOutline(content),
      });
      tabs.push(tab);
      restoredByOriginalIndex[index] = tab.id;
    }
  }

  if (tabs.length === 0) {
    const blank = createUntitledTab();
    tabs.push(blank);
    return { warnings, tabs, activeId: blank.id };
  }
  const wanted = Number.isInteger(session.active) ? session.active : 0;
  const activeId = restoredByOriginalIndex[Math.max(0, Math.min(wanted, savedTabs.length - 1))] ?? tabs[0].id;
  return { warnings, tabs, activeId };
}

// ---------- Tab actions ----------

function focusActiveTab(): void {
  const tabButton = dom.tabStrip.querySelector<HTMLElement>(
    `[data-top-tab-id="${CSS.escape(state.activeId)}"]`,
  );
  if (tabButton) {
    tabButton.focus({ preventScroll: true });
    return;
  }
  dom.viewPreview.focus({ preventScroll: true });
}

function focusSourceEditor(): void {
  dom.sourceEditor.focus({ preventScroll: true });
  updateStatusPosition();
}

function newTab(): void {
  if (state.tabs.length >= MAX_TABS) {
    showToast(`Limite de ${MAX_TABS} abas abertas atingido. Feche uma aba para continuar.`, "error");
    return;
  }
  const tab = createUntitledTab();
  state.tabs.push(tab);
  state.activeId = tab.id;
  editorTabId = "";
  previewKey = "";
  if (state.viewMode === "reading") state.viewMode = "preview";
  dom.viewPreview.scrollTop = 0;
  renderAll();
  void loadFolderFiles();
  scheduleSessionSave();
  if (state.viewMode === "source") {
    focusSourceEditor();
    dom.sourceEditor.setSelectionRange(0, 0);
  } else {
    dom.editorArea.focus({ preventScroll: true });
  }
}

function activateTab(id: string, focus: "editor" | "tab" | "none" = "none"): void {
  const tab = state.tabs.find((item) => item.id === id);
  if (!tab) return;
  const changed = state.activeId !== id;
  state.activeId = id;
  if (changed) {
    dom.viewPreview.scrollTop = 0;
  }
  renderAll(changed && state.viewMode !== "source");
  if (changed) {
    void loadFolderFiles();
    scheduleSessionSave();
  }
  if (focus === "editor" && state.viewMode === "source") focusSourceEditor();
  else if (focus === "tab") focusActiveTab();
}

function cycleTab(delta: number): void {
  if (state.tabs.length < 2) return;
  const index = state.tabs.findIndex((tab) => tab.id === state.activeId);
  const next = (index + delta + state.tabs.length) % state.tabs.length;
  activateTab(state.tabs[next].id, state.viewMode === "source" ? "editor" : "tab");
}

async function saveTab(tab: Tab, options: { saveAs?: boolean; force?: boolean } = {}): Promise<boolean> {
  const isSaveAs = !!options.saveAs || !tab.path;
  let targetPath = tab.path;
  let existingOther: Tab | undefined;

  if (isSaveAs) {
    let suggested = tab.path ? tab.title : tab.title || "Sem título";
    if (!/\.(md|markdown|mdown|mkd)$/i.test(suggested)) suggested += ".md";
    const startDir = tab.doc?.dir || state.boot.documentsDir;
    let chosen = "";
    try {
      chosen = await AppService.SaveAsDialog(suggested, startDir);
    } catch (error) {
      showToast(`Não foi possível abrir “Salvar como”: ${errorMessage(error)}`, "error");
      return false;
    }
    if (!chosen) return false;
    targetPath = chosen;
    existingOther = state.tabs.find(
      (other) => other.id !== tab.id && other.path && normalizePathKey(other.path) === normalizePathKey(targetPath),
    );
    if (existingOther) {
      const choice = await showConfirm({
        title: "Arquivo já aberto em outra aba",
        message: `“${targetPath}” já está aberto na aba “${existingOther.title}”.`,
        detail: "Se continuar, o conteúdo desta aba substituirá o arquivo e a outra aba será fechada. Alterações não salvas na outra aba serão descartadas.",
        icon: "warning",
        buttons: [
          { label: "Cancelar", value: "cancel" },
          { label: "Substituir arquivo", value: "replace", kind: "danger" },
        ],
        cancelValue: "cancel",
      });
      if (choice !== "replace") return false;
    }
  }

  if (!targetPath) return false;
  const sentContent = tab.content;
  const doc = tab.doc;
  const baseRequest: SaveRequest = {
    path: targetPath,
    content: sentContent,
    expectedHash: isSaveAs ? "" : (doc?.hash ?? ""),
    eol: doc?.eol ?? "\n",
    bom: doc?.bom ?? false,
    force: isSaveAs || !!options.force,
  };

  const attempt = async (request: SaveRequest): Promise<SaveResult | null> => {
    try {
      return await AppService.SaveFile(request);
    } catch (error) {
      showToast(`Não foi possível salvar “${tab.title}”: ${errorMessage(error)}`, "error");
      return null;
    }
  };

  let result = await attempt(baseRequest);
  if (!result) return false;

  if (!result.ok && result.conflict) {
    const choice = await showConfirm({
      title: "Arquivo alterado no disco",
      message: `“${tab.title}” foi alterado por outro programa depois que você o abriu.`,
      detail: "Se você sobrescrever, as alterações feitas fora do Graphite serão perdidas. Cancele para manter sua versão na aba e resolver o conflito manualmente.",
      icon: "warning",
      buttons: [
        { label: "Cancelar", value: "cancel" },
        { label: "Sobrescrever", value: "overwrite", kind: "danger" },
      ],
      cancelValue: "cancel",
    });
    if (choice !== "overwrite") {
      showToast("Salvamento cancelado. Suas alterações continuam na aba como rascunho.", "info", 4200);
      return false;
    }
    result = await attempt({ ...baseRequest, force: true });
    if (!result) return false;
  } else if (!result.ok && result.missing) {
    const choice = await showConfirm({
      title: "Arquivo removido do disco",
      message: `“${tab.title}” não existe mais no local original.`,
      detail: "Você pode recriar o arquivo no mesmo caminho, salvá-lo em outro local ou cancelar para manter o rascunho na aba.",
      icon: "warning",
      buttons: [
        { label: "Cancelar", value: "cancel" },
        { label: "Salvar como…", value: "save-as" },
        { label: "Recriar arquivo", value: "recreate", kind: "primary" },
      ],
      cancelValue: "cancel",
    });
    if (choice === "cancel") {
      showToast("Salvamento cancelado. O rascunho continua na aba.", "info", 3600);
      return false;
    }
    if (choice === "save-as") return saveTab(tab, { saveAs: true });
    result = await attempt({ ...baseRequest, expectedHash: "", force: true });
    if (!result) return false;
  }

  if (!result.ok) {
    showToast(`Não foi possível salvar “${tab.title}”: ${result.error || "erro desconhecido"}`, "error");
    return false;
  }

  const previousPath = tab.path;
  const previousDir = tab.doc?.dir ?? (previousPath ? dirname(previousPath) : "");
  const wasUntitled = !previousPath;
  const savedDoc = result.doc;

  tab.doc = savedDoc;
  tab.path = savedDoc.path;
  tab.title = savedDoc.name;
  tab.savedContent = savedDoc.content;
  tab.hasBaseline = true;
  tab.dirty = tab.content !== tab.savedContent;

  if (existingOther) {
    const otherIndex = state.tabs.findIndex((item) => item.id === existingOther.id);
    if (otherIndex >= 0) {
      state.tabs.splice(otherIndex, 1);
      if (state.activeId === existingOther.id) {
        state.activeId = tab.id;
        editorTabId = "";
      }
    }
  }

  addRecent(savedDoc.path);
  const dirChanged = wasUntitled || normalizePathKey(previousDir) !== normalizePathKey(savedDoc.dir);
  if (dirChanged) previewKey = "";
  renderAll();
  refreshWikilinkStates();
  if (dirChanged) void loadFolderFiles();
  scheduleSessionSave();

  if (wasUntitled || normalizePathKey(previousPath) !== normalizePathKey(savedDoc.path)) {
    const renamed = !wasUntitled && previousPath;
    showToast(renamed ? `Arquivo salvo como “${savedDoc.name}”.` : `Salvo como “${savedDoc.name}”.`, "success", 2600);
  } else {
    showToast("Documento salvo.", "success", 2000);
  }
  if (activeTab()?.id === tab.id && state.viewMode === "source") {
    focusSourceEditor();
  }
  return true;
}

async function saveActiveTab(options: { saveAs?: boolean; force?: boolean } = {}): Promise<boolean> {
  const tab = activeTab();
  if (!tab) return false;
  return saveTab(tab, options);
}

async function closeTab(id: string): Promise<boolean> {
  const tab = state.tabs.find((item) => item.id === id);
  if (!tab) return false;
  if (tab.dirty) {
    const choice = await showConfirm({
      title: "Salvar alterações?",
      message: `“${tab.title}” tem alterações não salvas.`,
      detail: "Se você fechar sem salvar, as alterações desta aba serão descartadas.",
      icon: "warning",
      buttons: [
        { label: "Cancelar", value: "cancel" },
        { label: "Não salvar", value: "discard", kind: "danger" },
        { label: "Salvar", value: "save", kind: "primary" },
      ],
      cancelValue: "cancel",
    });
    if (choice === "cancel") return false;
    if (choice === "save") {
      const saved = await saveTab(tab);
      if (!saved) return false;
    }
  }

  const index = state.tabs.findIndex((item) => item.id === id);
  if (index < 0) return false;
  const wasActive = state.activeId === id;
  state.tabs.splice(index, 1);
  dismissedEmptyTabs.delete(id);

  if (state.tabs.length === 0) {
    const blank = createUntitledTab();
    state.tabs.push(blank);
    state.activeId = blank.id;
    editorTabId = "";
    previewKey = "";
    dom.viewPreview.scrollTop = 0;
    renderAll();
    void loadFolderFiles();
    scheduleSessionSave();
    if (state.viewMode === "source") focusSourceEditor();
    return true;
  }

  if (wasActive) {
    const next = state.tabs[Math.min(index, state.tabs.length - 1)];
    state.activeId = next.id;
    editorTabId = "";
    previewKey = "";
    dom.viewPreview.scrollTop = 0;
    renderAll();
    void loadFolderFiles();
    if (state.viewMode === "source") focusSourceEditor();
  } else {
    renderDocLabel();
    renderSidebarPanels();
    updateDocHeader();
    updateStatus();
    updateWindowTitle();
  }
  refreshWikilinkStates();
  scheduleSessionSave();
  return true;
}

async function openPath(path: string, options: { fromRecent?: boolean } = {}): Promise<boolean> {
  if (!path) return false;
  const existing = state.tabs.find((tab) => tab.path && normalizePathKey(tab.path) === normalizePathKey(path));
  if (existing) {
    activateTab(existing.id, state.viewMode === "source" ? "editor" : "none");
    return true;
  }
  let doc: FileDoc;
  try {
    doc = await AppService.ReadFile(path);
  } catch (error) {
    showToast(`Não foi possível abrir “${basename(path)}”: ${errorMessage(error)}`, "error", 5600);
    if (options.fromRecent) removeRecent(path);
    return false;
  }
  // The user may have opened the same file while the read was in flight.
  const existingAfterRead = state.tabs.find(
    (tab) => tab.path && normalizePathKey(tab.path) === normalizePathKey(doc.path),
  );
  if (existingAfterRead) {
    activateTab(existingAfterRead.id, state.viewMode === "source" ? "editor" : "none");
    return true;
  }
  const tab = createTabFromDoc(doc);
  const blankIndex = state.tabs.findIndex(
    (item) => !item.path && !item.dirty && item.content === "" && item.hasBaseline,
  );
  if (blankIndex >= 0) {
    state.tabs[blankIndex] = tab;
  } else {
    if (state.tabs.length >= MAX_TABS) {
      showToast(`Limite de ${MAX_TABS} abas abertas atingido. Feche uma aba para abrir outro arquivo.`, "error");
      return false;
    }
    state.tabs.push(tab);
  }
  state.activeId = tab.id;
  editorTabId = "";
  previewKey = "";
  dom.viewPreview.scrollTop = 0;
  addRecent(doc.path);
  renderAll();
  void loadFolderFiles();
  scheduleSessionSave();
  if (state.viewMode === "source") focusSourceEditor();
  return true;
}

async function openFromDialog(): Promise<void> {
  if (openDialogBusy) return;
  openDialogBusy = true;
  try {
    const paths = await AppService.OpenFilesDialog();
    if (!paths || paths.length === 0) return;
    for (const path of paths) {
      await openPath(path);
    }
  } catch (error) {
    showToast(`Não foi possível abrir o seletor de arquivos: ${errorMessage(error)}`, "error");
  } finally {
    openDialogBusy = false;
  }
}

async function loadFolderFiles(announce = false): Promise<void> {
  const tab = activeTab();
  const dir = tab ? tab.doc?.dir || (tab.path ? dirname(tab.path) : "") : "";
  const seq = ++folderLoadSeq;
  if (!dir) {
    state.folderDir = "";
    state.folderFiles = [];
    state.folderLoading = false;
    renderSidebarPanels();
    refreshWikilinkStates();
    return;
  }
  if (normalizePathKey(state.folderDir) !== normalizePathKey(dir)) {
    state.folderDir = dir;
    state.folderFiles = [];
  }
  state.folderLoading = true;
  renderSidebarPanels();
  try {
    const list = await AppService.ListFolderFiles(dir);
    if (seq !== folderLoadSeq) return;
    state.folderFiles = list ?? [];
    if (announce) {
      showToast(`Pasta atualizada: ${state.folderFiles.length} arquivo(s) Markdown.`, "success", 2300);
    }
  } catch (error) {
    if (seq !== folderLoadSeq) return;
    state.folderFiles = [];
    if (announce) showToast(`Não foi possível listar a pasta: ${errorMessage(error)}`, "error");
  } finally {
    if (seq === folderLoadSeq) {
      state.folderLoading = false;
      renderSidebarPanels();
      refreshWikilinkStates();
    }
  }
}

async function commitRename(tab: Tab, rawBase: string): Promise<void> {
  const desired = rawBase.replace(/\s+/g, " ").trim();
  if (!desired) {
    updateDocHeader();
    return;
  }
  if (!tab.path) {
    tab.title = desired;
    renderDocLabel();
    renderSidebarPanels();
    updateDocHeader();
    updateWindowTitle();
    updateStatus();
    scheduleSessionSave();
    return;
  }
  if (desired === stripExtension(tab.title)) {
    updateDocHeader();
    return;
  }
  const wasDirty = tab.dirty;
  try {
    const doc = await AppService.RenameFile(tab.path, desired);
    const oldPath = tab.path;
    tab.path = doc.path;
    tab.title = doc.name;
    tab.doc = doc;
    tab.hasBaseline = true;
    if (wasDirty) {
      tab.dirty = tab.content !== tab.savedContent;
    } else {
      tab.savedContent = doc.content;
      tab.dirty = false;
    }
    replaceRecent(oldPath, doc.path);
    showToast(`Arquivo renomeado para “${doc.name}”.`, "success", 2600);
    renderAll();
    refreshWikilinkStates();
    if (activeTab()?.id === tab.id) void loadFolderFiles();
    scheduleSessionSave();
  } catch (error) {
    updateDocHeader();
    showToast(`Não foi possível renomear: ${errorMessage(error)}`, "error", 5200);
  }
}

// ---------- Preview rendering, images, links and wikilinks ----------

const dismissedEmptyTabs = new Set<string>();
let pendingBlockFocus: { index: number; cursor: number; triggerInput?: boolean } | null = null;

function isShowingEmptyStartScreen(): boolean {
  return state.viewMode !== "source" && Boolean(dom.previewArticle.querySelector(".empty-doc"));
}

function enterPreviewWriting(initialText = ""): void {
  const tab = activeTab();
  if (!tab) return;
  dismissedEmptyTabs.add(tab.id);
  if (state.viewMode !== "preview") {
    state.viewMode = "preview";
    applyViewMode();
    updateStatus();
    scheduleSessionSave();
  }
  if (initialText) {
    pushUndoSnapshot(tab, tab.content);
    tab.content = initialText;
    syncDirty(tab);
    if (dom.sourceEditor.value !== initialText) {
      dom.sourceEditor.value = initialText;
    }
    updateStatus();
    updateWindowTitle();
    scheduleAutoSave(tab);
    scheduleSessionSave();
  }
  pendingBlockFocus = { index: 0, cursor: initialText.length, triggerInput: initialText === "/" };
  previewKey = "";
  void renderPreview(true);
}

function emptyStateHtml(tab: Tab): string {
  const title = tab.path ? "Documento vazio" : "Comece a escrever";
  return `<div class="empty-doc">
    <div class="empty-doc-mark" aria-hidden="true">${iconSvg("logo")}</div>
    <h2 class="empty-doc-title">${title}</h2>
    <p class="empty-doc-text">Clique em qualquer lugar ou comece a digitar para escrever em blocos com Markdown, tabelas, matemática com KaTeX, diagramas Mermaid e links <code>[[assim]]</code>. Tudo funciona offline.</p>
    <div class="empty-doc-actions">
      <button type="button" class="btn btn-primary" data-preview-action="start-writing"><span>Escrever agora</span></button>
      <button type="button" class="btn" data-preview-action="open-files"><span>Abrir arquivo…</span></button>
    </div>
    <p class="empty-doc-hint"><kbd>Ctrl</kbd> + <kbd>N</kbd> nova aba · <kbd>Ctrl</kbd> + <kbd>O</kbd> abrir · <kbd>Ctrl</kbd> + <kbd>S</kbd> salvar · <kbd>Ctrl</kbd> + <kbd>,</kbd> configurações</p>
  </div>`;
}

async function renderPreview(force = false): Promise<void> {
  const tab = activeTab();
  if (!tab) {
    dom.previewArticle.innerHTML = "";
    return;
  }
  const key = `${tab.id}\u0000${tab.content}\u0000${state.lastAppliedMode}\u0000${state.viewMode}`;
  if (!force && key === previewKey) return;
  previewKey = key;
  const generation = ++previewGeneration;
  const article = dom.previewArticle;

  if (!tab.content.trim() && (state.viewMode !== "preview" || !dismissedEmptyTabs.has(tab.id))) {
    tab.outline = [];
    destroyBlockEditor();
  article.classList.remove("blocks-mode");
    article.innerHTML = emptyStateHtml(tab);
    hydrateIcons(article);
    if (state.sidebarPanel === "outline") renderSidebarPanels();
    return;
  }

  if (state.viewMode === "preview") {
    const focusReq = pendingBlockFocus;
    pendingBlockFocus = null;
    tab.outline = extractOutline(tab.content);
    if (state.sidebarPanel === "outline") renderSidebarPanels();
    await renderBlockEditor({
      container: article,
      source: tab.content,
      mode: state.lastAppliedMode,
      generation,
      isCurrent: () => generation === previewGeneration && article.isConnected,
      initialFocusIndex: focusReq?.index,
      initialCursorPos: focusReq?.cursor,
      triggerInitialInput: focusReq?.triggerInput,
      onRenderBlock: (el) => {
        el.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
          loadPreviewImage(img, tab.path, generation);
        });
        el.querySelectorAll<HTMLElement>("pre.hljs").forEach((pre) => {
          if (pre.querySelector(".code-copy")) return;
          pre.classList.add("code-block");
          const button = document.createElement("button");
          button.type = "button";
          button.className = "code-copy";
          button.dataset.copyCode = "true";
          button.textContent = "Copiar";
          pre.appendChild(button);
        });
        applyWikilinkStates(el);
      },
      onChange: (nextSource) => {
        const current = activeTab();
        if (!current || current.id !== tab.id) return;
        if (nextSource === current.content) return;
        pushUndoSnapshot(current, current.content);
        current.content = nextSource;
        syncDirty(current);
        current.outline = extractOutline(nextSource);
        previewKey = `${current.id}\u0000${current.content}\u0000${state.lastAppliedMode}\u0000${state.viewMode}`;
        if (dom.sourceEditor.value !== nextSource) {
          dom.sourceEditor.value = nextSource;
        }
        updateStatus();
        updateWindowTitle();
        scheduleAutoSave(current);
        renderSidebarPanels();
        scheduleSessionSave();
      },
    });
    return;
  }

  destroyBlockEditor();
  article.classList.remove("blocks-mode");
  const result = renderMarkdown(tab.content);
  article.innerHTML = result.html;
  tab.outline = result.outline;
  decoratePreview(article, tab, generation);
  hydrateIcons(article);
  if (state.sidebarPanel === "outline") renderSidebarPanels();
  void renderMermaidIn(
    article,
    state.lastAppliedMode,
    generation,
    () => generation === previewGeneration && article.isConnected,
  ).catch((error) => {
    console.error("Falha ao renderizar Mermaid:", error);
  });
}

function decoratePreview(article: HTMLElement, tab: Tab, generation: number): void {
  article.querySelectorAll<HTMLElement>(".fm-card").forEach((card) => {
    const toggle = card.querySelector<HTMLButtonElement>(".fm-toggle-btn");
    if (!toggle) return;
    toggle.addEventListener("click", (e) => {
      e.stopPropagation();
      const collapsed = card.classList.toggle("collapsed");
      toggle.textContent = collapsed ? "Mostrar" : "Ocultar";
    });
  });

  article.querySelectorAll<HTMLTableElement>("table").forEach((table) => {
    if (table.parentElement?.classList.contains("table-wrap")) return;
    const wrap = document.createElement("div");
    wrap.className = "table-wrap";
    wrap.tabIndex = 0;
    wrap.setAttribute("role", "region");
    wrap.setAttribute("aria-label", "Tabela com rolagem horizontal");
    table.replaceWith(wrap);
    wrap.appendChild(table);
  });

  article.querySelectorAll<HTMLElement>("pre.hljs").forEach((pre) => {
    pre.classList.add("code-block");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "code-copy";
    button.dataset.copyCode = "true";
    button.textContent = "Copiar";
    button.title = "Copiar código";
    button.setAttribute("aria-label", "Copiar bloco de código");
    pre.appendChild(button);
  });

  article.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
    loadPreviewImage(img, tab.path, generation);
  });

  applyWikilinkStates(article);
}

function loadPreviewImage(img: HTMLImageElement, basePath: string, generation: number): void {
  const rawSrc = (img.getAttribute("src") ?? "").trim();
  if (!rawSrc) return;

  const low = rawSrc.toLowerCase();
  if (low.startsWith("data:image/")) {
    img.classList.add("image-loaded");
    return;
  }
  if (low.startsWith("data:")) {
    img.classList.add("image-error");
    img.title = "Formato de imagem não suportado.";
    return;
  }
  if (/^(https?:)?\/\//i.test(rawSrc)) {
    const url = rawSrc.startsWith("//") ? `https:${rawSrc}` : rawSrc;
    img.referrerPolicy = "no-referrer";
    img.loading = "lazy";
    img.addEventListener("load", () => img.classList.add("image-loaded"), { once: true });
    img.addEventListener("error", () => {
      img.classList.add("image-error");
      img.title = `Não foi possível carregar imagem remota: ${url}`;
    }, { once: true });
    img.src = url;
    return;
  }
  if (!basePath) {
    img.title = "Salve o documento para carregar imagens locais.";
    return;
  }

  void AppService.ReadImageDataURL(basePath, rawSrc)
    .then((dataUrl) => {
      if (generation !== previewGeneration || !img.isConnected) return;
      img.src = dataUrl;
      img.classList.add("image-loaded");
    })
    .catch((error) => {
      if (generation !== previewGeneration || !img.isConnected) return;
      img.classList.add("image-error");
      img.title = `Não foi possível carregar “${rawSrc}”: ${errorMessage(error)}`;
    });
}

type WikilinkResolution = { kind: "tab"; tabId: string } | { kind: "file"; path: string } | null;

function resolveWikilink(rawTarget: string): WikilinkResolution {
  const target = rawTarget.trim();
  if (!target) return null;
  if (target.startsWith("#")) {
    const active = activeTab();
    return active ? { kind: "tab", tabId: active.id } : null;
  }
  const base = target.split("#")[0].split("^")[0].trim();
  if (!base) {
    const active = activeTab();
    return active ? { kind: "tab", tabId: active.id } : null;
  }
  const norm = base
    .replace(/\\/g, "/")
    .replace(/^\.?\//, "")
    .replace(/\.(md|markdown|mdown|mkd)$/i, "")
    .replace(/\/+$/g, "")
    .toLowerCase();
  if (!norm) return null;

  for (const tab of state.tabs) {
    if (tab.path) {
      const full = tab.path.replace(/\\/g, "/").toLowerCase();
      const noExt = full.replace(/\.(md|markdown|mdown|mkd)$/i, "");
      if (stripExtension(tab.title).toLowerCase() === norm || noExt === norm || noExt.endsWith("/" + norm)) {
        return { kind: "tab", tabId: tab.id };
      }
    } else if (stripExtension(tab.title).toLowerCase() === norm || tab.title.toLowerCase() === norm) {
      return { kind: "tab", tabId: tab.id };
    }
  }

  const active = activeTab();
  const activeDir = active ? active.doc?.dir || (active.path ? dirname(active.path) : "") : "";
  if (active?.path && activeDir && state.folderDir && normalizePathKey(state.folderDir) === normalizePathKey(activeDir)) {
    const entries = state.folderFiles;
    for (const entry of entries) {
      const rel = entry.rel.replace(/\\/g, "/").toLowerCase().replace(/\.(md|markdown|mdown|mkd)$/i, "");
      if (rel === norm) return { kind: "file", path: entry.path };
    }
    if (!norm.includes("/")) {
      for (const entry of entries) {
        if (stripExtension(entry.name).toLowerCase() === norm) return { kind: "file", path: entry.path };
      }
    }
  }
  return null;
}

function applyWikilinkStates(article: ParentNode): void {
  article.querySelectorAll<HTMLAnchorElement>("a.wikilink").forEach((anchor) => {
    const target = anchor.dataset.wikilink ?? "";
    const resolved = resolveWikilink(target);
    delete anchor.dataset.wikilinkTab;
    delete anchor.dataset.wikilinkPath;
    if (resolved?.kind === "tab") {
      anchor.classList.remove("unresolved");
      anchor.dataset.wikilinkTab = resolved.tabId;
      anchor.title = `Abrir “${target}”`;
    } else if (resolved?.kind === "file") {
      anchor.classList.remove("unresolved");
      anchor.dataset.wikilinkPath = resolved.path;
      anchor.title = `Abrir “${target}” (${basename(resolved.path)})`;
    } else {
      anchor.classList.add("unresolved");
      anchor.title = `“${target}” não encontrado nas abas abertas nem na pasta do documento`;
    }
  });
}

function refreshWikilinkStates(): void {
  applyWikilinkStates(dom.previewArticle);
}

function findAnchorElement(raw: string): HTMLElement | null {
  let decoded = raw.trim();
  if (!decoded) return null;
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // keep raw value
  }
  const article = dom.previewArticle;
  const candidates = [`h-${slugifyHeading(decoded)}`, decoded];
  for (const id of candidates) {
    const element = document.getElementById(id);
    if (element && article.contains(element)) return element as HTMLElement;
  }
  return null;
}

function scrollToAnchor(raw: string, announce = false): boolean {
  const element = findAnchorElement(raw);
  if (!element) {
    if (announce) showToast(`Título “${raw}” não encontrado neste documento.`, "info", 3200);
    return false;
  }
  element.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  return true;
}

async function scrollToAnchorWhenReady(raw: string): Promise<void> {
  if (scrollToAnchor(raw)) return;
  await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
  scrollToAnchor(raw, true);
}

async function handleWikilinkClick(anchor: HTMLAnchorElement): Promise<void> {
  const rawTarget = (anchor.dataset.wikilink ?? "").trim();
  if (!rawTarget) return;
  const hashIndex = rawTarget.indexOf("#");
  const section = hashIndex >= 0 ? rawTarget.slice(hashIndex + 1).trim() : "";
  const resolution = resolveWikilink(rawTarget);
  if (!resolution) {
    showToast(
      `Link não encontrado: “${rawTarget}”. Abra o arquivo de destino ou verifique se ele está na pasta do documento.`,
      "info",
      5600,
    );
    applyWikilinkStates(dom.previewArticle);
    return;
  }
  if (resolution.kind === "tab") {
    activateTab(resolution.tabId, state.viewMode === "source" ? "editor" : "none");
    if (section) await scrollToAnchorWhenReady(section);
    return;
  }
  const opened = await openPath(resolution.path);
  if (opened && section) await scrollToAnchorWhenReady(section);
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-1000px";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  textarea.remove();
  return ok;
}

async function copyCodeBlock(button: HTMLButtonElement): Promise<void> {
  const pre = button.closest("pre");
  const code = pre?.querySelector("code") ?? pre;
  const text = code?.textContent ?? "";
  const ok = await copyText(text);
  if (!ok) {
    showToast("Não foi possível copiar o código para a área de transferência.", "error");
    return;
  }
  button.textContent = "Copiado!";
  button.classList.add("copied");
  window.setTimeout(() => {
    if (!button.isConnected) return;
    button.textContent = "Copiar";
    button.classList.remove("copied");
  }, 1400);
}

async function followLink(rawHref: string): Promise<void> {
  const href = rawHref.trim();
  if (!href) return;
  if (href.startsWith("#")) {
    scrollToAnchor(href.slice(1), true);
    return;
  }
  if (/^(https?:|mailto:)/i.test(href)) {
    try {
      await AppService.OpenExternal(href);
    } catch (error) {
      showToast(`Não foi possível abrir o link: ${errorMessage(error)}`, "error");
    }
    return;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
    showToast("Este tipo de link não é suportado. Use http, https, mailto ou um arquivo Markdown relativo.", "info", 4400);
    return;
  }
  const tab = activeTab();
  if (!tab?.path) {
    showToast("Salve o documento antes de abrir links relativos: eles são resolvidos a partir da pasta do arquivo.", "info", 4800);
    return;
  }
  const hashIndex = href.indexOf("#");
  const section = hashIndex >= 0 ? href.slice(hashIndex + 1) : "";
  try {
    const targetPath = await AppService.ResolveRelativeFile(tab.path, href);
    const opened = await openPath(targetPath);
    if (opened && section) await scrollToAnchorWhenReady(section);
  } catch (error) {
    showToast(`Não foi possível abrir o link “${href}”: ${errorMessage(error)}`, "error", 5600);
  }
}

function handlePreviewClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  if (!target) return;
  const actionEl = target.closest<HTMLElement>("[data-preview-action]");
  if (actionEl) {
    event.preventDefault();
    const action = actionEl.dataset.previewAction;
    if (action === "start-writing") {
      enterPreviewWriting();
    } else if (action === "open-files") {
      void openFromDialog();
    }
    return;
  }
  const copyButton = target.closest<HTMLButtonElement>("[data-copy-code]");
  if (copyButton) {
    event.preventDefault();
    void copyCodeBlock(copyButton);
    return;
  }
  const wiki = target.closest<HTMLAnchorElement>("a.wikilink");
  if (wiki) {
    event.preventDefault();
    void handleWikilinkClick(wiki);
    return;
  }
  const anchor = target.closest<HTMLAnchorElement>("a[href]");
  if (!anchor || !dom.previewArticle.contains(anchor)) return;
  event.preventDefault();
  void followLink(anchor.getAttribute("href") ?? "");
}

async function goToHeading(id: string): Promise<void> {
  if (state.viewMode === "source") {
    state.viewMode = "preview";
    applyViewMode();
    updateStatus();
    scheduleSessionSave();
  }
  await renderPreview();
  const element = document.getElementById(id);
  if (element && dom.previewArticle.contains(element)) {
    element.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  }
}

// ---------- Rendering ----------

function scheduleAutoSave(tab: Tab): void {
  if (!state.settings.autoSave || !tab.path) return;
  window.clearTimeout(autoSaveTimer);
  const tabId = tab.id;
  autoSaveTimer = window.setTimeout(() => {
    const current = state.tabs.find((t) => t.id === tabId);
    if (!current || !current.dirty || !current.path || !state.settings.autoSave) return;
    void saveTab(current);
  }, 900);
}

function updateSidebarVisibility(): void {
  dom.app.classList.toggle("sidebar-hidden", !state.sidebarOpen);
  dom.sidebar.classList.toggle("collapsed", !state.sidebarOpen);
  dom.btnSidebar.setAttribute("aria-pressed", String(state.sidebarOpen));
  dom.btnSidebar.title = state.sidebarOpen ? "Ocultar sumário (Ctrl+\\)" : "Mostrar sumário (Ctrl+\\)";
  syncTabStripOverflow();
  window.setTimeout(() => syncTabStripOverflow(), 200);
}

function applyViewMode(): void {
  dom.app.dataset.view = state.viewMode;
  dom.viewPreview.hidden = state.viewMode === "source";
  dom.viewSource.hidden = state.viewMode !== "source";
  document.querySelectorAll<HTMLButtonElement>(".view-btn").forEach((button) => {
    const selected = button.dataset.view === state.viewMode;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
}

function setViewMode(mode: ViewMode, focus = true): void {
  const previous = state.viewMode;
  if (previous !== mode) {
    if (previous === "preview") destroyBlockEditor();
    state.viewMode = mode;
    applyViewMode();
    updateStatus();
    scheduleSessionSave();
    if (mode !== "source") {
      if (previous === "source") dom.viewPreview.scrollTop = 0;
      void renderPreview();
    }
  }
  if (mode === "source" && focus) focusSourceEditor();
}

let lastSlideTabIds = "";
let lastSlideActiveId = "";
let lastSlideRenderKey = "";
let activeSlideAnim: Animation | null = null;

function syncTabSlideFlushLeft(): void {
  const activeEl = dom.tabStripItems.querySelector<HTMLElement>(".top-tab.active");
  const flushLeft =
    Boolean(activeEl) &&
    state.sidebarOpen &&
    dom.btnTabScrollLeft.hidden &&
    dom.tabStrip.scrollLeft <= 2 &&
    activeEl === dom.tabStripItems.firstElementChild;
  dom.tabSlideBg.classList.toggle("is-flush-left", flushLeft);
}

function syncTabSlide(animate: boolean): void {
  const activeEl = dom.tabStripItems.querySelector<HTMLElement>(".top-tab.active");
  if (!activeEl) {
    activeSlideAnim?.cancel();
    activeSlideAnim = null;
    dom.tabSlideBg.classList.remove("is-ready");
    return;
  }
  const stripRect = dom.tabStrip.getBoundingClientRect();
  const activeRect = activeEl.getBoundingClientRect();
  const left = activeRect.left - stripRect.left + dom.tabStrip.scrollLeft;
  const width = activeRect.width;
  syncTabSlideFlushLeft();

  if (animate && !prefersReducedMotion() && dom.tabSlideBg.classList.contains("is-ready")) {
    const bgRect = dom.tabSlideBg.getBoundingClientRect();
    const fromLeft = bgRect.left - stripRect.left + dom.tabStrip.scrollLeft;
    const fromWidth = bgRect.width;
    activeSlideAnim?.cancel();
    activeSlideAnim = null;
    dom.tabSlideBg.style.transform = `translate3d(${left}px, 0, 0)`;
    dom.tabSlideBg.style.width = `${width}px`;
    if (Math.abs(fromLeft - left) > 0.5 || Math.abs(fromWidth - width) > 0.5) {
      const anim =
        Math.abs(fromWidth - width) < 0.5
          ? dom.tabSlideBg.animate(
              [{ transform: `translate3d(${fromLeft}px, 0, 0)` }, { transform: `translate3d(${left}px, 0, 0)` }],
              { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
            )
          : dom.tabSlideBg.animate(
              [
                { transform: `translate3d(${fromLeft}px, 0, 0)`, width: `${fromWidth}px` },
                { transform: `translate3d(${left}px, 0, 0)`, width: `${width}px` },
              ],
              { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
            );
      activeSlideAnim = anim;
      const clear = (): void => {
        if (activeSlideAnim === anim) activeSlideAnim = null;
      };
      anim.onfinish = clear;
      anim.oncancel = clear;
    }
  } else {
    activeSlideAnim?.cancel();
    activeSlideAnim = null;
    dom.tabSlideBg.style.transform = `translate3d(${left}px, 0, 0)`;
    dom.tabSlideBg.style.width = `${width}px`;
    dom.tabSlideBg.classList.add("is-ready");
  }
}

function syncTabStripOverflow(updateSlide = true): void {
  const strip = dom.tabStrip;
  const overflows = strip.scrollWidth > strip.clientWidth + 2;
  dom.btnTabScrollLeft.hidden = !overflows;
  dom.btnTabScrollRight.hidden = !overflows;
  if (overflows) {
    dom.btnTabScrollLeft.disabled = strip.scrollLeft <= 1;
    dom.btnTabScrollRight.disabled = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1;
  }
  strip.classList.toggle("is-scrolled-left", strip.scrollLeft > 2);
  syncTabSlideFlushLeft();
  if (updateSlide) syncTabSlide(false);
}

function renderDocLabel(): void {
  const currentTabIds = state.tabs.map((t) => t.id).join("\u0000");
  const renderKey = state.tabs.map((t) => `${t.id}\u0001${t.title}\u0001${t.dirty ? 1 : 0}`).join("\u0000");
  const shouldAnimate =
    currentTabIds === lastSlideTabIds && lastSlideActiveId !== "" && lastSlideActiveId !== state.activeId;
  lastSlideTabIds = currentTabIds;
  lastSlideActiveId = state.activeId;

  if (renderKey === lastSlideRenderKey && dom.tabStripItems.children.length === state.tabs.length) {
    Array.from(dom.tabStripItems.children).forEach((el, idx) => {
      const isActive = state.tabs[idx]?.id === state.activeId;
      el.classList.toggle("active", isActive);
      el.setAttribute("aria-selected", String(isActive));
    });
  } else {
    lastSlideRenderKey = renderKey;
    dom.tabStripItems.innerHTML = state.tabs
      .map((tab) => {
        const active = tab.id === state.activeId;
        const title = escapeHtml(tab.title || "Sem título");
        const dirty = tab.dirty ? `<span class="tab-dirty-dot" title="Alterações não salvas" aria-hidden="true"></span>` : "";
        return `<div class="top-tab${active ? " active" : ""}" role="tab" aria-selected="${active}" data-top-tab-id="${tab.id}" title="${escapeHtml(formatDisplayPath(tab.path) || tab.title)}">
          ${dirty}
          <span class="top-tab-title">${title}</span>
          <button type="button" class="top-tab-close" data-close-tab-id="${tab.id}" aria-label="Fechar aba ${title}" title="Fechar aba">×</button>
        </div>`;
      })
      .join("");
  }

  dom.tabStripItems.querySelector<HTMLElement>(".top-tab.active")?.scrollIntoView({
    behavior: "auto",
    inline: "nearest",
    block: "nearest",
  });
  syncTabStripOverflow(false);
  syncTabSlide(shouldAnimate);
}

function syncSidebarTabs(): void {
  dom.panelOutline.hidden = false;
}

function renderSidebarPanels(): void {
  const active = activeTab();
  let outlineHtml: string;
  if (!active) {
    outlineHtml = `<div class="panel-heading"><span>Sumário</span></div><p class="panel-empty">Nenhum documento aberto.</p>`;
  } else if (!active.content.trim()) {
    outlineHtml = `<div class="panel-heading"><span>Sumário</span></div><p class="panel-empty">Use títulos como <code># Título</code> para montar o sumário.</p>`;
  } else if (active.outline.length === 0) {
    outlineHtml = `<div class="panel-heading"><span>Sumário</span></div><p class="panel-empty">Nenhum título encontrado.</p>`;
  } else {
    outlineHtml = `<div class="panel-heading"><span>Sumário <span class="panel-count">${active.outline.length}</span></span></div>
      <div class="panel-list outline-list">${active.outline
        .map(
          (item) =>
            `<button type="button" class="outline-item" data-level="${Math.max(1, Math.min(6, item.level))}" data-heading-id="${escapeHtml(item.id)}" title="${escapeHtml(item.text)}">${escapeHtml(item.text)}</button>`,
        )
        .join("")}</div>`;
  }
  dom.panelOutline.innerHTML = outlineHtml;
  hydrateIcons(dom.panelOutline);
  syncSidebarTabs();
}

function updateDocHeader(): void {
  dom.docHeader.hidden = !state.settings.inlineTitle;
  const tab = activeTab();
  if (!tab) return;
  if (document.activeElement !== dom.docTitle) {
    dom.docTitle.textContent = tab.path ? stripExtension(tab.title) : tab.title;
  }
  if (tab.path) {
    const ext = tab.title.slice(stripExtension(tab.title).length) || ".md";
    const dir = tab.doc?.dir || dirname(tab.path);
    dom.docSubtitle.textContent = `${ext} · ${dir}`;
    dom.docSubtitle.title = tab.path;
    dom.docTitle.title = "Clique para renomear o arquivo";
  } else {
    dom.docSubtitle.textContent = "Rascunho não salvo · será salvo como Markdown (.md)";
    dom.docSubtitle.title = "";
    dom.docTitle.title = "Clique para dar um nome ao rascunho";
  }
}

function updateModeButton(): void {
  // Mode toggle is available inside the hamburger menu dropdown.
}

function updateDirtyDot(): void {
  renderDocLabel();
}

function updateWindowTitle(): void {
  const tab = activeTab();
  const title = tab ? `${tab.dirty ? "● " : ""}${tab.title || "Sem título"} — Graphite` : "Graphite";
  if (title === lastWindowTitle) return;
  lastWindowTitle = title;
  document.title = title;
  try {
    void WailsWindow.SetTitle(title).catch(() => undefined);
  } catch {
    // Running outside the Wails shell (plain browser preview).
  }
}

function updateStatusPosition(): void {
  if (state.viewMode !== "source") {
    dom.statusPosition.textContent = "";
    return;
  }
  const position = dom.sourceEditor.selectionStart ?? 0;
  const before = dom.sourceEditor.value.slice(0, position);
  const lines = before.split("\n");
  dom.statusPosition.textContent = `Ln ${lines.length}, Col ${lines[lines.length - 1].length + 1}`;
}

function updateStatus(): void {
  const tab = activeTab();
  if (!tab) return;
  let text = "Salvo";
  let kind: "clean" | "dirty" | "saved" = "saved";
  if (!tab.path) {
    text = tab.dirty ? "Rascunho não salvo" : "Novo documento";
    kind = tab.dirty ? "dirty" : "clean";
  } else if (tab.dirty) {
    text = "Alterações não salvas";
    kind = "dirty";
  }
  dom.statusState.textContent = text;
  dom.statusState.dataset.kind = kind;
  dom.statusPath.textContent = tab.path ? formatDisplayPath(tab.path) : tab.title || "Sem título";
  dom.statusPath.title = tab.path || "Documento ainda não salvo em disco";

  const words = countWords(tab.content);
  const chars = Array.from(tab.content).length;
  dom.statusCounts.textContent = `${words} ${words === 1 ? "palavra" : "palavras"} · ${chars} ${chars === 1 ? "caractere" : "caracteres"}`;

  const theme = currentTheme();
  const modeText =
    state.settings.mode === "system"
      ? `sistema (${state.lastAppliedMode === "dark" ? "escuro" : "claro"})`
      : state.lastAppliedMode === "dark"
        ? "escuro"
        : "claro";
  dom.statusTheme.textContent = `${theme?.name ?? "Graphite"} · ${modeText}`;
  updateDirtyDot();
  updateStatusPosition();
}

function loadActiveTabIntoEditor(): void {
  const tab = activeTab();
  if (!tab) return;
  const tabChanged = editorTabId !== tab.id;
  if (tabChanged || dom.sourceEditor.value !== tab.content) {
    dom.sourceEditor.value = tab.content;
    editorTabId = tab.id;
    if (tabChanged) {
      dom.sourceEditor.scrollTop = 0;
      dom.sourceEditor.scrollLeft = 0;
      tab.outline = extractOutline(tab.content);
    }
  }
}

function renderAll(deferPreview = false): void {
  updateSidebarVisibility();
  loadActiveTabIntoEditor();
  editorDirtyFlag = activeTab()?.dirty ?? false;
  renderDocLabel();
  renderSidebarPanels();
  updateDocHeader();
  applyViewMode();
  updateModeButton();
  updateStatus();
  updateWindowTitle();
  if (state.viewMode !== "source") {
    if (deferPreview) {
      window.requestAnimationFrame(() => {
        void renderPreview();
      });
    } else {
      void renderPreview();
    }
  }
}

// ---------- Application menu ----------

function toastError(error: unknown): void {
  console.error(error);
  const message = errorMessage(error);
  if (message) {
    showToast(message.charAt(0).toUpperCase() + message.slice(1), "error", 6200);
  }
}

function menuItemHtml(action: string, label: string, icon: string, shortcut = "", disabled = false): string {
  return `<button type="button" class="menu-item" role="menuitem" tabindex="-1" data-menu-action="${action}"${disabled ? " disabled" : ""}>
    <span class="menu-icon" data-icon="${icon}"></span>
    <span class="menu-label">${escapeHtml(label)}</span>
    ${shortcut ? `<span class="menu-shortcut">${shortcut}</span>` : ""}
  </button>`;
}

function buildMenuHtml(): string {
  const theme = currentTheme();
  const modes = theme?.modes ?? ["dark"];
  const bothModes = modes.includes("dark") && modes.includes("light");
  const targetMode = state.lastAppliedMode === "dark" ? "claro" : "escuro";
  const modeIcon = state.lastAppliedMode === "dark" ? "sun" : "moon";

  let html = "";
  html += menuItemHtml("palette", "Paleta de comandos…", "menu", "Ctrl+P");
  html += menuItemHtml("view-preview", "Modo Preview (Blocos)", "preview", "Ctrl+1");
  html += menuItemHtml("view-source", "Modo Fonte (Markdown)", "source", "Ctrl+2");
  html += menuItemHtml("view-reading", "Modo Leitura", "reading", "Ctrl+3");
  html += `<div class="menu-sep" role="separator"></div>`;
  html += menuItemHtml("new", "Nova aba", "new-file", "Ctrl+N");
  html += menuItemHtml("open", "Abrir…", "open", "Ctrl+O");
  html += menuItemHtml("save", "Salvar", "save", "Ctrl+S");
  html += menuItemHtml("save-as", "Salvar como…", "save-as", "Ctrl+Shift+S");
  html += menuItemHtml("close-tab", "Fechar aba", "close", "Ctrl+W");
  html += `<div class="menu-sep" role="separator"></div>`;
  html += menuItemHtml("import-theme", "Importar tema…", "palette");
  html += menuItemHtml("import-icon-pack", "Importar pacote de ícones…", "icons");
  html += menuItemHtml("import-font", "Importar fonte…", "type");
  html += `<div class="menu-sep" role="separator"></div>`;
  html += menuItemHtml("toggle-auto-save", `Auto-save: ${state.settings.autoSave ? "Ligado" : "Desligado"}`, "save");
  html += menuItemHtml("toggle-mode", `Alternar para modo ${targetMode}`, modeIcon, "", !bothModes);
  html += menuItemHtml("settings", "Configurações…", "settings", "Ctrl+,");
  return html;
}

function buildAppMenuEntries(): MenuEntry[] {
  const theme = currentTheme();
  const modes = theme?.modes ?? ["dark"];
  const bothModes = modes.includes("dark") && modes.includes("light");
  const targetMode = state.lastAppliedMode === "dark" ? "claro" : "escuro";
  const modeIcon = state.lastAppliedMode === "dark" ? "sun" : "moon";

  return [
    { label: "Paleta de comandos…", icon: "search", shortcut: "Ctrl+P", action: () => { closeMenu(false); openPalette(); } },
    { label: "Localizar…", icon: "search", shortcut: "Ctrl+F", action: () => { closeMenu(false); openFindBar({ replace: false }); } },
    { label: "Localizar e substituir…", icon: "rename", shortcut: "Ctrl+H", action: () => { closeMenu(false); openFindBar({ replace: true }); } },
    { type: "separator" },
    {
      label: "Modo Preview (Blocos)",
      icon: "preview",
      shortcut: "Ctrl+1",
      role: "menuitemradio",
      checked: state.viewMode === "preview",
      action: () => setViewMode("preview"),
    },
    {
      label: "Modo Fonte (Markdown)",
      icon: "source",
      shortcut: "Ctrl+2",
      role: "menuitemradio",
      checked: state.viewMode === "source",
      action: () => setViewMode("source", false),
    },
    {
      label: "Modo Leitura",
      icon: "reading",
      shortcut: "Ctrl+3",
      role: "menuitemradio",
      checked: state.viewMode === "reading",
      action: () => setViewMode("reading"),
    },
    {
      label: "Mostrar sumário",
      icon: "sidebar",
      shortcut: "Ctrl+\\",
      role: "menuitemcheckbox",
      checked: state.sidebarOpen,
      action: () => toggleSidebar(),
    },
    { type: "separator" },
    { label: "Nova aba", icon: "new-file", shortcut: "Ctrl+N", action: () => newTab() },
    { label: "Abrir…", icon: "open", shortcut: "Ctrl+O", action: () => { closeMenu(false); void openFromDialog(); } },
    { label: "Salvar", icon: "save", shortcut: "Ctrl+S", action: () => void saveActiveTab() },
    { label: "Salvar como…", icon: "save-as", shortcut: "Ctrl+Shift+S", action: () => { closeMenu(false); void saveActiveTab({ saveAs: true }); } },
    { label: "Fechar aba", icon: "close", shortcut: "Ctrl+W", action: () => { const t = activeTab(); if (t) void closeTab(t.id); } },
    { type: "separator" },
    {
      label: "Auto-save",
      icon: "save",
      role: "menuitemcheckbox",
      checked: Boolean(state.settings.autoSave),
      action: () => {
        const next = !state.settings.autoSave;
        return updateSettings({ autoSave: next })
          .then(() => showToast(next ? "Auto-save ligado." : "Auto-save desligado.", "info"))
          .catch(toastError);
      },
    },
    {
      label: `Alternar para modo ${targetMode}`,
      icon: modeIcon,
      disabled: !bothModes,
      action: () => toggleMode().catch(toastError),
    },
    { label: "Configurações…", icon: "settings", shortcut: "Ctrl+,", action: () => { closeMenu(false); openSettings(); } },
  ];
}

function openMenu(): void {
  if (state.menuOpen) return;
  state.menuOpen = true;
  dom.btnMenu.setAttribute("aria-expanded", "true");

  openPopupMenu({
    anchor: dom.btnMenu,
    align: "right",
    label: "Menu do aplicativo",
    className: "hamburger-dropdown",
    returnFocusTo: dom.btnMenu,
    keepOpen: true,
    getItems: buildAppMenuEntries,
    onClose: () => {
      state.menuOpen = false;
      dom.btnMenu.setAttribute("aria-expanded", "false");
    },
  });
}

function closeMenu(refocusButton = false): void {
  if (!state.menuOpen) return;
  closePopupMenu(refocusButton);
}

function toggleMenu(): void {
  if (state.menuOpen) closeMenu(true);
  else openMenu();
}

function moveMenuFocus(delta: number): void {
  const items = menuItems();
  if (items.length === 0) return;
  const active = document.activeElement;
  const current = items.indexOf(active as HTMLButtonElement);
  menuFocusIndex = (current + delta + items.length) % items.length;
  items[menuFocusIndex].focus({ preventScroll: true });
}

function handleMenuKeydown(event: KeyboardEvent): void {
  const items = menuItems();
  switch (event.key) {
    case "ArrowDown":
      event.preventDefault();
      moveMenuFocus(1);
      break;
    case "ArrowUp":
      event.preventDefault();
      moveMenuFocus(-1);
      break;
    case "Home":
      event.preventDefault();
      if (items[0]) items[0].focus({ preventScroll: true });
      break;
    case "End":
      event.preventDefault();
      if (items[items.length - 1]) items[items.length - 1].focus({ preventScroll: true });
      break;
    case "Escape":
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      break;
    case "Tab":
      event.preventDefault();
      closeMenu(true);
      break;
  }
}

async function toggleMode(): Promise<void> {
  const theme = currentTheme();
  const modes = theme?.modes ?? ["dark"];
  if (!(modes.includes("dark") && modes.includes("light"))) return;
  const next = state.lastAppliedMode === "dark" ? "light" : "dark";
  await updateSettings({ mode: next });
}

function handleMenuClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  if (!target) return;
  const item = target.closest<HTMLButtonElement>("[data-menu-action], [data-menu-path]");
  if (!item || item.disabled) return;
  const path = item.dataset.menuPath;
  const action = item.dataset.menuAction;
  closeMenu(false);
  if (path) {
    void openPath(path, { fromRecent: true });
    return;
  }
  if (action === "toggle-auto-save") {
    void updateSettings({ autoSave: !state.settings.autoSave }).catch(toastError);
    return;
  }
  if (action === "palette") {
    openPalette();
    return;
  }
  if (action === "view-preview") {
    setViewMode("preview");
    return;
  }
  if (action === "view-source") {
    setViewMode("source");
    return;
  }
  if (action === "view-reading") {
    setViewMode("reading");
    return;
  }
  switch (action) {
    case "new":
      newTab();
      break;
    case "open":
      void openFromDialog();
      break;
    case "save":
      void saveActiveTab();
      break;
    case "save-as":
      void saveActiveTab({ saveAs: true });
      break;
    case "close-tab": {
      const tab = activeTab();
      if (tab) void closeTab(tab.id);
      break;
    }
    case "import-theme":
      void importTheme().catch(toastError);
      break;
    case "import-icon-pack":
      void importIconPack().catch(toastError);
      break;
    case "import-font":
      void importFont().catch(toastError);
      break;
    case "toggle-mode":
      void toggleMode().catch(toastError);
      break;
    case "settings":
      openSettings();
      break;
  }
}

// ---------- Editor, inline title and navigation ----------

function scheduleOutlineUpdate(): void {
  if (outlineTimer) window.clearTimeout(outlineTimer);
  outlineTimer = window.setTimeout(() => {
    outlineTimer = 0;
    const tab = activeTab();
    if (!tab) return;
    tab.outline = extractOutline(tab.content);
    if (state.sidebarPanel === "outline") renderSidebarPanels();
  }, 180);
}

function handleSourceInput(): void {
  const tab = activeTab();
  if (!tab) return;
  tab.content = dom.sourceEditor.value;
  syncDirty(tab);
  if (editorDirtyFlag !== tab.dirty) {
    editorDirtyFlag = tab.dirty;
    renderDocLabel();
    if (state.sidebarPanel === "tabs") renderSidebarPanels();
  }
  updateStatus();
  updateWindowTitle();
  scheduleOutlineUpdate();
  scheduleSessionSave();
}

function handleEditorTabKey(event: KeyboardEvent): void {
  if (event.key !== "Tab" || event.ctrlKey || event.altKey || event.metaKey) return;
  event.preventDefault();
  const textarea = dom.sourceEditor;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  if (event.shiftKey) {
    const lineStart = textarea.value.lastIndexOf("\n", start - 1) + 1;
    const pair = textarea.value.slice(lineStart, lineStart + 2);
    let remove = 0;
    if (pair === "  ") remove = 2;
    else if (textarea.value[lineStart] === " " || textarea.value[lineStart] === "\t") remove = 1;
    if (remove > 0) {
      textarea.setRangeText("", lineStart, lineStart + remove, "preserve");
      const newStart = Math.max(lineStart, start - remove);
      const newEnd = Math.max(newStart, end - remove);
      textarea.setSelectionRange(newStart, newEnd);
      handleSourceInput();
    }
    return;
  }
  textarea.setRangeText("  ", start, end, "end");
  handleSourceInput();
}

function handleDocTitleFocus(): void {
  titleEditCancel = false;
  titleEditOriginal = dom.docTitle.textContent ?? "";
}

function handleDocTitleKeydown(event: KeyboardEvent): void {
  if (event.key === "Enter") {
    event.preventDefault();
    event.stopPropagation();
    dom.docTitle.blur();
  } else if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    titleEditCancel = true;
    dom.docTitle.textContent = titleEditOriginal;
    dom.docTitle.blur();
  }
}

function handleDocTitleBlur(): void {
  const tab = activeTab();
  if (!tab) return;
  if (titleEditCancel) {
    titleEditCancel = false;
    updateDocHeader();
    return;
  }
  const next = (dom.docTitle.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!next || next === titleEditOriginal.trim()) {
    updateDocHeader();
    return;
  }
  void commitRename(tab, next);
}

function toggleSidebar(): void {
  state.sidebarOpen = !state.sidebarOpen;
  updateSidebarVisibility();
  scheduleSessionSave();
}

function handlePanelAction(action: string): void {
  if (action === "toggle-auto-save") {
    void updateSettings({ autoSave: !state.settings.autoSave }).catch(toastError);
    return;
  }
  if (action === "palette") {
    openPalette();
    return;
  }
  if (action === "view-preview") {
    setViewMode("preview");
    return;
  }
  if (action === "view-source") {
    setViewMode("source");
    return;
  }
  if (action === "view-reading") {
    setViewMode("reading");
    return;
  }
  switch (action) {
    case "new-tab":
      newTab();
      break;
    case "open-files":
      void openFromDialog();
      break;
    case "refresh-files":
      void loadFolderFiles(true);
      break;
    case "clear-recents":
      updateRecentsCleared();
      showToast("Lista de arquivos recentes limpa.", "info", 2200);
      break;
  }
}

function handleSidebarClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  if (!target) return;
  const closeButton = target.closest<HTMLElement>("[data-close-tab-id]");
  if (closeButton) {
    event.preventDefault();
    event.stopPropagation();
    void closeTab(closeButton.dataset.closeTabId ?? "");
    return;
  }
  const tabButton = target.closest<HTMLElement>("[data-panel-tab-id]");
  if (tabButton) {
    activateTab(tabButton.dataset.panelTabId ?? "", state.viewMode === "source" ? "editor" : "none");
    return;
  }
  const recentButton = target.closest<HTMLElement>("[data-recent-path]");
  if (recentButton) {
    void openPath(recentButton.dataset.recentPath ?? "", { fromRecent: true });
    return;
  }
  const fileButton = target.closest<HTMLElement>("[data-open-path]");
  if (fileButton) {
    void openPath(fileButton.dataset.openPath ?? "");
    return;
  }
  const headingButton = target.closest<HTMLElement>("[data-heading-id]");
  if (headingButton) {
    void goToHeading(headingButton.dataset.headingId ?? "");
    return;
  }
  const actionButton = target.closest<HTMLElement>("[data-panel-action]");
  if (actionButton) {
    handlePanelAction(actionButton.dataset.panelAction ?? "");
  }
}

function handleSidebarTabClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  const button = target?.closest<HTMLButtonElement>(".switcher-btn");
  if (!button) return;
  const panel = button.dataset.panel;
  if (panel !== "tabs" && panel !== "files" && panel !== "outline") return;
  state.sidebarPanel = panel;
  if (!state.sidebarOpen) {
    state.sidebarOpen = true;
    updateSidebarVisibility();
  }
  renderSidebarPanels();
  scheduleSessionSave();
}

function handleSidebarTabKeydown(event: KeyboardEvent): void {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  const target = event.target as HTMLElement | null;
  const button = target?.closest<HTMLButtonElement>(".switcher-btn");
  if (!button) return;
  event.preventDefault();
  const sequence: SidebarPanel[] = ["tabs", "files", "outline"];
  const current = sequence.indexOf(state.sidebarPanel);
  const delta = event.key === "ArrowRight" ? 1 : -1;
  const next = sequence[(current + delta + sequence.length) % sequence.length];
  state.sidebarPanel = next;
  renderSidebarPanels();
  scheduleSessionSave();
  dom.sidebar.querySelector<HTMLButtonElement>(`.switcher-btn[data-panel="${next}"]`)?.focus({ preventScroll: true });
}

function handleViewButtonKeydown(event: KeyboardEvent): void {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  const target = event.target as HTMLElement | null;
  const button = target?.closest<HTMLButtonElement>(".view-btn");
  if (!button) return;
  event.preventDefault();
  const sequence: ViewMode[] = ["preview", "source", "reading"];
  const current = sequence.indexOf(state.viewMode);
  const delta = event.key === "ArrowRight" ? 1 : -1;
  const next = sequence[(current + delta + sequence.length) % sequence.length];
  setViewMode(next);
  dom.app.querySelector<HTMLButtonElement>(`.view-btn[data-view="${next}"]`)?.focus({ preventScroll: true });
}

function previewAppearancePatch(patch: Partial<Settings>): void {
  const previewSettings: Settings = { ...state.settings, ...patch };
  void applyAppearance(state.themes, state.iconPacks, state.fonts, previewSettings).catch(() => undefined);
}

function revertAppearancePreview(): void {
  void applyAppearance(state.themes, state.iconPacks, state.fonts, state.settings).catch(() => undefined);
}

function openPalette(): void {
  const tab = activeTab();
  const buildThemePage = (): PalettePage => ({
    title: "Trocar tema",
    placeholder: "Escolha um tema (preview ao vivo)…",
    onCancel: revertAppearancePreview,
    items: state.themes.map((theme) => {
      const supportedModes = theme.modes ?? ["dark"];
      const bothModes = supportedModes.includes("dark") && supportedModes.includes("light");
      const targetMode =
        state.settings.mode === "system" && bothModes
          ? "system"
          : supportedModes.includes(state.settings.mode)
            ? state.settings.mode
            : theme.defaultMode;
      return {
        id: `theme:${theme.id}`,
        label: theme.name,
        group: "Tema",
        keywords: `${theme.id} ${theme.description ?? ""}`,
        badge: theme.builtin ? "Interno" : "Importado",
        active: theme.id === state.settings.theme,
        onPreview: () => previewAppearancePatch({ theme: theme.id, mode: targetMode }),
        action: () => void updateSettings({ theme: theme.id, mode: targetMode }).catch(toastError),
      };
    }),
  });

  const buildIconPackPage = (): PalettePage => {
    const packs = [
      { id: "auto", label: "Automático (segue o tema)", badge: "Padrão" },
      { id: "sketch", label: "Graphite Sketch", badge: "Interno" },
      { id: "fluent", label: "Fluent", badge: "Interno" },
      ...state.iconPacks.map((p) => ({ id: p.id, label: p.name, badge: "Importado" })),
    ];
    return {
      title: "Trocar pacote de ícones",
      placeholder: "Escolha um pacote de ícones (preview ao vivo)…",
      onCancel: revertAppearancePreview,
      items: packs.map((p) => ({
        id: `pack:${p.id}`,
        label: p.label,
        group: "Ícones",
        badge: p.badge,
        active: state.settings.iconPack === p.id,
        onPreview: () => previewAppearancePatch({ iconPack: p.id }),
        action: () => void updateSettings({ iconPack: p.id }).catch(toastError),
      })),
    };
  };

  const buildUiFontPage = (): PalettePage => {
    const opts = [
      { id: "", label: "Padrão do tema", badge: "Tema" },
      ...BUILTIN_FONTS.filter((f) => f.id !== "" && (f.kind === "ui" || f.kind === "both")).map((f) => ({
        id: f.id,
        label: f.name,
        badge: f.hint,
      })),
      ...state.fonts.map((f) => ({ id: `custom:${f.id}`, label: f.name, badge: "Custom" })),
    ];
    return {
      title: "Fonte da interface",
      placeholder: "Escolha a fonte da interface (preview ao vivo)…",
      onCancel: revertAppearancePreview,
      items: opts.map((f) => ({
        id: `font-ui:${f.id || "default"}`,
        label: f.label,
        group: "Tipografia",
        badge: f.badge,
        active: state.settings.fontUi === f.id,
        onPreview: () => previewAppearancePatch({ fontUi: f.id }),
        action: () => void updateSettings({ fontUi: f.id }).catch(toastError),
      })),
    };
  };

  const buildMonoFontPage = (): PalettePage => {
    const cur = state.settings.fontMono === "jetbrains-mono" ? "" : state.settings.fontMono;
    const opts = [
      { id: "", label: "JetBrains Mono", badge: "Padrão" },
      ...BUILTIN_FONTS.filter((f) => f.kind === "mono" && f.id !== "jetbrains-mono").map((f) => ({
        id: f.id,
        label: f.name,
        badge: f.hint,
      })),
      ...state.fonts.map((f) => ({ id: `custom:${f.id}`, label: f.name, badge: "Custom" })),
    ];
    return {
      title: "Fonte do editor e código",
      placeholder: "Escolha a fonte monoespaçada (preview ao vivo)…",
      onCancel: revertAppearancePreview,
      items: opts.map((f) => ({
        id: `font-mono:${f.id || "default"}`,
        label: f.label,
        group: "Tipografia",
        badge: f.badge,
        active: cur === f.id,
        onPreview: () => previewAppearancePatch({ fontMono: f.id }),
        action: () => void updateSettings({ fontMono: f.id }).catch(toastError),
      })),
    };
  };

  const buildOutlinePage = (): PalettePage => ({
    title: "Ir para título",
    placeholder: "Filtrar títulos do documento…",
    items: (tab?.outline ?? []).map((item, idx) => ({
      id: `heading:${idx}:${item.id}`,
      label: item.text,
      group: "Sumário",
      badge: `H${item.level}`,
      action: () => {
        if (state.viewMode === "source") {
          setViewMode("preview", false);
        }
        window.setTimeout(() => {
          const el = dom.previewArticle.querySelector<HTMLElement>(`[id="${CSS.escape(item.id)}"]`);
          el?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
        }, 30);
      },
    })),
  });

  const buildFolderFilesPage = (): PalettePage => ({
    title: "Abrir arquivo da pasta",
    placeholder: "Filtrar arquivos Markdown…",
    items: state.folderFiles.map((f) => ({
      id: `file:${f.path}`,
      label: f.name,
      group: "Pasta",
      keywords: f.path,
      action: () => void openPath(f.path),
    })),
  });

  const buildAccentPage = (): PalettePage => {
    const cur = (state.settings.accentColor ?? "").toLowerCase();
    return {
      title: "Trocar cor primária",
      placeholder: "Escolha a cor de destaque (preview ao vivo)…",
      onCancel: revertAppearancePreview,
      items: ACCENT_PRESETS.map((p) => ({
        id: `accent:${p.id}`,
        label: p.name,
        group: "Cor",
        keywords: `${p.id} ${p.hex} primaria destaque accent`,
        badge: p.hex || "Tema",
        active: cur === p.hex,
        onPreview: () => previewAppearancePatch({ accentColor: p.hex }),
        action: () => void updateSettings({ accentColor: p.hex }).catch(toastError),
      })),
    };
  };

  const items: PaletteItem[] = [
    {
      id: "add-frontmatter",
      label: "Adicionar propriedades (Frontmatter)",
      group: "Editar",
      keywords: "frontmatter yaml propriedades metadata tags",
      action: () => {
        const current = activeTab();
        if (!current) return;
        const alreadyHas = /^---[ \t]*\n[\s\S]*?(?:\n|^)(?:---|\.\.\.)[ \t]*(?:\n|$)/.test(
          current.content.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n"),
        );
        if (!alreadyHas) {
          pushUndoSnapshot(current, current.content);
          current.content = `---\ntitle: \ntags: []\n---\n\n${current.content}`;
          syncDirty(current);
          if (dom.sourceEditor.value !== current.content) dom.sourceEditor.value = current.content;
          scheduleAutoSave(current);
          scheduleSessionSave();
        }
        dismissedEmptyTabs.add(current.id);
        pendingBlockFocus = { index: 0, cursor: 0 };
        setViewMode("preview");
        previewKey = "";
        dom.viewPreview.scrollTop = 0;
        void renderPreview(true);
      },
    },
    { id: "find", label: "Localizar…", group: "Editar", shortcut: "Ctrl+F", keywords: "buscar search find", action: () => openFindBar({ replace: false }) },
    { id: "replace", label: "Localizar e substituir…", group: "Editar", shortcut: "Ctrl+H", keywords: "replace trocar", action: () => openFindBar({ replace: true }) },
    { id: "switch-theme", label: "Trocar tema…", group: "Tema", keywords: "theme aparencia graphite fluent cores", children: buildThemePage },
    { id: "switch-accent", label: "Trocar cor primária…", group: "Tema", keywords: "accent cor primaria destaque color", children: buildAccentPage },
    { id: "switch-icons", label: "Trocar pacote de ícones…", group: "Tema", keywords: "icons sketch fluent", children: buildIconPackPage },
    { id: "switch-font-ui", label: "Trocar fonte da interface…", group: "Tipografia", keywords: "font letra ui", children: buildUiFontPage },
    { id: "switch-font-mono", label: "Trocar fonte de código…", group: "Tipografia", keywords: "font mono code", children: buildMonoFontPage },
    ...((tab?.outline.length ?? 0) > 0
      ? [{ id: "jump-heading", label: "Ir para título…", group: "Sumário", keywords: "# heading outline secao", children: buildOutlinePage }]
      : []),
    ...(state.folderFiles.length > 0
      ? [{ id: "quick-open-folder", label: "Abrir arquivo da pasta…", group: "Arquivo", keywords: "quick switcher nota", children: buildFolderFilesPage }]
      : []),
    { id: "new", label: "Nova nota", group: "Arquivo", shortcut: "Ctrl+N", action: () => newTab() },
    { id: "open", label: "Abrir arquivo…", group: "Arquivo", shortcut: "Ctrl+O", action: () => void openFromDialog() },
    { id: "save", label: "Salvar", group: "Arquivo", shortcut: "Ctrl+S", action: () => void saveActiveTab() },
    { id: "save-as", label: "Salvar como…", group: "Arquivo", shortcut: "Ctrl+Shift+S", action: () => void saveActiveTab({ saveAs: true }) },
    { id: "close-tab", label: "Fechar aba", group: "Arquivo", shortcut: "Ctrl+W", action: () => { if (tab) void closeTab(tab.id); } },
    {
      id: "rename",
      label: "Renomear arquivo",
      group: "Arquivo",
      action: () => {
        if (state.settings.inlineTitle && !dom.docHeader.hidden) {
          dom.docTitle.focus();
        } else {
          void saveActiveTab({ saveAs: true });
        }
      },
    },
    ...(tab?.path
      ? [
          {
            id: "copy-path",
            label: "Copiar caminho do arquivo",
            group: "Arquivo",
            action: () => {
              void navigator.clipboard?.writeText(tab.path);
              showToast("Caminho copiado.", "info");
            },
          },
        ]
      : []),
    { id: "undo", label: "Desfazer", group: "Editar", shortcut: "Ctrl+Z", action: () => undoActiveTab() },
    { id: "redo", label: "Refazer", group: "Editar", shortcut: "Ctrl+Y", action: () => redoActiveTab() },
    { id: "preview", label: "Modo Preview (Blocos)", group: "Exibir", shortcut: "Ctrl+1", active: state.viewMode === "preview", action: () => setViewMode("preview") },
    { id: "source", label: "Modo Fonte (Markdown)", group: "Exibir", shortcut: "Ctrl+2", active: state.viewMode === "source", action: () => setViewMode("source") },
    { id: "reading", label: "Modo Leitura", group: "Exibir", shortcut: "Ctrl+3", active: state.viewMode === "reading", action: () => setViewMode("reading") },
    { id: "sidebar", label: state.sidebarOpen ? "Recolher sumário" : "Expandir sumário", group: "Exibir", shortcut: "Ctrl+\\", action: () => toggleSidebar() },
    { id: "mode", label: "Alternar modo claro / escuro", group: "Tema", action: () => void toggleMode().catch(toastError) },
    { id: "mode-system", label: "Modo: Sistema", group: "Tema", active: state.settings.mode === "system", action: () => void updateSettings({ mode: "system" }).catch(toastError) },
    { id: "mode-light", label: "Modo: Claro", group: "Tema", active: state.settings.mode === "light", action: () => void updateSettings({ mode: "light" }).catch(toastError) },
    { id: "mode-dark", label: "Modo: Escuro", group: "Tema", active: state.settings.mode === "dark", action: () => void updateSettings({ mode: "dark" }).catch(toastError) },
    {
      id: "toggle-auto-save",
      label: "Alternar Auto-save",
      group: "Editor",
      active: Boolean(state.settings.autoSave),
      action: () => void updateSettings({ autoSave: !state.settings.autoSave }).catch(toastError),
    },
    {
      id: "toggle-inline-title",
      label: "Alternar título editável",
      group: "Editor",
      active: Boolean(state.settings.inlineTitle),
      action: () => void updateSettings({ inlineTitle: !state.settings.inlineTitle }).catch(toastError),
    },
    {
      id: "toggle-ligatures",
      label: "Alternar ligaduras tipográficas",
      group: "Tipografia",
      active: Boolean(state.settings.ligatures),
      action: () => void updateSettings({ ligatures: !state.settings.ligatures }).catch(toastError),
    },
    { id: "import-theme", label: "Importar tema (.zip)…", group: "Tema", action: () => void importTheme().catch(toastError) },
    { id: "import-icon-pack", label: "Importar pacote de ícones (.zip)…", group: "Tema", action: () => void importIconPack().catch(toastError) },
    { id: "import-font", label: "Importar fonte…", group: "Tipografia", action: () => void importFont().catch(toastError) },
    { id: "settings", label: "Abrir Configurações…", group: "App", shortcut: "Ctrl+,", action: () => openSettings() },
    ...state.tabs.map((t) => ({
      id: `tab:${t.id}`,
      label: t.title || "Sem título",
      group: "Aba",
      active: t.id === state.activeId,
      action: () => activateTab(t.id),
    })),
  ];
  openCommandPalette(items);
}

function handleGlobalKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented) return;
  const modifier = event.ctrlKey || event.metaKey;

  // Allow Ctrl+P / Ctrl+K to toggle-close the command palette when already open
  if (isCommandPaletteOpen() && modifier && !event.altKey) {
    const k = event.key.toLowerCase();
    if (k === "p" || (k === "k" && !event.shiftKey)) {
      event.preventDefault();
      closeCommandPalette({ restoreFocus: true, committed: false });
      return;
    }
  }

  if (document.querySelector(".modal-backdrop")) return;

  if (event.key === "F3") {
    event.preventDefault();
    if (event.shiftKey) findPrev();
    else findNext();
    return;
  }

  if (event.key === "Escape") {
    if (state.menuOpen) {
      event.preventDefault();
      closeMenu(true);
      return;
    }
    if (isFindBarOpen()) {
      event.preventDefault();
      closeFindBar();
      return;
    }
    return;
  }

  if (
    !modifier &&
    !event.altKey &&
    !state.menuOpen &&
    !isFindBarOpen() &&
    !isCommandPaletteOpen() &&
    isShowingEmptyStartScreen()
  ) {
    const activeEl = document.activeElement as HTMLElement | null;
    const inControl =
      activeEl &&
      (activeEl.tagName === "TEXTAREA" ||
        activeEl.tagName === "INPUT" ||
        activeEl.isContentEditable ||
        (activeEl.tagName === "BUTTON" && (event.key === " " || event.key === "Enter")));
    if (!inControl) {
      if (event.key === "Enter") {
        event.preventDefault();
        enterPreviewWriting("");
        return;
      }
      if (event.key.length === 1) {
        event.preventDefault();
        enterPreviewWriting(event.key);
        return;
      }
    }
  }
  if (!modifier || event.altKey) return;

  const key = event.key.toLowerCase();
  const isTabNavigation = event.key === "Tab" || event.key === "PageDown" || event.key === "PageUp";
  if (event.repeat && !isTabNavigation) return;

  const consume = (): void => {
    event.preventDefault();
    if (state.menuOpen) closeMenu(false);
  };

  if (key === "f" && !event.shiftKey) {
    consume();
    openFindBar({ replace: false });
    return;
  }
  if (key === "h" && !event.shiftKey) {
    consume();
    openFindBar({ replace: true });
    return;
  }

  if (key === "z" || (key === "y" && !event.shiftKey)) {
    const activeEl = document.activeElement as HTMLElement | null;
    const inEditable =
      activeEl &&
      (activeEl.tagName === "TEXTAREA" || activeEl.tagName === "INPUT" || activeEl.isContentEditable);
    if (!inEditable && state.viewMode !== "reading") {
      event.preventDefault();
      if (state.menuOpen) closeMenu(false);
      if (key === "y" || event.shiftKey) redoActiveTab();
      else undoActiveTab();
      return;
    }
  }
  if (key === "p" || (key === "k" && !event.shiftKey)) {
    consume();
    openPalette();
    return;
  }
  if (key === "s") {
    consume();
    void saveActiveTab({ saveAs: event.shiftKey });
    return;
  }
  if (key === "o" && !event.shiftKey) {
    consume();
    void openFromDialog();
    return;
  }
  if (key === "n" && !event.shiftKey) {
    consume();
    newTab();
    return;
  }
  if (key === "w" && !event.shiftKey) {
    consume();
    const tab = activeTab();
    if (tab) void closeTab(tab.id);
    return;
  }
  if (event.key === "Tab") {
    consume();
    cycleTab(event.shiftKey ? -1 : 1);
    return;
  }
  if (event.key === "PageDown" || event.key === "PageUp") {
    consume();
    if (state.tabs.length > 1) cycleTab(event.key === "PageDown" ? 1 : -1);
    return;
  }
  if (!event.shiftKey && (key === "1" || key === "2" || key === "3")) {
    consume();
    setViewMode(key === "1" ? "preview" : key === "2" ? "source" : "reading");
    return;
  }
  if (key === "," || event.code === "Comma") {
    consume();
    openSettings();
    return;
  }
  if (key === "\\" || event.code === "Backslash") {
    consume();
    toggleSidebar();
  }
}

// ---------- Event wiring ----------

function isImagePath(path: string): boolean {
  return /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(path.trim());
}

function imageAltFromPath(path: string): string {
  const name = basename(path);
  return stripExtension(name) || "imagem";
}

function insertMarkdownIntoActiveTab(snippet: string): void {
  const tab = activeTab();
  if (!tab) return;
  dismissedEmptyTabs.add(tab.id);
  if (state.viewMode === "reading") {
    state.viewMode = "preview";
    applyViewMode();
  }
  const activeEl = document.activeElement;
  if (state.viewMode === "source") {
    const ta = dom.sourceEditor;
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    const before = ta.value.slice(0, start);
    const after = ta.value.slice(end);
    const prefix = before && !before.endsWith("\n") ? "\n\n" : before && !before.endsWith("\n\n") ? "\n" : "";
    const suffix = after && !after.startsWith("\n") ? "\n\n" : "";
    const next = `${before}${prefix}${snippet}${suffix}${after}`;
    pushUndoSnapshot(tab, tab.content);
    tab.content = next;
    ta.value = next;
    const caret = before.length + prefix.length + snippet.length;
    ta.setSelectionRange(caret, caret);
    syncDirty(tab);
    tab.outline = extractOutline(next);
    previewKey = "";
    updateStatus();
    updateWindowTitle();
    scheduleAutoSave(tab);
    scheduleSessionSave();
    return;
  }
  if (activeEl instanceof HTMLTextAreaElement && activeEl.classList.contains("block-textarea")) {
    const start = activeEl.selectionStart ?? activeEl.value.length;
    const end = activeEl.selectionEnd ?? activeEl.value.length;
    const before = activeEl.value.slice(0, start);
    const after = activeEl.value.slice(end);
    const prefix = before && !before.endsWith("\n") ? "\n\n" : "";
    const suffix = after && !after.startsWith("\n") ? "\n\n" : "";
    activeEl.value = `${before}${prefix}${snippet}${suffix}${after}`;
    activeEl.dispatchEvent(new Event("input", { bubbles: true }));
    activeEl.blur();
    return;
  }
  const next = tab.content.trim() ? `${tab.content.replace(/\s+$/, "")}\n\n${snippet}\n` : `${snippet}\n`;
  pushUndoSnapshot(tab, tab.content);
  tab.content = next;
  if (dom.sourceEditor.value !== next) dom.sourceEditor.value = next;
  syncDirty(tab);
  tab.outline = extractOutline(next);
  previewKey = "";
  updateStatus();
  updateWindowTitle();
  scheduleAutoSave(tab);
  scheduleSessionSave();
  void renderPreview(true);
}

async function handleDroppedPaths(paths: string[]): Promise<void> {
  const unique = Array.from(new Set(paths.map((p) => p.trim()).filter(Boolean)));
  if (unique.length === 0) return;
  const images = unique.filter(isImagePath);
  const docs = unique.filter((p) => !isImagePath(p));

  for (const docPath of docs) {
    await openPath(docPath);
  }
  if (images.length === 0) return;
  const tab = activeTab();
  if (!tab) return;
  const snippets: string[] = [];
  for (const imgPath of images) {
    try {
      const rel = await AppService.ImportDroppedImage(tab.path, imgPath);
      snippets.push(`![${imageAltFromPath(imgPath)}](${rel})`);
    } catch (error) {
      showToast(`Não foi possível importar “${basename(imgPath)}”: ${errorMessage(error)}`, "error", 5200);
    }
  }
  if (snippets.length > 0) {
    insertMarkdownIntoActiveTab(snippets.join("\n\n"));
    showToast(
      snippets.length === 1 ? "Imagem inserida no documento." : `${snippets.length} imagens inseridas no documento.`,
      "success",
      2200,
    );
  }
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === "string" ? reader.result : "";
      const comma = res.indexOf(",");
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Falha ao ler imagem"));
    reader.readAsDataURL(file);
  });
}

async function handleImagePaste(event: ClipboardEvent): Promise<void> {
  if (document.querySelector(".modal-backdrop")) return;
  const activeEl = document.activeElement as HTMLElement | null;
  if (activeEl?.closest(".find-bar, .palette-panel, .fm-card")) return;

  const files: File[] = [];
  const items = event.clipboardData?.items;
  if (items) {
    for (const item of Array.from(items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
  }
  if (files.length === 0 && event.clipboardData?.files) {
    for (const f of Array.from(event.clipboardData.files)) {
      if (f.type.startsWith("image/") || isImagePath(f.name)) files.push(f);
    }
  }
  if (files.length === 0) return;

  event.preventDefault();
  const tab = activeTab();
  if (!tab) return;
  const snippets: string[] = [];
  for (const file of files) {
    try {
      const base64 = await readFileAsBase64(file);
      const mime = file.type || "image/png";
      const rel = await AppService.SaveClipboardImage(tab.path, mime, base64);
      const alt = file.name && file.name !== "image.png" ? stripExtension(file.name) : "imagem";
      snippets.push(`![${alt}](${rel})`);
    } catch (error) {
      showToast(`Não foi possível colar a imagem: ${errorMessage(error)}`, "error", 5200);
    }
  }
  if (snippets.length > 0) {
    insertMarkdownIntoActiveTab(snippets.join("\n\n"));
    showToast(
      snippets.length === 1 ? "Imagem colada no documento." : `${snippets.length} imagens coladas no documento.`,
      "success",
      2200,
    );
  }
}

function wireEvents(): void {
  if (eventsWired) return;

  dom.btnSidebar.addEventListener("click", () => toggleSidebar());
  dom.btnNewTab.addEventListener("click", () => newTab());
  dom.tabStrip.addEventListener(
    "wheel",
    (event) => {
      if (dom.tabStrip.scrollWidth <= dom.tabStrip.clientWidth + 2) return;
      const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      if (delta !== 0) {
        event.preventDefault();
        dom.tabStrip.scrollLeft += delta;
        syncTabStripOverflow();
      }
    },
    { passive: false },
  );
  dom.tabStrip.addEventListener("scroll", () => syncTabStripOverflow(false), { passive: true });
  dom.btnTabScrollLeft.addEventListener("click", () => {
    dom.tabStrip.scrollBy({ left: -200, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  });
  dom.btnTabScrollRight.addEventListener("click", () => {
    dom.tabStrip.scrollBy({ left: 200, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  });
  window.addEventListener("resize", () => syncTabStripOverflow(true));
  dom.tabStrip.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const closeBtn = target.closest<HTMLElement>("[data-close-tab-id]");
    if (closeBtn) {
      event.stopPropagation();
      void closeTab(closeBtn.dataset.closeTabId ?? "");
      return;
    }
    const tabEl = target.closest<HTMLElement>("[data-top-tab-id]");
    if (tabEl) {
      activateTab(tabEl.dataset.topTabId ?? "", state.viewMode === "source" ? "editor" : "none");
    }
  });
  dom.btnMenu.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleMenu();
  });

  // Frameless window controls
  document.getElementById("btn-win-min")?.addEventListener("click", () => {
    void WailsWindow.Minimise().catch(() => undefined);
  });
  document.getElementById("btn-win-max")?.addEventListener("click", () => {
    void WailsWindow.ToggleMaximise().catch(() => undefined);
  });
  document.getElementById("btn-win-close")?.addEventListener("click", () => {
    void WailsWindow.Close().catch(() => undefined);
  });
  document.getElementById("headerbar")?.addEventListener("dblclick", (event) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, .top-tab, .dropdown-menu, .hamburger-dropdown")) return;
    void WailsWindow.ToggleMaximise().catch(() => undefined);
  });

  dom.sidebar.addEventListener("click", handleSidebarClick);

  dom.docTitle.addEventListener("focus", handleDocTitleFocus);
  dom.docTitle.addEventListener("keydown", handleDocTitleKeydown);
  dom.docTitle.addEventListener("blur", handleDocTitleBlur);
  dom.docTitle.addEventListener("paste", (event) => {
    event.preventDefault();
    const text = event.clipboardData?.getData("text/plain") ?? "";
    const cleaned = text.replace(/\s+/g, " ").trim();
    if (cleaned) document.execCommand("insertText", false, cleaned);
  });
  dom.docTitle.addEventListener("drop", (event) => event.preventDefault());

  dom.sourceEditor.addEventListener("input", handleSourceInput);
  attachSlashMenu(dom.sourceEditor);
  dom.sourceEditor.addEventListener("keydown", handleEditorTabKey);
  dom.sourceEditor.addEventListener("keyup", updateStatusPosition);
  dom.sourceEditor.addEventListener("click", updateStatusPosition);
  dom.sourceEditor.addEventListener("select", updateStatusPosition);
  document.addEventListener("selectionchange", () => {
    if (document.activeElement === dom.sourceEditor) updateStatusPosition();
  });

  dom.previewArticle.addEventListener("click", handlePreviewClick);
  dom.viewPreview.addEventListener("click", (event) => {
    if (!isShowingEmptyStartScreen()) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("[data-preview-action], a, button, input, textarea, [contenteditable]")) return;
    enterPreviewWriting();
  });

  window.addEventListener("keydown", handleGlobalKeydown);
  // Drag-and-drop overlay & native Wails file drop handler
  let fileDragDepth = 0;
  const isFileDrag = (event: DragEvent): boolean =>
    Boolean(event.dataTransfer?.types && Array.from(event.dataTransfer.types).includes("Files"));
  window.addEventListener("dragenter", (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    fileDragDepth += 1;
    dom.fileDropOverlay.hidden = false;
  });
  window.addEventListener("dragover", (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
  });
  window.addEventListener("dragleave", (event) => {
    if (!isFileDrag(event)) return;
    fileDragDepth = Math.max(0, fileDragDepth - 1);
    if (fileDragDepth === 0) dom.fileDropOverlay.hidden = true;
  });
  window.addEventListener("drop", (event) => {
    event.preventDefault();
    fileDragDepth = 0;
    dom.fileDropOverlay.hidden = true;
  });
  Events.On("graphite:files-dropped", (ev: { data?: unknown }) => {
    fileDragDepth = 0;
    dom.fileDropOverlay.hidden = true;
    const raw = ev?.data;
    const paths = Array.isArray(raw) ? raw.filter((item): item is string => typeof item === "string") : [];
    if (paths.length > 0) {
      void handleDroppedPaths(paths);
    }
  });
  document.addEventListener("paste", (event) => {
    void handleImagePaste(event);
  });
  window.addEventListener("pagehide", flushSessionNow);
  window.addEventListener("blur", () => {
    if (sessionPending) flushSessionNow();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushSessionNow();
  });

  eventsWired = true;
}

// ---------- Startup ----------

function showBootScreen(message: string, isError: boolean, detail = ""): void {
  let screen = document.getElementById("boot-screen");
  if (!screen) {
    screen = document.createElement("div");
    screen.id = "boot-screen";
    screen.className = "boot-screen";
    document.body.appendChild(screen);
  }
  screen.dataset.state = isError ? "error" : "loading";
  screen.setAttribute("role", isError ? "alert" : "status");
  screen.innerHTML = `
    <div class="boot-card">
      <div class="boot-mark" aria-hidden="true">${iconSvg("logo")}</div>
      <div class="boot-title">Graphite</div>
      <p class="boot-message">${escapeHtml(message)}</p>
      ${detail ? `<pre class="boot-detail">${escapeHtml(detail)}</pre>` : ""}
      ${
        isError
          ? `<div class="boot-actions"><button type="button" class="btn btn-primary" data-boot-retry="true"><span>Tentar novamente</span></button></div>`
          : `<div class="boot-spinner" aria-hidden="true"></div>`
      }
    </div>`;
  screen.querySelector<HTMLButtonElement>("[data-boot-retry]")?.addEventListener("click", () => {
    void boot();
  });
}

function hideBootScreen(): void {
  document.getElementById("boot-screen")?.remove();
}

function customFontExists(choice: string, fonts: FontInfo[]): boolean {
  if (!choice.startsWith("custom:")) return false;
  const id = choice.slice("custom:".length);
  return fonts.some((font) => font.id === id);
}

function mergeThemes(imported: ThemeInfo[] | null | undefined): ThemeInfo[] {
  const builtins = builtinThemes;
  const seen = new Set(builtins.map((theme) => theme.id));
  const extra: ThemeInfo[] = [];
  for (const theme of imported ?? []) {
    if (!theme || !theme.id || seen.has(theme.id)) continue;
    seen.add(theme.id);
    extra.push(theme);
  }
  return [...builtins, ...extra];
}

function normalizeSettings(raw: Settings | null | undefined): Settings {
  const value = raw ?? ({} as Partial<Settings>);
  return {
    theme: typeof value.theme === "string" && value.theme ? value.theme : "graphite",
    mode: value.mode === "light" ? "light" : value.mode === "system" ? "system" : "dark",
    iconPack: typeof value.iconPack === "string" && value.iconPack ? value.iconPack : "auto",
    fontUi: typeof value.fontUi === "string" ? value.fontUi : "",
    fontMono: typeof value.fontMono === "string" ? value.fontMono : "",
    ligatures: value.ligatures !== false,
    inlineTitle: value.inlineTitle !== false,
    autoSave: value.autoSave === true,
    accentColor: typeof value.accentColor === "string" ? value.accentColor : "",
    recentFiles: cleanRecents(value.recentFiles ?? []),
  };
}

function normalizeSession(raw: SessionState | null | undefined): {
  tabs: SessionTab[];
  active: number;
  viewMode: ViewMode;
  sidebarOpen: boolean;
  sidebarPanel: SidebarPanel;
} {
  const viewMode: ViewMode =
    raw?.viewMode === "source" || raw?.viewMode === "reading" || raw?.viewMode === "preview"
      ? raw.viewMode
      : "preview";
  const sidebarPanel: SidebarPanel =
    raw?.sidebarPanel === "files" || raw?.sidebarPanel === "outline" || raw?.sidebarPanel === "tabs"
      ? raw.sidebarPanel
      : "tabs";
  return {
    tabs: Array.isArray(raw?.tabs) ? (raw?.tabs ?? []).filter((tab): tab is SessionTab => !!tab) : [],
    active: typeof raw?.active === "number" && Number.isFinite(raw.active) ? raw.active : 0,
    viewMode,
    sidebarOpen: raw?.sidebarOpen !== false,
    sidebarPanel,
  };
}

async function boot(): Promise<void> {
  showBootScreen("Preparando seu espaço de escrita…", false);
  try {
    initDom();
    const data = await AppService.GetBootstrap();
    const settings = normalizeSettings(data.settings);
    const themes = mergeThemes(data.themes);
    const iconPacks: IconPackInfo[] = [...(data.iconPacks ?? [])];
    const fonts: FontInfo[] = [...(data.fonts ?? [])].sort((a, b) =>
      a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }),
    );
    const session = normalizeSession(data.session);

    // Drop selections that point to themes, packs or fonts that no longer exist.
    if (!themes.some((theme) => theme.id === settings.theme)) settings.theme = "graphite";
    const knownPacks = new Set(["auto", "sketch", "fluent", ...iconPacks.map((pack) => pack.id)]);
    if (!knownPacks.has(settings.iconPack)) settings.iconPack = "auto";
    const validUi = settings.fontUi === "" || builtinUiFontStack(settings.fontUi) !== null || customFontExists(settings.fontUi, fonts);
    if (!validUi) settings.fontUi = "";
    const validMono =
      settings.fontMono === "" || builtinMonoFontStack(settings.fontMono) !== null || customFontExists(settings.fontMono, fonts);
    if (!validMono) settings.fontMono = "";

    state = {
      settings,
      themes,
      iconPacks,
      fonts,
      tabs: [],
      activeId: "",
      viewMode: "preview",
      sidebarOpen: session.sidebarOpen,
      sidebarPanel: session.sidebarPanel,
      folderFiles: [],
      folderDir: "",
      folderLoading: false,
      menuOpen: false,
      lastAppliedMode: "dark",
      boot: {
        appVersion: data.appVersion || "0.2.0",
        dataDir: data.dataDir || "",
        documentsDir: data.documentsDir || "",
      },
    };

    const applied = await applyAppearance(themes, iconPacks, fonts, settings);
    state.lastAppliedMode = applied.mode;
    if (settings.mode !== "system" && settings.mode !== applied.mode) settings.mode = applied.mode;

    try {
      window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
        if (state.settings.mode === "system") {
          void updateSettings({ mode: "system" }).catch(() => undefined);
        }
      });
    } catch {
      // matchMedia not available
    }

    const restored = await restoreTabs(session);
    state.tabs = restored.tabs;
    state.activeId = restored.activeId;

    const launchPaths = (data as { launchPaths?: string[] }).launchPaths ?? [];
    for (const lp of launchPaths) {
      if (lp && lp.trim()) {
        await openPath(lp.trim());
      }
    }

    renderAll();
    wireEvents();
    initFindBar({
      getViewMode: () => state.viewMode,
      getContent: () => activeTab()?.content ?? "",
      getSourceEditor: () => dom.sourceEditor,
      getPreviewArticle: () => dom.previewArticle,
      getEditorArea: () => dom.editorArea,
      applyPreviewReplace: (nextContent: string) => {
        const tab = activeTab();
        if (!tab || tab.content === nextContent) return;
        const prevScroll = dom.editorArea.scrollTop;
        pushUndoSnapshot(tab, tab.content);
        tab.content = nextContent;
        tab.dirty = tab.hasBaseline ? tab.content !== tab.savedContent : tab.content.length > 0;
        dom.sourceEditor.value = nextContent;
        previewKey = "";
        void renderPreview(true).then(() => {
          dom.editorArea.scrollTop = prevScroll;
          refreshFindBar();
        });
        updateStatus();
        scheduleAutoSave(tab);
      },
      pushSourceUndo: (prevContent: string) => {
        const tab = activeTab();
        if (tab) pushUndoSnapshot(tab, prevContent);
      },
      onSourceReplaced: () => {
        handleSourceInput();
      },
    });
    hideBootScreen();
    void loadFolderFiles();
    scheduleSessionSave(1800);

    const warnings = [...applied.warnings, ...restored.warnings];
    warnings.forEach((warning, index) => {
      window.setTimeout(() => showToast(warning, "info", 8000), 500 + index * 300);
    });
  } catch (error) {
    console.error("Falha ao iniciar o Graphite:", error);
    showBootScreen("Não foi possível iniciar o Graphite.", true, errorMessage(error));
  }
}

export async function startApp(): Promise<void> {
  if (!closeEventRegistered) {
    closeEventRegistered = true;
    Events.On("graphite:before-close", () => {
      void handleBeforeClose();
    });
  }
  await boot();
}




