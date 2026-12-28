export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error);
}

export function basename(path: string): string {
  const trimmed = path.replace(/[\\/]+$/g, "");
  const parts = trimmed.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

export function dirname(path: string): string {
  const trimmed = path.replace(/[\\/]+$/g, "");
  const index = Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/"));
  if (index < 0) return "";
  if (index === 0) return trimmed.slice(0, 1);
  // Keep drive roots such as C:\ intact.
  if (index === 2 && trimmed[1] === ":") return trimmed.slice(0, 3);
  return trimmed.slice(0, index);
}

export function stripExtension(name: string): string {
  const index = name.lastIndexOf(".");
  return index > 0 ? name.slice(0, index) : name;
}

export function normalizePathKey(path: string): string {
  return path.replace(/\//g, "\\").toLowerCase();
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/u).length;
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Formats a full filesystem path for UI display without drive letters or user home prefixes. */
export function formatDisplayPath(fullPath: string): string {
  const cleaned = fullPath.trim().replace(/[\\/]+$/g, "");
  if (!cleaned) return "";
  const parts = cleaned.split(/[\\/]+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? cleaned;
  const file = parts[parts.length - 1];
  const parent = parts[parts.length - 2];
  // Avoid showing bare drive roots like "C:"
  if (/^[a-zA-Z]:$/.test(parent)) return file;
  return `${parent}/${file}`;
}

/** Formats a directory path for compact UI subtitles (parent folder name only). */
export function formatDisplayDir(fullPath: string): string {
  const dir = dirname(fullPath);
  if (!dir) return "";
  const parts = dir.split(/[\\/]+/).filter(Boolean);
  const last = parts[parts.length - 1] ?? "";
  if (/^[a-zA-Z]:$/.test(last)) return "";
  return last;
}
