export const HISTORY_KEY = "kreativesearch.history.v1";
export const SETTINGS_KEY = "kreativesearch.settings.v1";
const MAX_HISTORY = 12;

export function getLocalHistory(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  } catch {
    return [];
  }
}

export function addLocalHistory(query: string): string[] {
  const trimmed = query.trim();
  if (!trimmed || typeof window === "undefined") return [];
  const existing = getLocalHistory().filter((item) => item.toLowerCase() !== trimmed.toLowerCase());
  const next = [trimmed, ...existing].slice(0, MAX_HISTORY);
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // storage may be unavailable (private mode)
  }
  return next;
}

export function clearLocalHistory(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore
  }
}
