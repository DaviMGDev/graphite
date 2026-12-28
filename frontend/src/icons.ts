// Semantic icon registry. Built-in "sketch" and "fluent" packs are generated
// from the same set of geometric paths; sketch adds a hand-drawn wobble and
// overdraw. Custom packs are imported (and sanitised) by the Go backend.

export const ICON_PATHS = {
  logo: '<path d="M3 12.68L3.12 12.38L7.58 6.74L16.26 4.08L21 11.92L20.8 16.72L17.82 19.54L17.28 19.8L6.8 19.92L3.98 17.88Z" stroke-linejoin="round"/><path d="M7.58 6.74L8.64 12.42L14.32 9.48L16.26 4.08M14.32 9.48L16.88 12.1L21 11.92M16.88 12.1L13.64 17.7L20.8 16.72M13.64 17.7L7.86 16.92L8.64 12.42M13.64 17.7L17.82 19.54M3.12 12.38L7.86 16.92L5.56 19.02" opacity=".72" stroke-linejoin="round"/>',
  "new-file": '<path d="M14 3.5H7A2 2 0 0 0 5 5.5v13A2 2 0 0 0 7 20.5h10a2 2 0 0 0 2-2V8.5z"/><path d="M14 3.5v5h5"/><path d="M12 11.5v6M9 14.5h6"/>',
  open: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v1"/><path d="M4 9.5h16.2a1 1 0 0 1 1 1.2l-1.6 7.1a2 2 0 0 1-2 1.6H6a2 2 0 0 1-2-2z"/>',
  save: '<path d="M5 3.5h11l3.5 3.5v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V5A1.5 1.5 0 0 1 5 3.5z"/><path d="M7.5 3.5v5h8v-5"/><path d="M7 13.5h10V20H7z"/>',
  "save-as": '<path d="M12 3.5H5A1.5 1.5 0 0 0 3.5 5v14A1.5 1.5 0 0 0 5 20.5h10a1.5 1.5 0 0 0 1.5-1.5v-4"/><path d="M8 7.5h5"/><path d="M13.8 17.3l.8-3 5-5a1.8 1.8 0 0 1 2.6 2.6l-5 5z"/><path d="M17.8 10.8l2.6 2.6"/>',
  settings: '<path d="M4 7h8.5M17 7h3M4 17h3M12.5 17H20"/><circle cx="15" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>',
  tabs: '<rect x="3" y="7" width="14" height="13" rx="2"/><path d="M7.5 4h10.5a2 2 0 0 1 2 2v10.5"/>',
  files: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  outline: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M15 4v16"/>',
  preview: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  source: '<path d="M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15"/>',
  reading: '<path d="M12 6.5C10 4.8 7 4.5 3.5 5.5v13c3.5-1 6.5-.7 8.5 1 2-1.7 5-2 8.5-1v-13c-3.5-1-6.5-.7-8.5 1z"/><path d="M12 6.5v13"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  "chevron-right": '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  "chevron-up": '<path d="M5.5 14.5 12 8l6.5 6.5"/>',
  "chevron-down": '<path d="M5.5 9.5 12 16l6.5-6.5"/>',
  "chevron-left": '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15.2 15.2 20.5 20.5"/>',
  rename: '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/>',
  trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5"/>',
  import: '<path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4 17v2a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 2-.8 2-1.8 0-.5-.2-.9-.4-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8h2A3.6 3.6 0 0 0 20.5 10c-.2-3.7-3.8-6.5-8.5-6.5z"/><circle cx="7.5" cy="11" r=".9"/><circle cx="10" cy="7.2" r=".9"/><circle cx="14.5" cy="7.2" r=".9"/><circle cx="17.3" cy="10.2" r=".9"/>',
  icons: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><circle cx="17" cy="7" r="3.5"/><path d="M7 13.5l4 6.5H3z"/><rect x="14" y="14" width="6" height="6" rx="1.2"/>',
  type: '<path d="M5 6V4.5h14V6M12 4.5v15M9 19.5h6"/>',
  check: '<path d="M4.5 12.5l5 5 10-11"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".9"/>',
  warning: '<path d="M12 3.8 21 19.5H3z"/><path d="M12 9.5v4.8"/><circle cx="12" cy="16.8" r=".8"/>',
  "external-link": '<path d="M13 4.5h6.5V11M19.5 4.5 11 13"/><path d="M19 14.5v4a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5h4"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
  "file-text": '<path d="M14 3.5H7A2 2 0 0 0 5 5.5v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/><path d="M14 3.5v5h5M8.5 12.5h7M8.5 15.5h7M8.5 9.5h2.5"/>',
  more: '<circle cx="5" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.1" fill="currentColor" stroke="none"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4.5v5h-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bolt: '<path d="M13 2.8 4.8 13.5H11L10 21.2l8.3-10.7H12z"/>',
  layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="12" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2.5"/>',
} as const;

