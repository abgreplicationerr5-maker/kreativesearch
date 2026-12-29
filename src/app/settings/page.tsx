"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Check, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useApp } from "@/components/AppProvider";
import { clearLocalHistory } from "@/lib/localHistory";
import type { Region } from "@/lib/types";

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 ${
        checked ? "border-ink bg-ink" : "border-zinc-200 bg-zinc-200"
      }`}
    >
      <motion.span
        animate={{ x: checked ? 16 : 0 }}
        transition={{ type: "spring", stiffness: 560, damping: 36 }}
        className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white"
      />
    </button>
  );
}

function Segmented<T extends string | number>({
  id,
  options,
  value,
  onChange,
}: {
  id: string;
  options: Array<{ label: string; value: T }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap rounded-lg border border-line bg-paper p-0.5" role="group">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`relative rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors ${
              active ? "text-ink" : "text-muted hover:text-ink"
            }`}
          >
            {active && (
              <motion.span
                layoutId={`segmented-${id}`}
                className="absolute inset-0 rounded-md border border-line bg-white"
                transition={{ type: "spring", stiffness: 520, damping: 40 }}
              />
            )}
            <span className="relative tabular-nums">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function Row({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-6 sm:py-5">
      <div className="min-w-0">
        <h2 className="text-sm font-medium text-ink">{title}</h2>
        <p className="mt-0.5 max-w-md text-[13px] leading-relaxed text-muted">{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const CACHE_OPTIONS = [
  {
    value: "cache_first" as const,
    title: "Cache-First",
    tag: "CACHE_FIRST",
    description: "Answer from cache, then the Postgres index, then the live web.",
  },
  {
    value: "bypass" as const,
    title: "Bypass Cache",
    tag: "BYPASS",
    description: "Skip the cache and fetch live results every time.",
  },
] as const;

export default function SettingsPage() {
  const { settings, updateSettings, user, authReady, toast } = useApp();

  const handleClearHistory = () => {
    clearLocalHistory();
    toast("Local search history cleared", "success");
  };

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tightest text-ink">Settings</h1>
          <p className="mt-1 text-sm text-muted">Search defaults for this browser and your account.</p>
        </div>
        {authReady && (
          <div className="flex items-center gap-2 text-[12px] text-muted">
            <span className={`h-1.5 w-1.5 rounded-full ${user ? "bg-emerald-600" : "bg-zinc-400"}`} />
            {user ? (
              <span>Synced to your account</span>
            ) : (
              <span>
                Saved on this device.{" "}
                <Link href="/account" className="font-medium text-accent hover:underline underline-offset-2">
                  Log in to sync
                </Link>
              </span>
            )}
          </div>
        )}
      </div>

      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="card divide-y divide-line"
      >
        <Row title="SafeSearch Filter" description="Filter adult content from live web results and from searches against the local index.">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[11px] tabular-nums text-muted">{settings.safe_search ? "ON" : "OFF"}</span>
            <Toggle
              checked={settings.safe_search}
              onChange={(value) => void updateSettings({ safe_search: value })}
              label="SafeSearch Filter"
            />
          </div>
        </Row>

        <Row title="Results Per Page" description="How many result rows appear on each page of search results.">
          <Segmented
            id="rpp"
            value={settings.results_per_page}
            onChange={(value) => void updateSettings({ results_per_page: value })}
            options={[
              { label: "10", value: 10 },
              { label: "20", value: 20 },
              { label: "30", value: 30 },
            ]}
          />
        </Row>

        <Row title="Open Links in New Tab" description="Open result links in a new browser tab so your search stays open.">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[11px] tabular-nums text-muted">{settings.open_in_new_tab ? "ON" : "OFF"}</span>
            <Toggle
              checked={settings.open_in_new_tab}
              onChange={(value) => void updateSettings({ open_in_new_tab: value })}
              label="Open Links in New Tab"
            />
          </div>
        </Row>

        <Row title="Search Region" description="Bias live web results toward a region: Global, United Kingdom, United States, or Europe.">
          <Segmented<Region>
            id="region"
            value={settings.region}
            onChange={(value) => void updateSettings({ region: value })}
            options={[
              { label: "Global", value: "global" },
              { label: "UK", value: "uk" },
              { label: "US", value: "us" },
              { label: "EU", value: "eu" },
            ]}
          />
        </Row>

        <div className="px-5 py-4 sm:px-6 sm:py-5">
          <h2 className="text-sm font-medium text-ink">Cache Mode</h2>
          <p className="mt-0.5 max-w-lg text-[13px] leading-relaxed text-muted">
            Cache-First answers from Supabase search_cache or the PostgreSQL index in milliseconds. Bypass Cache always
            goes to the live web and refreshes the cache with fresh results.
          </p>
          <div className="mt-3 grid gap-2 sm:max-w-md" role="radiogroup" aria-label="Cache Mode">
            {CACHE_OPTIONS.map((option) => {
              const active = settings.cache_preference === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => void updateSettings({ cache_preference: option.value })}
                  className={`flex items-start gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors ${
                    active ? "border-ink bg-paper" : "border-line bg-white hover:border-zinc-300"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                      active ? "border-ink bg-ink" : "border-zinc-300 bg-white"
                    }`}
                  >
                    {active && <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="text-[13px] font-medium text-ink">{option.title}</span>
                      <span className="font-mono text-[10px] uppercase tracking-wide text-zinc-400">{option.tag}</span>
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-relaxed text-muted">{option.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <Row
          title="Local Search History"
          description="Recent searches are stored only in this browser to power quick re-search links on the home page."
        >
          <button type="button" onClick={handleClearHistory} className="btn-danger">
            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            Clear Local Search History
          </button>
        </Row>
      </motion.div>

      <p className="mt-4 text-center text-[12px] text-zinc-400">
        Settings are stored in localStorage and saved to your Supabase account when you are logged in.
      </p>
    </div>
  );
}
