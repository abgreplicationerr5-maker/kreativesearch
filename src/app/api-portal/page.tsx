"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Code2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Terminal,
  Trash2,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import type { ApiKeyPublic, ApiScope } from "@/lib/types";
import { formatDate } from "@/lib/utils";

type EndpointKey = "search" | "suggest" | "extract";
type CodeLang = "curl" | "typescript" | "python";

const ALL_SCOPES: ApiScope[] = ["search", "suggest", "extract"];
const PLAYGROUND_KEY_STORAGE = "kreativesearch.playground_key";

const ENDPOINTS: Record<
  EndpointKey,
  { method: "GET" | "POST"; path: string; scope: ApiScope; title: string; description: string; params: string }
> = {
  search: {
    method: "GET",
    path: "/api/v1/search",
    scope: "search",
    title: "Web Search",
    description: "Cache-first web search. Returns cache_status, latency_ms, remaining_quota and ranked results.",
    params: "q · limit (1–10)",
  },
  suggest: {
    method: "GET",
    path: "/api/v1/suggest",
    scope: "suggest",
    title: "Suggest",
    description: "Instant autocomplete suggestions from search_cache queries and indexed page titles.",
    params: "q (prefix)",
  },
  extract: {
    method: "POST",
    path: "/api/v1/extract",
    scope: "extract",
    title: "Extract",
    description: "Clean markdown extraction. Checks indexed_pages cache first, then scrapes with Firecrawl.",
    params: 'body { "url" }',
  },
};

const RESPONSE_HEADER_NAMES = [
  "x-ratelimit-limit",
  "x-ratelimit-remaining",
  "x-ratelimit-reset",
  "x-quota-limit",
  "x-quota-remaining",
  "x-cache",
  "retry-after",
  "content-type",
];

interface PlaygroundResult {
  status: number;
  statusText: string;
  durationMs: number;
  method: string;
  url: string;
  headers: Array<{ name: string; value: string }>;
  body: string;
  ok: boolean;
  networkError?: string;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
}

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        const ok = await copyText(text);
        if (ok) {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        }
      }}
      className="inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-2 py-1 font-mono text-[11px] text-muted transition-colors hover:border-zinc-300 hover:text-ink"
    >
      {copied ? (
        <Check className="h-3 w-3 text-emerald-600" strokeWidth={1.75} />
      ) : (
        <Copy className="h-3 w-3" strokeWidth={1.75} />
      )}
      {copied ? "Copied" : label}
    </button>
  );
}

function buildEndpointUrl(origin: string, endpoint: EndpointKey, query: string, limit: number, url: string): string {
  if (endpoint === "search") {
    return `${origin}/api/v1/search?q=${encodeURIComponent(query)}&limit=${limit}`;
  }
  if (endpoint === "suggest") {
    return `${origin}/api/v1/suggest?q=${encodeURIComponent(query)}`;
  }
  void url;
  return `${origin}/api/v1/extract`;
}

function buildSnippets(
  origin: string,
  endpoint: EndpointKey,
  query: string,
  limit: number,
  extractUrl: string,
  apiKey: string
): Record<CodeLang, string> {
  const key = apiKey.trim() || "ks_live_YOUR_API_KEY";
  const url = buildEndpointUrl(origin, endpoint, query, limit, extractUrl);

  if (endpoint === "search" || endpoint === "suggest") {
    return {
      curl: `curl -s "${url}" \\\n  -H "Authorization: Bearer ${key}"`,
      typescript: `const res = await fetch("${url}", {
  headers: {
    Authorization: "Bearer ${key}",
  },
});

const data = await res.json();
console.log(data);`,
      python: `import requests

res = requests.get(
    "${url}",
    headers={"Authorization": "Bearer ${key}"},
    timeout=30,
)
data = res.json()
print(data)`,
    };
  }

  return {
    curl: `curl -s -X POST "${url}" \\\n  -H "Authorization: Bearer ${key}" \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify({ url: extractUrl })}'`,
    typescript: `const res = await fetch("${url}", {
  method: "POST",
  headers: {
    Authorization: "Bearer ${key}",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ url: "${extractUrl}" }),
});

const data = await res.json();
console.log(data);`,
    python: `import requests

res = requests.post(
    "${url}",
    headers={
        "Authorization": "Bearer ${key}",
        "Content-Type": "application/json",
    },
    json=${JSON.stringify({ url: extractUrl }).replace(/true/g, "True").replace(/false/g, "False")},
    timeout=60,
)
data = res.json()
print(data)`,
  };
}

