import type { Region, UserSettings } from "./types";

export const DEFAULT_SETTINGS: UserSettings = {
  safe_search: true,
  results_per_page: 10,
  open_in_new_tab: true,
  region: "global",
  cache_preference: "cache_first",
};

export function normalizeQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, " ");
}

export function domainFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === "number" ? value : parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

export function cleanForLike(value: string): string {
  return value.replace(/[\\%_,()*]/g, " ").replace(/\s+/g, " ").trim();
}

const ADULT_KEYWORDS = ["porn", "xxx", "hentai", "nsfw", "escort", "milf", "xvideos"];

export function isAdultText(...parts: Array<string | null | undefined>): boolean {
  const joined = parts.filter(Boolean).join(" ").toLowerCase();
  return ADULT_KEYWORDS.some((word) => joined.includes(word));
}

export function isRegion(value: unknown): value is Region {
  return value === "global" || value === "uk" || value === "us" || value === "eu";
}

export function isSafeUserSettings(value: unknown): value is Partial<UserSettings> {
  return typeof value === "object" && value !== null;
}

export function sanitizeSettings(input: Record<string, unknown>, base: UserSettings = DEFAULT_SETTINGS): UserSettings {
  return {
    safe_search: typeof input.safe_search === "boolean" ? input.safe_search : base.safe_search,
    results_per_page: [10, 20, 30].includes(Number(input.results_per_page))
      ? Number(input.results_per_page)
      : base.results_per_page,
    open_in_new_tab:
      typeof input.open_in_new_tab === "boolean" ? input.open_in_new_tab : base.open_in_new_tab,
    region: isRegion(input.region) ? input.region : base.region,
    cache_preference:
      input.cache_preference === "bypass" || input.cache_preference === "cache_first"
        ? input.cache_preference
        : base.cache_preference,
  };
}

export function exaUserLocation(region: Region): string | undefined {
  switch (region) {
    case "us":
      return "US";
    case "uk":
      return "GB";
    case "eu":
      return "DE";
    default:
      return undefined;
  }
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function stripMarkdown(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^[#>\-*+\s]+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