export type IconName = keyof typeof ICON_PATHS;
export type BuiltinPack = "sketch" | "fluent";

const iconCache = new Map<string, string>();
let configured = false;
let customPacks: Record<string, Record<string, string | undefined>> = {};
let activePack = "sketch";
let configuredThemeDefault = "sketch";
let sketchSeed = 0;

/** Configures which pack resolves semantic icons. */
export function configureIcons(
  custom: Array<{ id: string; icons: { [key: string]: string | undefined } | null }>,
  selectedPack: string,
  themeDefaultPack: string,
) {
  customPacks = {};
  for (const pack of custom) {
    customPacks[pack.id] = pack.icons ?? {};
  }
  configuredThemeDefault = themeDefaultPack || "sketch";
  let resolved = selectedPack === "auto" ? configuredThemeDefault : selectedPack;
  if (!resolved) resolved = "sketch";
  activePack = resolved;
  configured = true;
}

export function currentIconPackId(): string {
  return activePack;
}

function fluentIcon(name: string): string {
  const paths = (ICON_PATHS as Record<string, string>)[name] ?? ICON_PATHS["file-text"];
  return `<svg viewBox="0 0 24 24" class="icon-svg icon-fluent" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
}

function sketchIcon(name: string): string {
  const paths = (ICON_PATHS as Record<string, string>)[name] ?? ICON_PATHS["file-text"];
  sketchSeed = (sketchSeed + 1) % 5;
  const uid = `gsk-${name}-${sketchSeed}-${++sketchCounter}`;
  const filter = `<defs><filter id="${uid}" x="-15%" y="-15%" width="130%" height="130%"><feTurbulence type="fractalNoise" baseFrequency="0.038" numOctaves="2" seed="${sketchSeed + 1}" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.55" xChannelSelector="R" yChannelSelector="G"/></filter></defs>`;
  return `<svg viewBox="0 0 24 24" class="icon-svg icon-sketch" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${filter}<g filter="url(#${uid})">${paths}</g><g opacity=".42" transform="translate(.42 .32) rotate(.8 12 12)">${paths}</g></svg>`;
}

let sketchCounter = 0;

function builtinSvg(pack: BuiltinPack, name: string): string {
  const cacheKey = `builtin:${pack}:${name}`;
  let hit = iconCache.get(cacheKey);
  if (!hit) {
    hit = pack === "fluent" ? fluentIcon(name) : sketchIcon(name);
    iconCache.set(cacheKey, hit);
  }
  return hit;
}

function resolveIcon(
  packs: Record<string, Record<string, string | undefined>>,
  selectedPack: string,
  themeDefaultPack: string,
  name: string,
): string {
  const resolved = selectedPack === "auto" ? themeDefaultPack || "sketch" : selectedPack;
  if (resolved === "sketch" || resolved === "fluent") return builtinSvg(resolved, name);
  const custom = packs[resolved];
  if (custom && typeof custom[name] === "string") return custom[name];
  const fallback: BuiltinPack = themeDefaultPack === "fluent" ? "fluent" : "sketch";
  return builtinSvg(fallback, name);
}

/** Returns the raw SVG markup for a semantic icon using the active pack. */
export function iconSvg(name: string): string {
  if (!configured) configureIcons([], "auto", "sketch");
  if (activePack === "sketch" || activePack === "fluent") return builtinSvg(activePack, name);
  const custom = customPacks[activePack];
  if (custom && typeof custom[name] === "string") return custom[name];
  const fallback: BuiltinPack = configuredThemeDefault === "fluent" ? "fluent" : "sketch";
  return builtinSvg(fallback, name);
}

/** Pure icon lookup used by Settings previews without changing global state. */
export function previewIconSvg(
  packs: Array<{ id: string; icons: { [key: string]: string | undefined } | null }>,
  selectedPack: string,
  themeDefaultPack: string,
  name: string,
): string {
  const map: Record<string, Record<string, string | undefined>> = {};
  for (const p of packs) map[p.id] = p.icons ?? {};
  return resolveIcon(map, selectedPack, themeDefaultPack, name);
}

/** Replaces the icon slot of every [data-icon] descendant with the current pack. */
export function hydrateIcons(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>("[data-icon]").forEach((el) => {
    const name = el.dataset.icon;
    if (!name) return;
    el.querySelectorAll(":scope > .icon-svg").forEach((n) => n.remove());
    const tpl = document.createElement("template");
    tpl.innerHTML = iconSvg(name);
    const svg = tpl.content.firstElementChild;
    if (svg) el.prepend(svg);
  });
}
