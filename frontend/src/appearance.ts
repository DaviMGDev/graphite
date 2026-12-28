import * as AppService from "../bindings/github.com/DaviMGDev/graphite/appservice.js";
import type { FontInfo, IconPackInfo, Settings, ThemeInfo } from "../bindings/github.com/DaviMGDev/graphite/models.js";
import { configureIcons, hydrateIcons } from "./icons.js";
import {
  DEFAULT_FALLBACK_MONO,
  DEFAULT_FALLBACK_UI,
  builtinMonoFontStack,
  builtinUiFontStack,
  customFontStack,
} from "./themes.js";
import { errorMessage } from "./util.js";

export interface AppliedAppearance {
  theme: ThemeInfo;
  mode: "dark" | "light";
  warnings: string[];
}

const loadedFonts = new Set<string>();
const loadingFonts = new Map<string, Promise<void>>();

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64.trim());
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function ensureCustomFont(fontId: string): Promise<void> {
  if (loadedFonts.has(fontId)) return;
  let pending = loadingFonts.get(fontId);
  if (!pending) {
    pending = (async () => {
      const bytes = base64ToBytes(await AppService.ReadFont(fontId));
      const face = new FontFace(`Graphite Custom ${fontId}`, bytes, { style: "normal", weight: "100 900" });
      await face.load();
      document.fonts.add(face);
      loadedFonts.add(fontId);
    })().finally(() => {
      loadingFonts.delete(fontId);
    });
    loadingFonts.set(fontId, pending);
  }
  await pending;
}

async function resolveCustomFontChoice(
  choice: string,
  fonts: FontInfo[],
  kind: "ui" | "mono",
  warnings: string[],
): Promise<string | null> {
  if (!choice.startsWith("custom:")) return null;
  const id = choice.slice("custom:".length);
  const info = fonts.find((font) => font.id === id);
  if (!info) {
    warnings.push(`A fonte personalizada selecionada não existe mais; usando a fonte padrão.`);
    return null;
  }
  try {
    await ensureCustomFont(id);
  } catch (error) {
    warnings.push(`Não foi possível carregar a fonte “${info.name}”: ${errorMessage(error)}`);
    return null;
  }
  return customFontStack(id, kind === "ui" ? DEFAULT_FALLBACK_UI : DEFAULT_FALLBACK_MONO);
}

function applyThemeCss(css: string): void {
  let style = document.getElementById("graphite-theme-style") as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = "graphite-theme-style";
    document.head.appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;
}

export function resolveTheme(themes: ThemeInfo[], themeId: string): ThemeInfo {
  return themes.find((theme) => theme.id === themeId) ?? themes.find((theme) => theme.id === "graphite") ?? themes[0];
}

export function systemPrefersDark(): boolean {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return true;
  }
}

export function resolveThemeMode(theme: ThemeInfo, wanted: string): "dark" | "light" {
  const modes = theme.modes ?? [];
  if (wanted === "system") {
    const preferred = systemPrefersDark() ? "dark" : "light";
    if (modes.includes(preferred)) return preferred;
    return modes.includes("dark") ? "dark" : "light";
  }
  if (wanted === "light" && modes.includes("light")) return "light";
  if (wanted === "dark" && modes.includes("dark")) return "dark";
  if (theme.defaultMode === "light" && modes.includes("light")) return "light";
  if (theme.defaultMode === "dark" && modes.includes("dark")) return "dark";
  return modes.includes("light") ? "light" : "dark";
}

function relativeLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function computeTextOnAccent(hex: string): "#111111" | "#ffffff" {
  return relativeLuminance(hex) > 0.194 ? "#111111" : "#ffffff";
}

/** Applies theme CSS, mode, icon pack, fonts, accent color and ligature preferences to the DOM. */
export async function applyAppearance(
  themes: ThemeInfo[],
  iconPacks: IconPackInfo[],
  fonts: FontInfo[],
  settings: Settings,
): Promise<AppliedAppearance> {
  const warnings: string[] = [];
  const theme = resolveTheme(themes, settings.theme);
  const mode = resolveThemeMode(theme, settings.mode);
  const root = document.documentElement;

  applyThemeCss(theme.css);
  root.dataset.theme = theme.id;
  root.dataset.mode = mode;
  root.dataset.ligatures = settings.ligatures ? "on" : "off";

  const customAccent = /^#[0-9a-fA-F]{6}$/.test(settings.accentColor ?? "")
    ? settings.accentColor.toLowerCase()
    : "";
  if (customAccent) {
    const lum = relativeLuminance(customAccent);
    const hover =
      mode === "dark"
        ? lum > 0.85
          ? `color-mix(in srgb, ${customAccent} 82%, #000000)`
          : `color-mix(in srgb, ${customAccent} 84%, #ffffff)`
        : lum < 0.08
          ? `color-mix(in srgb, ${customAccent} 82%, #ffffff)`
          : `color-mix(in srgb, ${customAccent} 84%, #000000)`;
    root.style.setProperty("--accent", customAccent);
    root.style.setProperty("--accent-hover", hover);
    root.style.setProperty("--accent-soft", `color-mix(in srgb, ${customAccent} ${mode === "dark" ? "16%" : "12%"}, transparent)`);
    root.style.setProperty("--accent-border", `color-mix(in srgb, ${customAccent} ${mode === "dark" ? "55%" : "45%"}, transparent)`);
    root.style.setProperty("--text-on-accent", computeTextOnAccent(customAccent));
    root.dataset.customAccent = "on";
  } else {
    root.style.removeProperty("--accent");
    root.style.removeProperty("--accent-hover");
    root.style.removeProperty("--accent-soft");
    root.style.removeProperty("--accent-border");
    root.style.removeProperty("--text-on-accent");
    delete root.dataset.customAccent;
  }

  configureIcons(iconPacks, settings.iconPack, theme.defaultIconPack || "sketch");

  // UI font: empty means "theme default", handled by the theme's --font-ui token.
  let uiStack: string | null = null;
  if (settings.fontUi !== "") {
    uiStack = builtinUiFontStack(settings.fontUi);
    if (!uiStack) uiStack = await resolveCustomFontChoice(settings.fontUi, fonts, "ui", warnings);
  }
  if (uiStack) root.style.setProperty("--font-ui", uiStack);
  else root.style.removeProperty("--font-ui");

  // Mono font: empty or jetbrains-mono both resolve to the bundled JetBrains Mono.
  let monoStack: string | null = null;
  if (settings.fontMono === "" || settings.fontMono === "jetbrains-mono") {
    monoStack = builtinMonoFontStack("jetbrains-mono");
  } else {
    monoStack = await resolveCustomFontChoice(settings.fontMono, fonts, "mono", warnings);
  }
  if (monoStack) root.style.setProperty("--font-mono", monoStack);
  else root.style.removeProperty("--font-mono");

  hydrateIcons(document);
  return { theme, mode, warnings };
}

export function preloadCustomFont(fontId: string): Promise<void> {
  return ensureCustomFont(fontId);
}
