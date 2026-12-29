#!/usr/bin/env node
// One-time seed: fetch real web results from Exa for 15 broad queries and upsert
// them into Supabase indexed_pages so PostgreSQL full-text search has real data.
//
// Usage: npm run seed
// Required env: EXA_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

function loadEnvFile() {
  const envPath = resolve(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return;
  const lines = readFileSync(envPath, "utf8").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = value;
  }
}
loadEnvFile();

const EXA_API_KEY = process.env.EXA_API_KEY;
const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!EXA_API_KEY || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing env vars. Need EXA_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const QUERIES = [
  // Technology
  "artificial intelligence latest developments",
  "semiconductor industry news",
  "cybersecurity threats and best practices",
  // Science
  "quantum computing research breakthroughs",
  "climate change science report",
  "space exploration missions news",
  // Programming
  "TypeScript best practices",
  "Next.js App Router guide",
  "PostgreSQL full text search tutorial",
  // Business
  "global markets and economy outlook",
  "startup funding and venture capital news",
  "remote work productivity research",
  // World news
  "world news today",
  "renewable energy transition news",
  "global health and medicine news",
];

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

async function searchExa(query) {
  const response = await fetch("https://api.exa.ai/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": EXA_API_KEY,
    },
    body: JSON.stringify({
      query,
      numResults: 10,
      type: "auto",
      contents: { highlights: { maxCharacters: 280 } },
    }),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Exa error ${response.status}: ${text.slice(0, 200)}`);
  }
  const json = await response.json();
  const rows = [];
  for (const item of json.results ?? []) {
    if (!item.url) continue;
    const domain = domainOf(item.url);
    const title = (item.title ?? "").trim() || domain;
    const snippet =
      (item.highlights ?? []).find((h) => typeof h === "string" && h.trim()) ||
      (item.summary ?? "").trim() ||
      `Web result from ${domain}`;
    rows.push({
      url: item.url,
      title,
      domain,
      snippet: String(snippet).slice(0, 600),
      published_date: item.publishedDate ?? null,
    });
  }
  return rows;
}

async function upsertPages(rows) {
  if (rows.length === 0) return 0;
  const response = await fetch(`${SUPABASE_URL}/rest/v1/indexed_pages?on_conflict=url`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(rows),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Supabase upsert failed ${response.status}: ${text.slice(0, 300)}`);
  }
  return rows.length;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  console.log(`Seeding indexed_pages from Exa with ${QUERIES.length} queries...`);
  const seen = new Set();
  let totalFetched = 0;
  let totalUpserted = 0;

  for (const [index, query] of QUERIES.entries()) {
    try {
      const rows = await searchExa(query);
      const unique = rows.filter((row) => {
        if (seen.has(row.url)) return false;
        seen.add(row.url);
        return true;
      });
      totalFetched += rows.length;
      totalUpserted += await upsertPages(unique);
      console.log(`[${index + 1}/${QUERIES.length}] "${query}" -> ${rows.length} results (${unique.length} new)`);
    } catch (error) {
      console.error(`[${index + 1}/${QUERIES.length}] "${query}" failed:`, error.message);
    }
    await sleep(350);
  }

  const countResponse = await fetch(`${SUPABASE_URL}/rest/v1/indexed_pages?select=id`, {
    method: "HEAD",
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      Prefer: "count=exact",
    },
  });
  const range = countResponse.headers.get("content-range");
  console.log(`Done. Fetched ${totalFetched} results, upserted ${totalUpserted}. indexed_pages total: ${range ?? "unknown"}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
