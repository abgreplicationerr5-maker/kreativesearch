"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Clock,
  CornerDownLeft,
  Globe2,
  History,
  Loader2,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { addLocalHistory, getLocalHistory } from "@/lib/localHistory";
import type { CacheStatus, SearchResultItem, Suggestion } from "@/lib/types";
import { formatDate } from "@/lib/utils";

interface SearchMeta {
  cacheStatus: CacheStatus;
  latencyMs: number;
  total: number;
}

const SAMPLE_QUERIES = [
  "quantum computing breakthroughs",
  "Next.js App Router guide",
  "climate change latest report",
  "large language models",
  "global markets outlook",
];

const TELEMETRY_STYLES: Record<CacheStatus, { className: string; dot: string }> = {
  HIT: {
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-500",
  },
  "DB-INDEX": {
    className: "border-indigo-200 bg-accent-soft text-accent",
    dot: "bg-accent",
  },
  "LIVE-EXA": {
    className: "border-slate-200 bg-card text-slate-600",
    dot: "bg-slate-400",
  },
};

function telemetryLabel(status: CacheStatus): string {
  if (status === "HIT") return "Cache Hit";
  if (status === "DB-INDEX") return "DB Index";
  return "Live Web";
}

function TelemetryBadge({ status, latency }: { status: CacheStatus; latency: number }) {
  const style = TELEMETRY_STYLES[status];
  return (
    <motion.div
      key={`${status}-${latency}`}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${style.className}`}
      title="Cache status and total request latency"
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      <span>{status === "LIVE-EXA" ? "🌐" : "⚡"}</span>
      <span className="tabular-nums">{latency}ms</span>
      <span className="opacity-40">·</span>
      <span>{telemetryLabel(status)}</span>
    </motion.div>
  );
}

function ResultSkeleton() {
  return (
    <div className="card p-5">
      <div className="flex items-center gap-2.5">
        <div className="shimmer h-8 w-8 rounded-lg" />
        <div className="space-y-1.5">
          <div className="shimmer h-3 w-28 rounded-full" />
          <div className="shimmer h-2.5 w-44 rounded-full" />
        </div>
      </div>
      <div className="mt-4 space-y-2">
        <div className="shimmer h-4 w-3/4 rounded-full" />
        <div className="shimmer h-3 w-full rounded-full" />
        <div className="shimmer h-3 w-5/6 rounded-full" />
      </div>
    </div>
  );
}

function SearchPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { settings, user, getAccessToken } = useApp();

  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState<string | null>(null);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [meta, setMeta] = useState<SearchMeta | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [focused, setFocused] = useState(false);
  const [suggestIndex, setSuggestIndex] = useState(-1);
  const [hasSearched, setHasSearched] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const requestIdRef = useRef(0);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const runSearchQuery = useCallback(
    async (rawQuery: string) => {
      const q = rawQuery.trim();
      if (!q) return;
      const requestId = ++requestIdRef.current;
      setLoading(true);
      setError(null);
      setSubmittedQuery(q);
      setHasSearched(true);
      setSuggestions([]);
      setSuggestIndex(-1);
      setHistory(addLocalHistory(q));
      router.replace(`/?q=${encodeURIComponent(q)}`, { scroll: false });

      try {
        const params = new URLSearchParams({
          q,
          limit: "30",
          safe: settings.safe_search ? "1" : "0",
          bypass: settings.cache_preference === "bypass" ? "1" : "0",
          region: settings.region,
        });
        const headers: HeadersInit = {};
        if (user) {
          const token = await getAccessToken();
          if (token) headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch(`/api/search?${params.toString()}`, { headers, cache: "no-store" });
        const json = (await res.json()) as {
          results?: SearchResultItem[];
          cache_status?: CacheStatus;
          latency_ms?: number;
          total?: number;
          error?: { message?: string };
        };
        if (requestId !== requestIdRef.current) return;
        if (!res.ok) {
          throw new Error(json.error?.message ?? "Search failed. Please try again.");
        }
        setResults(json.results ?? []);
        setMeta({
          cacheStatus: json.cache_status ?? "HIT",
          latencyMs: json.latency_ms ?? 0,
          total: json.total ?? json.results?.length ?? 0,
        });
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        setResults([]);
        setMeta(null);
        setError(err instanceof Error ? err.message : "Search failed. Please try again.");
      } finally {
        if (requestId === requestIdRef.current) setLoading(false);
      }
    },
    [settings, user, getAccessToken, router]
  );

  // Initial load from ?q=
  useEffect(() => {
    setHistory(getLocalHistory());
    const initial = searchParams.get("q");
    if (initial && initial.trim()) {
      setQuery(initial);
      void runSearchQuery(initial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "/" shortcut focuses the search input
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) return;
      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Live autocomplete from cache + indexed pages
  useEffect(() => {
    const q = query.trim();
    if (!focused || q.length < 2 || (submittedQuery !== null && q === submittedQuery)) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(q)}`, { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as { suggestions?: Suggestion[] };
        setSuggestions(json.suggestions ?? []);
        setSuggestIndex(-1);
      } catch {
        setSuggestions([]);
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [query, focused, submittedQuery]);

  // Close the dropdown on outside click
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (dropdownRef.current?.contains(target) || inputRef.current?.contains(target)) return;
      setFocused(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  const chooseSuggestion = (suggestion: Suggestion) => {
    if (suggestion.type === "page" && suggestion.url) {
      window.open(suggestion.url, settings.open_in_new_tab ? "_blank" : "_self", "noopener,noreferrer");
      setFocused(false);
      return;
    }
    setQuery(suggestion.text);
    setFocused(false);
    void runSearchQuery(suggestion.text);
  };

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && suggestions.length > 0) {
      event.preventDefault();
      setSuggestIndex((index) => (index + 1) % suggestions.length);
      return;
    }
    if (event.key === "ArrowUp" && suggestions.length > 0) {
      event.preventDefault();
      setSuggestIndex((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
      return;
    }
    if (event.key === "Escape") {
      setFocused(false);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (suggestIndex >= 0 && suggestions[suggestIndex]) {
        chooseSuggestion(suggestions[suggestIndex]);
      } else {
        setFocused(false);
        void runSearchQuery(query);
      }
    }
  };

  const showSuggestions = focused && suggestions.length > 0;
  const visibleResults = results.slice(0, settings.results_per_page);

  return (
    <div className="relative">
      <div className="pointer-events-none absolute inset-x-0 -top-8 h-72 hero-glow" aria-hidden="true" />

      <section className={`relative text-center transition-all ${hasSearched ? "pt-2" : "pt-10 sm:pt-16"}`}>
        <div className="mx-auto inline-flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-2xl font-extrabold text-white shadow-[0_10px_30px_-10px_rgba(79,70,229,0.75)] sm:h-14 sm:w-14 sm:text-3xl">
            K
          </span>
          <h1 className="text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
            Kreative<span className="text-accent">Search</span>
          </h1>
        </div>
        {!hasSearched && (
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-slate-500">
            Cache-first web search. Answers in milliseconds from our edge cache, with a live web fallback
            whenever you need fresh results.
          </p>
        )}

        <div className="relative mx-auto mt-7 max-w-2xl" ref={dropdownRef}>
          <div
            className={`relative flex items-center gap-2 rounded-2xl border bg-white p-2 pl-4 shadow-card transition-all ${
              focused ? "border-accent ring-4 ring-accent/10" : "border-line hover:border-slate-300"
            }`}
          >
            <Search className="h-5 w-5 shrink-0 text-slate-400" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onFocus={() => setFocused(true)}
              onKeyDown={onInputKeyDown}
              placeholder="Search the web..."
              className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-ink outline-none placeholder:text-slate-400"
              aria-label="Search query"
              autoComplete="off"
              spellCheck={false}
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-card hover:text-ink"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <kbd className="hidden items-center gap-1 rounded-lg border border-line bg-card px-2 py-1 font-mono text-[11px] font-semibold text-slate-500 sm:inline-flex">
              /
            </kbd>
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => void runSearchQuery(query)}
              disabled={loading || !query.trim()}
              className="btn-primary h-11 shrink-0 !rounded-xl !px-5"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              <span className="hidden sm:inline">Search</span>
            </motion.button>
          </div>

          <AnimatePresence>
            {showSuggestions && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.99 }}
                transition={{ duration: 0.14 }}
                className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-2xl border border-line bg-white p-1.5 text-left shadow-pop"
                role="listbox"
                aria-label="Search suggestions"
              >
                {suggestions.map((suggestion, index) => (
                  <button
                    key={`${suggestion.type}-${suggestion.text}-${index}`}
                    type="button"
                    role="option"
                    aria-selected={suggestIndex === index}
                    onMouseEnter={() => setSuggestIndex(index)}
                    onClick={() => chooseSuggestion(suggestion)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                      suggestIndex === index ? "bg-accent-soft text-accent" : "text-ink hover:bg-card"
                    }`}
                  >
                    {suggestion.type === "query" ? (
                      <Clock className="h-4 w-4 shrink-0 text-slate-400" />
                    ) : (
                      <Globe2 className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <span className="min-w-0 flex-1 truncate">{suggestion.text}</span>
                    {suggestion.type === "page" && suggestion.domain && (
                      <span className="hidden shrink-0 text-xs text-slate-400 sm:inline">{suggestion.domain}</span>
                    )}
                    {suggestIndex === index && <CornerDownLeft className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-400">
          <span className="chip">
            <Sparkles className="h-3.5 w-3.5 text-accent" />
            {settings.cache_preference === "cache_first" ? "Cache-first" : "Bypass cache"}
          </span>
          <span className="chip">SafeSearch {settings.safe_search ? "on" : "off"}</span>
          <span className="chip">Region: {settings.region.toUpperCase()}</span>
          <span className="chip">{settings.results_per_page} results / page</span>
        </div>
      </section>

      {!hasSearched && !loading && (
        <section className="mx-auto mt-10 max-w-2xl space-y-6">
          {history.length > 0 && (
            <div className="card-soft p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">
                  <History className="h-3.5 w-3.5" /> Recent searches
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {history.slice(0, 8).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      setQuery(item);
                      void runSearchQuery(item);
                    }}
                    className="rounded-full border border-line bg-white px-3.5 py-1.5 text-sm text-slate-600 transition hover:border-indigo-200 hover:text-accent"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="text-center">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.08em] text-slate-400">Try searching for</p>
            <div className="flex flex-wrap justify-center gap-2">
              {SAMPLE_QUERIES.map((sample) => (
                <motion.button
                  key={sample}
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => {
                    setQuery(sample);
                    void runSearchQuery(sample);
                  }}
                  className="rounded-full border border-line bg-white px-4 py-2 text-sm text-slate-600 shadow-sm transition hover:border-indigo-200 hover:text-accent"
                >
                  {sample}
                </motion.button>
              ))}
            </div>
          </div>
        </section>
      )}

      {(loading || hasSearched) && (
        <section className="mx-auto mt-10 max-w-3xl">
          {loading && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="shimmer h-7 w-40 rounded-full" />
                <div className="shimmer h-4 w-24 rounded-full" />
              </div>
              {[0, 1, 2, 3].map((item) => (
                <ResultSkeleton key={item} />
              ))}
            </div>
          )}

          {!loading && error && (
            <div className="card border-red-200 p-6 text-center">
              <p className="text-sm font-semibold text-red-600">{error}</p>
              <button type="button" onClick={() => void runSearchQuery(submittedQuery ?? query)} className="btn-secondary mt-4">
                Try again
              </button>
            </div>
          )}

          {!loading && !error && meta && (
            <>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <TelemetryBadge status={meta.cacheStatus} latency={meta.latencyMs} />
                  <span className="text-xs text-slate-400">
                    {meta.total} {meta.total === 1 ? "result" : "results"} for{" "}
                    <span className="font-semibold text-slate-600">&ldquo;{submittedQuery}&rdquo;</span>
                  </span>
                </div>
                <span className="text-xs text-slate-400">
                  Showing {Math.min(visibleResults.length, settings.results_per_page)} of {meta.total}
                </span>
              </div>

              {visibleResults.length === 0 ? (
                <div className="card p-10 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-card">
                    <Search className="h-5 w-5 text-slate-400" />
                  </div>
                  <h2 className="mt-4 text-base font-semibold text-ink">No results found</h2>
                  <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
                    Try fewer or more general keywords, or check spelling. SafeSearch is{" "}
                    {settings.safe_search ? "on" : "off"} in your settings.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {visibleResults.map((result, index) => (
                    <motion.article
                      key={result.url}
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.32, delay: index * 0.045, ease: [0.22, 1, 0.36, 1] }}
                      className="card group p-5 transition-shadow hover:shadow-card-hover"
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-gradient-to-br from-accent-soft to-white text-sm font-bold uppercase text-accent">
                          {(result.domain || result.title || "?").charAt(0)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <a
                            href={result.url}
                            target={settings.open_in_new_tab ? "_blank" : "_self"}
                            rel="noopener noreferrer"
                            className="block"
                          >
                            <h2 className="line-clamp-2 text-[17px] font-semibold leading-snug text-ink transition-colors group-hover:text-accent">
                              {result.title}
                            </h2>
                          </a>
                          <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                            <span className="truncate font-medium text-slate-500">{result.domain}</span>
                            {result.published_date && (
                              <>
                                <span className="opacity-50">·</span>
                                <span className="shrink-0">{formatDate(result.published_date)}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <a
                          href={result.url}
                          target={settings.open_in_new_tab ? "_blank" : "_self"}
                          rel="noopener noreferrer"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-white text-slate-400 transition group-hover:border-indigo-200 group-hover:text-accent"
                          aria-label={`Open ${result.title}`}
                        >
                          <ArrowUpRight className="h-4 w-4" />
                        </a>
                      </div>
                      <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-slate-600">{result.snippet}</p>
                      <div className="mt-3 flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            result.source === "exa"
                              ? "bg-slate-100 text-slate-600"
                              : "bg-accent-soft text-accent"
                          }`}
                        >
                          {result.source === "exa" ? "🌐 Live web" : "⚡ DB index"}
                        </span>
                      </div>
                    </motion.article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={null}>
      <SearchPageInner />
    </Suspense>
  );
}