function QuotaBar({ used, limit }: { used: number; limit: number }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const tone = pct >= 90 ? "bg-red-500" : "bg-ink";
  return (
    <div className="w-full max-w-xs">
      <div className="mb-1.5 flex items-baseline justify-between gap-3 font-mono text-[12px] tabular-nums">
        <span className="text-muted">
          <span className="text-ink">{used}</span> / {limit} today
        </span>
        <span className="text-muted">{pct}%</span>
      </div>
      <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-100">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className={`h-full rounded-full ${tone}`}
        />
      </div>
    </div>
  );
}

function MethodTag({ method }: { method: "GET" | "POST" }) {
  return method === "GET" ? (
    <span className="inline-flex w-11 justify-center rounded-md border border-line bg-paper px-1.5 py-0.5 font-mono text-[10px] font-medium leading-4 text-ink">
      GET
    </span>
  ) : (
    <span className="inline-flex w-11 justify-center rounded-md bg-ink px-1.5 py-0.5 font-mono text-[10px] font-medium leading-4 text-white">
      POST
    </span>
  );
}

function UnderlineTabs<T extends string>({
  id,
  options,
  value,
  onChange,
}: {
  id: string;
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex gap-5 border-b border-line">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={`relative -mb-px pb-2.5 text-sm font-medium transition-colors ${
              active ? "text-ink" : "text-muted hover:text-ink"
            }`}
          >
            {option.label}
            {active && (
              <motion.span
                layoutId={`tab-underline-${id}`}
                className="absolute inset-x-0 -bottom-px h-px bg-ink"
                transition={{ type: "spring", stiffness: 520, damping: 40 }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export default function ApiPortalPage() {
  const { user, authReady, getAccessToken, toast } = useApp();

  const [keys, setKeys] = useState<ApiKeyPublic[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [label, setLabel] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<ApiScope[]>([...ALL_SCOPES]);
  const [creating, setCreating] = useState(false);
  const [newKey, setNewKey] = useState<{ key: string; label: string } | null>(null);
  const [busyKeyId, setBusyKeyId] = useState<string | null>(null);

  const [endpoint, setEndpoint] = useState<EndpointKey>("search");
  const [searchQuery, setSearchQuery] = useState("quantum computing");
  const [searchLimit, setSearchLimit] = useState(10);
  const [suggestQuery, setSuggestQuery] = useState("quantum");
  const [extractUrl, setExtractUrl] = useState("https://en.wikipedia.org/wiki/Quantum_computing");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<PlaygroundResult | null>(null);
  const [lang, setLang] = useState<CodeLang>("curl");
  const [origin, setOrigin] = useState("https://your-app.vercel.app");

  const loadKeys = useCallback(async () => {
    setLoadingKeys(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch("/api/keys", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as { keys?: ApiKeyPublic[] };
      setKeys(json.keys ?? []);
    } catch {
      // keep existing list
    } finally {
      setLoadingKeys(false);
    }
  }, [getAccessToken]);

  useEffect(() => {
    setOrigin(window.location.origin);
    try {
      const stored = window.sessionStorage.getItem(PLAYGROUND_KEY_STORAGE);
      if (stored) setApiKey(stored);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (user) void loadKeys();
    else setKeys([]);
  }, [user, loadKeys]);

  useEffect(() => {
    try {
      if (apiKey) window.sessionStorage.setItem(PLAYGROUND_KEY_STORAGE, apiKey);
      else window.sessionStorage.removeItem(PLAYGROUND_KEY_STORAGE);
    } catch {
      // ignore
    }
  }, [apiKey]);

  const createKey = async (event: React.FormEvent) => {
    event.preventDefault();
    if (selectedScopes.length === 0) {
      toast("Choose at least one scope", "error");
      return;
    }
    setCreating(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("no session");
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ label: label.trim() || "Default key", scopes: selectedScopes }),
      });
      const json = (await res.json()) as {
        key?: string;
        api_key?: ApiKeyPublic;
        error?: { message?: string };
      };
      if (!res.ok || !json.key || !json.api_key) {
        throw new Error(json.error?.message ?? "Could not create the API key.");
      }
      setNewKey({ key: json.key, label: json.api_key.label });
      setApiKey(json.key);
      setLabel("");
      setKeys((current) => [json.api_key as ApiKeyPublic, ...current]);
      toast("API key created. Copy it now — it is shown once.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not create the API key.", "error");
    } finally {
      setCreating(false);
    }
  };

  const toggleActive = async (key: ApiKeyPublic) => {
    setBusyKeyId(key.id);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("no session");
      const res = await fetch("/api/keys", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id: key.id, is_active: !key.is_active }),
      });
      const json = (await res.json()) as { api_key?: ApiKeyPublic; error?: { message?: string } };
      if (!res.ok || !json.api_key) throw new Error(json.error?.message ?? "Could not update key.");
      setKeys((current) => current.map((k) => (k.id === key.id ? (json.api_key as ApiKeyPublic) : k)));
      toast(json.api_key.is_active ? "API key reactivated" : "API key revoked", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update the API key.", "error");
    } finally {
      setBusyKeyId(null);
    }
  };

  const deleteKey = async (key: ApiKeyPublic) => {
    if (!window.confirm(`Delete the API key "${key.label}" (${key.key_prefix}…)? This cannot be undone.`)) return;
    setBusyKeyId(key.id);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("no session");
      const res = await fetch(`/api/keys?id=${encodeURIComponent(key.id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("delete failed");
      setKeys((current) => current.filter((k) => k.id !== key.id));
      toast("API key deleted", "success");
    } catch {
      toast("Could not delete the API key.", "error");
    } finally {
      setBusyKeyId(null);
    }
  };

  const runPlayground = async () => {
    setRunning(true);
    const method = ENDPOINTS[endpoint].method;
    const requestUrl = buildEndpointUrl(
      origin,
      endpoint,
      endpoint === "suggest" ? suggestQuery : searchQuery,
      searchLimit,
      extractUrl
    );
    const started = performance.now();
    try {
      const headers: HeadersInit = { Authorization: `Bearer ${apiKey.trim()}` };
      let body: string | undefined;
      if (endpoint === "extract") {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify({ url: extractUrl.trim() });
      }
      const res = await fetch(requestUrl, { method, headers, body, cache: "no-store" });
      const durationMs = Math.max(1, Math.round(performance.now() - started));
      const text = await res.text();
      let pretty = text;
      try {
        pretty = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // leave raw text
      }
      const responseHeaders: Array<{ name: string; value: string }> = [];
      for (const name of RESPONSE_HEADER_NAMES) {
        const value = res.headers.get(name);
        if (value !== null) responseHeaders.push({ name, value });
      }
      setResult({
        status: res.status,
        statusText: res.statusText,
        durationMs,
        method,
        url: requestUrl,
        headers: responseHeaders,
        body: pretty,
        ok: res.ok,
      });
    } catch (error) {
      setResult({
        status: 0,
        statusText: "Network error",
        durationMs: Math.max(1, Math.round(performance.now() - started)),
        method,
        url: requestUrl,
        headers: [],
        body: "",
        ok: false,
        networkError: error instanceof Error ? error.message : "Request failed",
      });
    } finally {
      setRunning(false);
    }
  };

  const snippets = useMemo(
    () =>
      buildSnippets(
        origin,
        endpoint,
        endpoint === "suggest" ? suggestQuery : searchQuery,
        searchLimit,
        extractUrl,
        apiKey
      ),
    [origin, endpoint, searchQuery, suggestQuery, searchLimit, extractUrl, apiKey]
  );

  const requestPreview = buildEndpointUrl(
    origin,
    endpoint,
    endpoint === "suggest" ? suggestQuery : searchQuery,
    searchLimit,
    extractUrl
  );

  const statusDot = !result
    ? ""
    : result.status === 0
    ? "bg-red-500"
    : result.ok
    ? "bg-emerald-500"
    : result.status >= 500
    ? "bg-red-500"
    : "bg-amber-500";

  return (
    <div className="space-y-10">
      <header>
        <h1 className="text-2xl font-semibold tracking-tightest text-ink">Developer API</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          Create keys, test the three public endpoints live, and copy production-ready code. Every request uses
          SHA-256 key lookup, daily quota enforcement, and a 15 req/min burst limiter.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">Base URL</span>
          <code className="break-all font-mono text-[12px] text-ink">{origin}</code>
          <CopyButton text={origin} />
        </div>
      </header>

      {/* API keys */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
          <div>
            <h2 className="text-sm font-medium text-ink">API Keys</h2>
            <p className="mt-0.5 text-[12px] text-muted">
              Up to 25 keys per account. Each key gets 250 requests per day.
            </p>
          </div>
          {user && (
            <button
              type="button"
              onClick={() => void loadKeys()}
              className="btn-ghost !px-2 !py-1 !text-[12px]"
              disabled={loadingKeys}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingKeys ? "animate-spin" : ""}`} strokeWidth={1.5} />
              Refresh
            </button>
          )}
        </div>

        {!authReady ? (
          <div className="space-y-3 pt-5">
            <div className="shimmer h-12 w-full rounded-lg" />
            <div className="shimmer h-20 w-full rounded-lg" />
          </div>
        ) : !user ? (
          <div className="flex flex-col items-start gap-3 py-10">
            <KeyRound className="h-5 w-5 text-muted" strokeWidth={1.5} />
            <div>
              <h3 className="text-sm font-medium text-ink">Log in to create and manage API keys</h3>
              <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-muted">
                Keys are tied to your KreativeSearch account so quotas and telemetry stay accurate.
              </p>
            </div>
            <Link href="/account" className="btn-primary">
              Log in or sign up
            </Link>
          </div>
        ) : (
          <div className="pt-5">
            <form onSubmit={createKey} className="rounded-lg border border-line bg-paper p-4">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
                <div className="flex-1">
                  <label className="label" htmlFor="key-label">
                    Key label
                  </label>
                  <input
                    id="key-label"
                    className="input"
                    value={label}
                    onChange={(event) => setLabel(event.target.value)}
                    placeholder="e.g. Production backend"
                    maxLength={60}
                  />
                </div>
                <div>
                  <span className="label">Scopes</span>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_SCOPES.map((scope) => {
                      const active = selectedScopes.includes(scope);
                      return (
                        <button
                          key={scope}
                          type="button"
                          onClick={() =>
                            setSelectedScopes((current) =>
                              current.includes(scope)
                                ? current.filter((item) => item !== scope)
                                : [...current, scope]
                            )
                          }
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-2 font-mono text-[12px] transition-colors ${
                            active
                              ? "border-ink bg-ink text-white"
                              : "border-line bg-white text-muted hover:border-zinc-300 hover:text-ink"
                          }`}
                        >
                          {active && <Check className="h-3 w-3" strokeWidth={2} />}
                          {scope}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.985 }}
                  disabled={creating}
                  className="btn-primary shrink-0"
                >
                  {creating ? (
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <Plus className="h-4 w-4" strokeWidth={1.5} />
                  )}
                  Create API key
                </motion.button>
              </div>
            </form>

            <AnimatePresence>
              {newKey && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                  className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/60 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-medium text-emerald-800">
                      New key created for “{newKey.label}”
                    </div>
                    <button
                      type="button"
                      onClick={() => setNewKey(null)}
                      className="text-[12px] text-emerald-700 underline-offset-2 hover:underline"
                    >
                      Dismiss
                    </button>
                  </div>
                  <p className="mt-1 text-[12px] text-emerald-700">
                    Copy this key now. It is stored hashed in Supabase and cannot be shown again.
                  </p>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <code className="min-w-0 flex-1 break-all rounded-md border border-emerald-200 bg-white px-3 py-2 font-mono text-[12px] text-ink">
                      {newKey.key}
                    </code>
                    <CopyButton text={newKey.key} label="Copy key" />
                  </div>
                  <p className="mt-2 text-[11px] text-emerald-700">The key is already filled into the Playground below.</p>
                </motion.div>
              )}
            </AnimatePresence>

            {keys.length === 0 ? (
              <div className="py-10 text-sm text-muted">
                {loadingKeys ? "Loading keys…" : "No API keys yet. Create your first key above."}
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {keys.map((key) => (
                  <motion.li
                    key={key.id}
                    layout
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="text-sm font-medium text-ink">{key.label}</span>
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] lowercase text-muted">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${key.is_active ? "bg-emerald-500" : "bg-zinc-400"}`}
                          />
                          {key.is_active ? "active" : "revoked"}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                        <code className="font-mono text-[12px] text-muted">{key.key_prefix}••••••••</code>
                        {key.scopes.map((scope) => (
                          <span key={scope} className="chip">
                            {scope}
                          </span>
                        ))}
                        <span className="text-[12px] text-muted">Created {formatDate(key.created_at)}</span>
                      </div>
                      <QuotaBar used={key.requests_today} limit={key.daily_limit} />
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void toggleActive(key)}
                        disabled={busyKeyId === key.id}
                        className="btn-secondary !px-3 !py-1.5 !text-[12px]"
                      >
                        {busyKeyId === key.id && <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />}
                        {key.is_active ? "Revoke" : "Reactivate"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteKey(key)}
                        disabled={busyKeyId === key.id}
                        className="btn-danger !px-3 !py-1.5 !text-[12px]"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                        Delete
                      </button>
                    </div>
                  </motion.li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Endpoint reference */}
      <section>
        <h2 className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted">Endpoints</h2>
        <div className="border-y border-line">
          {(Object.keys(ENDPOINTS) as EndpointKey[]).map((key) => {
            const info = ENDPOINTS[key];
            return (
              <div
                key={key}
                className="grid gap-2 py-4 sm:grid-cols-[220px_1fr] sm:gap-6 [&+&]:border-t [&+&]:border-line"
              >
                <div className="flex items-center gap-2">
                  <MethodTag method={info.method} />
                  <code className="font-mono text-[13px] text-ink">{info.path}</code>
                </div>
                <div>
                  <div className="flex flex-wrap items-baseline gap-x-2.5">
                    <span className="text-sm font-medium text-ink">{info.title}</span>
                    <span className="font-mono text-[11px] text-muted">
                      {info.params} · scope {info.scope}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{info.description}</p>
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-muted">
          Authenticate every request with{" "}
          <code className="font-mono text-ink">Authorization: Bearer ks_live_...</code>. Responses include{" "}
          <code className="font-mono text-ink">X-RateLimit-Limit</code>,{" "}
          <code className="font-mono text-ink">X-RateLimit-Remaining</code>,{" "}
          <code className="font-mono text-ink">X-RateLimit-Reset</code>,{" "}
          <code className="font-mono text-ink">X-Quota-Limit</code>, and{" "}
          <code className="font-mono text-ink">X-Quota-Remaining</code>.
        </p>
      </section>

      {/* Playground + code generator */}
      <section className="rounded-lg border border-line">
        <div className="border-b border-line px-5 py-4">
          <h2 className="flex items-center gap-2 text-sm font-medium text-ink">
            <Terminal className="h-4 w-4 text-muted" strokeWidth={1.5} />
            Interactive Playground
          </h2>
          <p className="mt-0.5 text-[12px] text-muted">
            Send real requests with one of your keys, then inspect status, headers, and the JSON body.
          </p>
        </div>

        <div className="grid divide-y divide-line lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <div className="space-y-5 p-5">
            <UnderlineTabs<EndpointKey>
              id="endpoint"
              value={endpoint}
              onChange={setEndpoint}
              options={(Object.keys(ENDPOINTS) as EndpointKey[]).map((key) => ({
                value: key,
                label: ENDPOINTS[key].title,
              }))}
            />

            <div>
              <label className="label" htmlFor="playground-key">
                API key
              </label>
              <div className="relative">
                <input
                  id="playground-key"
                  type={showKey ? "text" : "password"}
                  className="input pr-10 font-mono text-[12px]"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder="ks_live_..."
                  autoComplete="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((value) => !value)}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-2 text-zinc-400 transition-colors hover:bg-paper hover:text-ink"
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                >
                  {showKey ? (
                    <EyeOff className="h-4 w-4" strokeWidth={1.5} />
                  ) : (
                    <Eye className="h-4 w-4" strokeWidth={1.5} />
                  )}
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-muted">
                {user
                  ? keys.some((key) => key.is_active)
                    ? "Pick an active key you saved, or create a new one above."
                    : "Create a key above to auto-fill this field."
                  : "Paste a KreativeSearch API key to run requests."}
              </p>
            </div>

            {endpoint === "search" && (
              <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
                <div>
                  <label className="label" htmlFor="pg-search-q">
                    Query (q)
                  </label>
                  <input
                    id="pg-search-q"
                    className="input"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search query"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="pg-search-limit">
                    Limit
                  </label>
                  <select
                    id="pg-search-limit"
                    className="input"
                    value={searchLimit}
                    onChange={(event) => setSearchLimit(Number(event.target.value))}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {endpoint === "suggest" && (
              <div>
                <label className="label" htmlFor="pg-suggest-q">
                  Prefix (q)
                </label>
                <input
                  id="pg-suggest-q"
                  className="input"
                  value={suggestQuery}
                  onChange={(event) => setSuggestQuery(event.target.value)}
                  placeholder="Start typing a query prefix"
                />
              </div>
            )}

            {endpoint === "extract" && (
              <div>
                <label className="label" htmlFor="pg-extract-url">
                  Page URL
                </label>
                <input
                  id="pg-extract-url"
                  className="input"
                  value={extractUrl}
                  onChange={(event) => setExtractUrl(event.target.value)}
                  placeholder="https://example.com/article"
                />
              </div>
            )}

            <motion.button
              type="button"
              whileTap={{ scale: 0.985 }}
              onClick={() => void runPlayground()}
              disabled={running || !apiKey.trim()}
              className="btn-primary w-full"
            >
              {running ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
              ) : (
                <Play className="h-4 w-4" strokeWidth={1.5} />
              )}
              Send {ENDPOINTS[endpoint].method} request
            </motion.button>

            <div className="rounded-lg border border-line bg-paper p-3">
              <div className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
                Request preview
              </div>
              <code className="block break-all font-mono text-[11.5px] leading-relaxed text-ink">
                {ENDPOINTS[endpoint].method} {requestPreview}
              </code>
            </div>
          </div>

          <div className="space-y-4 p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-ink">Response</h3>
              {result && (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-ink">
                    <span className={`h-1.5 w-1.5 rounded-full ${statusDot}`} />
                    {result.status === 0 ? "Network error" : `${result.status} ${result.statusText}`}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-muted">{result.durationMs}ms</span>
                </div>
              )}
            </div>

            {!result ? (
              <div className="flex h-56 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line text-center">
                <Code2 className="h-5 w-5 text-zinc-300" strokeWidth={1.5} />
                <p className="max-w-xs text-[13px] leading-relaxed text-muted">
                  Send a request to see the HTTP status, rate-limit headers, quota headers, and formatted JSON
                  response here.
                </p>
              </div>
            ) : (
              <motion.div
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="space-y-4"
              >
                <div className="mb-3 text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
                  {result.method} {result.url}
                </div>
                {result.headers.length > 0 && (
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-1 font-mono text-[11px] sm:grid-cols-2">
                    {result.headers.map((header) => (
                      <div key={header.name} className="flex gap-1.5 break-all">
                        <dt className="shrink-0 text-muted">{header.name}:</dt>
                        <dd className="text-ink">{header.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <div className="relative">
                  <div className="absolute right-2 top-2 z-10">
                    <CopyButton text={result.networkError ?? result.body} />
                  </div>
                  <pre className="code-block max-h-[420px] overflow-auto !pr-24">
                    {result.networkError ? result.networkError : result.body}
                  </pre>
                </div>
              </motion.div>
            )}
          </div>
        </div>

        <div className="border-t border-line p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-medium text-ink">
                <Code2 className="h-4 w-4 text-muted" strokeWidth={1.5} />
                Code generator
              </h3>
              <p className="mt-0.5 text-[12px] text-muted">
                Ready-to-run snippets for the current endpoint and inputs.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex gap-4">
                {(
                  [
                    { key: "curl" as const, label: "cURL" },
                    { key: "typescript" as const, label: "TypeScript" },
                    { key: "python" as const, label: "Python" },
                  ]
                ).map((item) => {
                  const active = lang === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setLang(item.key)}
                      className={`relative pb-1 text-[13px] font-medium transition-colors ${
                        active ? "text-ink" : "text-muted hover:text-ink"
                      }`}
                    >
                      {item.label}
                      {active && (
                        <motion.span
                          layoutId="tab-underline-code"
                          className="absolute inset-x-0 -bottom-px h-px bg-ink"
                          transition={{ type: "spring", stiffness: 520, damping: 40 }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
              <CopyButton text={snippets[lang]} label="Copy code" />
            </div>
          </div>
          <pre className="code-block mt-4 max-h-[380px] overflow-auto">{snippets[lang]}</pre>
        </div>
      </section>
    </div>
  );
}
