"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Clock, CornerDownLeft, Globe2, Loader2, Search, X } from "lucide-react";
import { BrandMark } from "@/components/Logo";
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

const DOT_STYLES: Record<CacheStatus, string> = {
  HIT: "bg-emerald-500",
  "DB-INDEX": "bg-accent",
  "LIVE-EXA": "bg-amber-500",
};

function TelemetryTag({ status, latency }: { status: CacheStatus; latency: number }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-[11px] tabular-nums text-muted"
      title="Cache status and total request latency"
    >
      <span className={`h-1.5 w-1.5 rounded-full ${DOT_STYLES[status]}`} />
      <span className="font-medium text-ink">{status}</span>
      <span className="text-zinc-300">·</span>
      <span>{latency}ms</span>
    </span>
  );
}

function Favicon({ domain }: { domain: string }) {
  const [failed, setFailed] = useState(false);
  const letter = (domain || "?").charAt(0).toUpperCase();
  if (!domain || failed) {
    return (
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm bg-paper font-mono text-[9px] font-semibold uppercase text-zinc-500">
        {letter}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`}
      alt=""
      width={16}
      height={16}
      loading="lazy"
      className="h-4 w-4 shrink-0 rounded-sm"
      onError={() => setFailed(true)}
    />
  );
}

function cleanUrl(rawUrl: string, fallbackDomain: string): { host: string; path: string } {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, "");
    const path = `${parsed.pathname}${parsed.search}`.replace(/^\/$/, "").replace(/\/$/, "");
    return { host, path };
  } catch {
    return { host: fallbackDomain, path: "" };
  }
}

function ResultSkeleton() {
  return (
    <div className="py-5">
      <div className="flex items-center gap-2">
        <div className="shimmer h-4 w-4 rounded-sm" />
        <div className="shimmer h-3 w-48 rounded" />
      </div>
      <div className="shimmer mt-3 h-5 w-2/3 rounded" />
      <div className="mt-3 space-y-2">
        <div className="shimmer h-3 w-full rounded" />
        <div className="shimmer h-3 w-5/6 rounded" />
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

  const closeSuggestions = useCallback(() => {
    setFocused(false);
    inputRef.current?.blur();
  }, []);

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
      closeSuggestions();
      return;
    }
    setQuery(suggestion.text);
    closeSuggestions();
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
      closeSuggestions();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (suggestIndex >= 0 && suggestions[suggestIndex]) {
        chooseSuggestion(suggestions[suggestIndex]);
      } else {
        closeSuggestions();
        void runSearchQuery(query);
      }
    }
  };

  const showSuggestions = focused && suggestions.length > 0;
  const visibleResults = results.slice(0, settings.results_per_page);
  const cacheLine = `${settings.safe_search ? "safe on" : "safe off"} · region ${settings.region} · ${settings.results_per_page} / page · ${
    settings.cache_preference === "cache_first" ? "cache-first" : "bypass cache"
  }`;

  return (
    <div className="relative">
      <section className={`relative text-center transition-all ${hasSearched ? "pt-0" : "pt-10 sm:pt-16"}`}>
        {!hasSearched && (
          <div className="mb-8 flex flex-col items-center gap-2.5">
            <div className="flex items-center gap-2">
              <BrandMark className="h-5 w-5 text-ink" />
              <span className="text-[15px] font-semibold tracking-tightest text-ink">KreativeSearch</span>
            </div>
            <p className="text-sm text-muted">Search the web. Cached answers return in milliseconds.</p>
          </div>
        )}

        <div className="relative mx-auto max-w-2xl" ref={dropdownRef}>
          <div
            className={`relative flex items-center gap-2 rounded-xl border bg-white p-1.5 pl-3.5 transition-all ${
              focused ? "border-ink ring-2 ring-ink/10" : "border-line hover:border-zinc-300"
            }`}
          >
            <Search className="h-4 w-4 shrink-0 text-zinc-400" strokeWidth={1.75} />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onFocus={() => setFocused(true)}
              onKeyDown={onInputKeyDown}
              placeholder="Search the web..."
              className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-ink outline-none placeholder:text-zinc-400"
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
                className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-paper hover:text-ink"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            )}
            <kbd className="hidden items-center rounded-md border border-line bg-paper px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted sm:inline-flex">
              /
            </kbd>
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => void runSearchQuery(query)}
              disabled={loading || !query.trim()}
              className="btn-primary h-10 shrink-0 !px-4"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <Search className="h-4 w-4" strokeWidth={1.75} />
              )}
              <span className="hidden sm:inline">Search</span>
            </motion.button>
          </div>

          <AnimatePresence>
            {showSuggestions && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.12 }}
                className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-lg border border-line bg-white p-1 text-left shadow-pop"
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
                    className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors ${
                      suggestIndex === index ? "bg-paper text-ink" : "text-ink hover:bg-paper"
                    }`}
                  >
                    {suggestion.type === "query" ? (
                      <Clock className="h-4 w-4 shrink-0 text-zinc-400" strokeWidth={1.5} />
                    ) : (
                      <Globe2 className="h-4 w-4 shrink-0 text-zinc-400" strokeWidth={1.5} />
                    )}
                    <span className="min-w-0 flex-1 truncate">{suggestion.text}</span>
                    {suggestion.type === "page" && suggestion.domain && (
                      <span className="hidden shrink-0 font-mono text-[11px] text-zinc-400 sm:inline">{suggestion.domain}</span>
                    )}
                    {suggestIndex === index && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-zinc-400" strokeWidth={1.5} />}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {!hasSearched && (
          <div className="mx-auto mt-6 max-w-2xl space-y-4">
            {history.length > 0 && (
              <div className="flex flex-wrap items-baseline justify-center gap-x-3 gap-y-1.5 text-[13px]">
                <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-zinc-400">Recent</span>
                {history.slice(0, 8).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      setQuery(item);
                      void runSearchQuery(item);
                    }}
                    className="text-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
                  >
                    {item}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-baseline justify-center gap-x-4 gap-y-2 text-[13px]">
              <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-zinc-400">Try</span>
              {SAMPLE_QUERIES.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setQuery(sample);
                    void runSearchQuery(sample);
                  }}
                  className="text-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {(loading || hasSearched) && (
        <section className="mx-auto mt-8 max-w-3xl">
          <div className="flex items-center justify-between gap-3 border-b border-line pb-3 font-mono text-[11px] text-zinc-400">
            <span className="truncate">{cacheLine}</span>
            {!loading && meta && <TelemetryTag status={meta.cacheStatus} latency={meta.latencyMs} />}
            {loading && <span className="shimmer h-3 w-20 rounded" />}
          </div>

          {loading && (
            <div className="divide-y divide-line">
              {[0, 1, 2, 3].map((item) => (
                <ResultSkeleton key={item} />
              ))}
            </div>
          )}

          {!loading && error && (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-red-600">{error}</p>
              <button
                type="button"
                onClick={() => void runSearchQuery(submittedQuery ?? query)}
                className="btn-secondary mt-4"
              >
                Try again
              </button>
            </div>
          )}

          {!loading && !error && meta && (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-1 pt-5">
                <h2 className="text-sm text-muted">
                  {meta.total} {meta.total === 1 ? "result" : "results"} for{" "}
                  <span className="font-medium text-ink">&ldquo;{submittedQuery}&rdquo;</span>
                </h2>
                <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                  {Math.min(visibleResults.length, settings.results_per_page)} / {meta.total}
                </span>
              </div>

              {visibleResults.length === 0 ? (
                <div className="py-16 text-center">
                  <h3 className="text-base font-medium text-ink">No results found</h3>
                  <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
                    Try fewer or more general keywords, or check the spelling. SafeSearch is{" "}
                    {settings.safe_search ? "on" : "off"} in your settings.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {visibleResults.map((result, index) => {
                    const { host, path } = cleanUrl(result.url, result.domain);
                    const target = settings.open_in_new_tab ? "_blank" : "_self";
                    return (
                      <motion.article
                        key={result.url}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25, delay: Math.min(index, 8) * 0.035, ease: [0.22, 1, 0.36, 1] }}
                        className="group py-5"
                      >
                        <div className="flex items-center gap-2 font-mono text-[11px] leading-4 text-muted">
                          <Favicon domain={host} />
                          <span className="truncate text-zinc-600">
                            {host}
                            {path && <span className="text-zinc-400"> › {path}</span>}
                          </span>
                          {result.published_date && (
                            <>
                              <span className="text-zinc-300">·</span>
                              <span className="shrink-0 text-zinc-400">{formatDate(result.published_date)}</span>
                            </>
                          )}
                        </div>
                        <a href={result.url} target={target} rel="noopener noreferrer" className="mt-1.5 block">
                          <h3 className="line-clamp-2 text-[17px] font-medium leading-snug tracking-tightest text-ink transition-colors group-hover:text-accent">
                            {result.title}
                          </h3>
                        </a>
                        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted">{result.snippet}</p>
                      </motion.article>
                    );
                  })}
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
