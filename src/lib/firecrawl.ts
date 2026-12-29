import { truncate } from "./utils";

export interface ExtractResult {
  title: string;
  markdown: string;
  source: "firecrawl" | "direct";
}

interface FirecrawlResponse {
  success?: boolean;
  markdown?: string;
  data?: {
    markdown?: string;
    metadata?: { title?: string; description?: string; sourceURL?: string; statusCode?: number };
  };
  error?: string;
}

export function isFirecrawlConfigured(): boolean {
  return Boolean(process.env.FIRECRAWL_API_KEY);
}

async function scrapeWithFirecrawl(url: string, apiKey: string): Promise<ExtractResult> {
  const response = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      url,
      formats: ["markdown"],
      onlyMainContent: true,
    }),
    signal: AbortSignal.timeout(25000),
    cache: "no-store",
  });

  const json = (await response.json().catch(() => ({}))) as FirecrawlResponse;
  if (!response.ok || json.success === false) {
    throw new Error(json.error || `Firecrawl scrape failed (${response.status})`);
  }
  const markdown = (json.data?.markdown ?? json.markdown ?? "").trim();
  if (!markdown) throw new Error("Firecrawl returned an empty document");
  const title = (json.data?.metadata?.title ?? "").trim();
  return {
    title: title || new URL(url).hostname.replace(/^www\./i, ""),
    markdown: truncate(markdown, 40000),
    source: "firecrawl",
  };
}

function decodeEntities(input: string): string {
  return input
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(parseInt(code, 10)));
}

function htmlToMarkdown(html: string): { title: string; markdown: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/\s+/g, " ").trim()) : "";
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<(h[1-6])[^>]*>/gi, "\n\n## ")
    .replace(/<\/(h[1-6])>/gi, "\n\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<(p|div|section|article|br)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const text = decodeEntities(body)
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .replace(/^\s+|\s+$/g, "");
  return { title, markdown: text };
}

async function fetchDirect(url: string): Promise<ExtractResult> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; KreativeSearchBot/1.0; +https://kreativesearch.app)",
      Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
    },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Could not fetch the page (${response.status})`);
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();
  const hostname = new URL(url).hostname.replace(/^www\./i, "");
  if (!contentType.includes("html")) {
    return { title: hostname, markdown: truncate(text.trim(), 40000), source: "direct" };
  }
  const { title, markdown } = htmlToMarkdown(text);
  if (!markdown) throw new Error("The page did not contain readable content");
  return { title: title || hostname, markdown: truncate(markdown, 40000), source: "direct" };
}

export async function extractPage(url: string): Promise<ExtractResult> {
  const apiKey = process.env.FIRECRAWL_API_KEY;
  if (apiKey) {
    try {
      return await scrapeWithFirecrawl(url, apiKey);
    } catch (error) {
      console.warn("Firecrawl scrape failed, using direct fetch fallback:", error instanceof Error ? error.message : error);
    }
  }
  return fetchDirect(url);
}
