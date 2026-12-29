import type { Region, SearchResultItem } from "./types";
import { domainFromUrl, exaUserLocation, isAdultText } from "./utils";

interface ExaRawResult {
  title?: string | null;
  url?: string;
  publishedDate?: string | null;
  highlights?: string[];
  summary?: string;
  text?: string;
  score?: number;
}

export function isExaConfigured(): boolean {
  return Boolean(process.env.EXA_API_KEY);
}

export async function searchExa(
  query: string,
  numResults: number,
  region: Region,
  safeSearch: boolean
): Promise<SearchResultItem[]> {
  const apiKey = process.env.EXA_API_KEY;
  if (!apiKey) return [];

  const body: Record<string, unknown> = {
    query,
    numResults: Math.min(10, Math.max(1, numResults)),
    type: "auto",
    // Lightweight highlight snippets only. No full-text or summary extraction.
    contents: { highlights: { maxCharacters: 280 } },
  };
  const location = exaUserLocation(region);
  if (location) body.userLocation = location;

  const response = await fetch("https://api.exa.ai/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
    cache: "no-store",
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Exa search failed (${response.status}): ${text.slice(0, 200)}`);
  }

  const json = (await response.json()) as { results?: ExaRawResult[] };
  const items: SearchResultItem[] = [];
  for (const raw of json.results ?? []) {
    if (!raw.url) continue;
    const domain = domainFromUrl(raw.url);
    const title = (raw.title ?? "").trim() || domain;
    const snippet =
      (raw.highlights?.find((h) => typeof h === "string" && h.trim()) ?? raw.summary ?? raw.text ?? "")
        .toString()
        .trim() || `Web result from ${domain}`;
    if (safeSearch && isAdultText(raw.url, title, snippet)) continue;
    items.push({
      title,
      url: raw.url,
      domain,
      snippet,
      published_date: raw.publishedDate ?? null,
      source: "exa",
      score: typeof raw.score === "number" ? raw.score : undefined,
    });
  }
  return items;
}
