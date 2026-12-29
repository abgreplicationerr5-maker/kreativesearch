"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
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
  { method: "GET" | "POST"; path: string; scope: ApiScope; title: string; description: string }
> = {
  search: {
    method: "GET",
    path: "/api/v1/search",
    scope: "search",
    title: "Web Search",
    description: "Cache-first web search. Returns cache_status, latency_ms, remaining_quota and ranked results.",
  },
  suggest: {
    method: "GET",
    path: "/api/v1/suggest",
    scope: "suggest",
    title: "Suggest",
    description: "Instant autocomplete suggestions from search_cache queries and indexed page titles.",
  },
  extract: {
    method: "POST",
    path: "/api/v1/extract",
    scope: "extract",
    title: "Extract",
    description: "Clean markdown extraction. Checks indexed_pages cache first, then scrapes with Firecrawl.",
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
      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-indigo-200 hover:text-accent"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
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
  const method = ENDPOINTS[endpoint].method;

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

  const body = JSON.stringify({ url: extractUrl }, null, 2);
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
  const tone = pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-accent";
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs">
        <span className="font-medium text-slate-500">
          Daily quota:{" "}
          <span className="font-semibold tabular-nums text-ink">
            {used} / {limit}
          </span>
        </span>
        <span className="tabular-nums text-slate-400">{pct}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className={`h-full rounded-full ${tone}`}
        />
      </div>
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
    const requestUrl = buildEndpointUrl(origin, endpoint, endpoint === "suggest" ? suggestQuery : searchQuery, searchLimit, extractUrl);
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

  const activeKeys = keys.filter((key) => key.is_active);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink">Developer API</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-500">
            Create keys, test the three public endpoints live, and copy production-ready code. Every request
            uses SHA-256 key lookup, daily quota enforcement, and a 15 req/min burst limiter.
          </p>
        </div>
        <span className="chip shrink-0">
          <ShieldCheck className="h-3.5 w-3.5 text-accent" />
          Base URL: <code className="font-mono text-[11px]">{origin}</code>
        </span>
      </div>

      {/* API Key management */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-ink">API Keys</h2>
            <p className="mt-0.5 text-xs text-slate-500">Up to 25 keys per account. Each key gets 250 requests per day.</p>
          </div>
          {user && (
            <button type="button" onClick={() => void loadKeys()} className="btn-ghost !text-xs" disabled={loadingKeys}>
              <RefreshCw className={`h-3.5 w-3.5 ${loadingKeys ? "animate-spin" : ""}`} />
              Refresh
            </button>
          )}
        </div>

        {!authReady ? (
          <div className="space-y-3 p-6">
            <div className="shimmer h-10 w-full rounded-xl" />
            <div className="shimmer h-20 w-full rounded-xl" />
          </div>
        ) : !user ? (
          <div className="flex flex-col items-center gap-4 p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
              <KeyRound className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-ink">Log in to create and manage API keys</h3>
              <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
                Keys are tied to your KreativeSearch account so quotas and telemetry stay accurate.
              </p>
            </div>
            <Link href="/account" className="btn-primary">
              Log in or sign up
            </Link>
          </div>
        ) : (
          <div className="space-y-6 p-6">
            <form onSubmit={createKey} className="rounded-2xl border border-line bg-card p-5">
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
                  <div className="flex flex-wrap gap-2">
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
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                            active
                              ? "border-accent bg-accent text-white"
                              : "border-line bg-white text-slate-500 hover:border-indigo-200"
                          }`}
                        >
                          {active && <Check className="h-3 w-3" />}
                          {scope}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <motion.button
                  type="submit"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  disabled={creating}
                  className="btn-primary shrink-0"
                >
                  {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Create API Key
                </motion.button>
              </div>
            </form>

            <AnimatePresence>
              {newKey && (
                <motion.div
                  initial={{ opacity: 0, y: -8, height: 0 }}
                  animate={{ opacity: 1, y: 0, height: "auto" }}
                  exit={{ opacity: 0, y: -8, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
                        <CheckCircle2 className="h-4 w-4" />
                        New key created for “{newKey.label}”
                      </div>
                      <button type="button" onClick={() => setNewKey(null)} className="text-xs font-semibold text-emerald-700 hover:underline">
                        Dismiss
                      </button>
                    </div>
                    <p className="mt-1.5 text-xs text-emerald-700">
                      Copy this key now. It is stored hashed in Supabase and cannot be shown again.
                    </p>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <code className="min-w-0 flex-1 break-all rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5 font-mono text-xs text-ink">
                        {newKey.key}
                      </code>
                      <CopyButton text={newKey.key} label="Copy key" />
                    </div>
                    <p className="mt-2 text-[11px] text-emerald-700">
                      The key is already filled into the Playground below.
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {keys.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-slate-500">
                {loadingKeys ? "Loading keys…" : "No API keys yet. Create your first key above."}
              </div>
            ) : (
              <div className="space-y-3">
                {keys.map((key) => (
                  <motion.div
                    key={key.id}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`rounded-2xl border p-5 transition ${
                      key.is_active ? "border-line bg-white" : "border-line bg-card opacity-75"
                    }`}
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1 space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-ink">{key.label}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              key.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {key.is_active ? "Active" : "Revoked"}
                          </span>
                          <code className="rounded-lg bg-card px-2 py-0.5 font-mono text-[11px] text-slate-500">
                            {key.key_prefix}••••••••••••••••
                          </code>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {key.scopes.map((scope) => (
                            <span key={scope} className="chip !bg-accent-soft !text-accent">
                              {scope}
                            </span>
                          ))}
                          <span className="text-[11px] text-slate-400">Created {formatDate(key.created_at)}</span>
                        </div>
                        <div className="max-w-md">
                          <QuotaBar used={key.requests_today} limit={key.daily_limit} />
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void toggleActive(key)}
                          disabled={busyKeyId === key.id}
                          className="btn-secondary !px-3 !py-2 !text-xs"
                        >
                          {busyKeyId === key.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                          {key.is_active ? "Revoke" : "Reactivate"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteKey(key)}
                          disabled={busyKeyId === key.id}
                          className="btn-danger !px-3 !py-2 !text-xs"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Endpoint reference */}
      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.08em] text-slate-500">Endpoints</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {(Object.keys(ENDPOINTS) as EndpointKey[]).map((key, index) => {
            const info = ENDPOINTS[key];
            return (
              <motion.div
                key={key}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.05 }}
                className="card p-5"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-lg px-2 py-0.5 font-mono text-[11px] font-bold ${
                      info.method === "GET" ? "bg-emerald-50 text-emerald-700" : "bg-accent-soft text-accent"
                    }`}
                  >
                    {info.method}
                  </span>
                  <code className="truncate font-mono text-[12px] font-semibold text-ink">{info.path}</code>
                </div>
                <h3 className="mt-3 text-sm font-semibold text-ink">{info.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{info.description}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span className="chip">scope: {info.scope}</span>
                  {key === "search" && <span className="chip">q, limit (1–10)</span>}
                  {key === "suggest" && <span className="chip">q (prefix)</span>}
                  {key === "extract" && <span className="chip">{`body: { "url" }`}</span>}
                </div>
              </motion.div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-slate-400">
          Authenticate every request with <code className="font-mono text-slate-500">Authorization: Bearer ks_live_...</code>.
          Responses include <code className="font-mono text-slate-500">X-RateLimit-Limit</code>,{" "}
          <code className="font-mono text-slate-500">X-RateLimit-Remaining</code>,{" "}
          <code className="font-mono text-slate-500">X-RateLimit-Reset</code>,{" "}
          <code className="font-mono text-slate-500">X-Quota-Limit</code>, and{" "}
          <code className="font-mono text-slate-500">X-Quota-Remaining</code>.
        </p>
      </section>

      {/* Playground + code generator */}
      <section className="card overflow-hidden">
        <div className="border-b border-line px-6 py-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <Terminal className="h-4 w-4 text-accent" /> Interactive Playground
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Send real requests with one of your keys, then inspect status, headers, and the JSON body.
          </p>
        </div>

        <div className="grid gap-0 lg:grid-cols-2">
          <div className="space-y-5 border-b border-line p-6 lg:border-b-0 lg:border-r">
            <div className="grid grid-cols-3 rounded-xl border border-line bg-card p-1">
              {(Object.keys(ENDPOINTS) as EndpointKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setEndpoint(key)}
                  className={`relative rounded-lg px-2 py-2 text-xs font-semibold transition sm:text-sm ${
                    endpoint === key ? "text-accent" : "text-slate-500 hover:text-ink"
                  }`}
                >
                  {endpoint === key && (
                    <motion.span
                      layoutId="playground-endpoint-tab"
                      className="absolute inset-0 rounded-lg border border-indigo-100 bg-white shadow-sm"
                      transition={{ type: "spring", stiffness: 450, damping: 34 }}
                    />
                  )}
                  <span className="relative">{ENDPOINTS[key].title}</span>
                </button>
              ))}
            </div>

            <div>
              <label className="label" htmlFor="playground-key">
                API key
              </label>
              <div className="relative">
                <input
                  id="playground-key"
                  type={showKey ? "text" : "password"}
                  className="input pr-11 font-mono text-xs"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder="ks_live_..."
                  autoComplete="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((value) => !value)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition hover:bg-card hover:text-ink"
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">
                {user
                  ? activeKeys.length > 0
                    ? "Pick an active key you saved, or create a new one above."
                    : "Create a key above to auto-fill this field."
                  : "Paste a KreativeSearch API key to run requests."}
              </p>
            </div>

            {endpoint === "search" && (
              <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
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
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => void runPlayground()}
              disabled={running || !apiKey.trim()}
              className="btn-primary w-full"
            >
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              Send {ENDPOINTS[endpoint].method} request
            </motion.button>

            <div className="rounded-2xl border border-line bg-card p-4">
              <div className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">Request preview</div>
              <code className="block break-all font-mono text-[11.5px] leading-relaxed text-slate-600">
                {ENDPOINTS[endpoint].method}{" "}
                {buildEndpointUrl(origin, endpoint, endpoint === "suggest" ? suggestQuery : searchQuery, searchLimit, extractUrl)}
              </code>
            </div>
          </div>

          <div className="space-y-4 bg-card/50 p-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">Response</h3>
              {result && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    result.ok
                      ? "bg-emerald-50 text-emerald-700"
                      : result.status === 0
                      ? "bg-red-50 text-red-600"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {result.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
                  {result.status === 0 ? "Network error" : `${result.status} ${result.statusText}`}
                </span>
              )}
            </div>

            {!result ? (
              <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-white text-center">
                <Code2 className="h-6 w-6 text-slate-300" />
                <p className="mt-2 max-w-xs text-xs leading-relaxed text-slate-400">
                  Send a request to see the HTTP status, rate-limit headers, quota headers, and formatted JSON
                  response here.
                </p>
              </div>
            ) : (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="chip">
                    <Activity className="h-3.5 w-3.5 text-accent" />
                    {result.durationMs}ms
                  </span>
                  <span className="chip font-mono !text-[11px]">{result.method}</span>
                </div>
                {result.headers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {result.headers.map((header) => (
                      <span
                        key={header.name}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2 py-1 font-mono text-[11px] text-slate-500"
                      >
                        <span className="text-slate-400">{header.name}:</span>
                        <span className="font-semibold text-ink">{header.value}</span>
                      </span>
                    ))}
                  </div>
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

        {/* Code generator */}
        <div className="border-t border-line p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Code2 className="h-4 w-4 text-accent" /> Code generator
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">Ready-to-run snippets for the current endpoint and inputs.</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl border border-line bg-card p-1">
                {(
                  [
                    { key: "curl" as const, label: "cURL" },
                    { key: "typescript" as const, label: "TypeScript" },
                    { key: "python" as const, label: "Python" },
                  ]
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setLang(item.key)}
                    className={`relative rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      lang === item.key ? "text-accent" : "text-slate-500 hover:text-ink"
                    }`}
                  >
                    {lang === item.key && (
                      <motion.span
                        layoutId="code-lang-tab"
                        className="absolute inset-0 rounded-lg border border-indigo-100 bg-white shadow-sm"
                        transition={{ type: "spring", stiffness: 450, damping: 34 }}
                      />
                    )}
                    <span className="relative">{item.label}</span>
                  </button>
                ))}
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
