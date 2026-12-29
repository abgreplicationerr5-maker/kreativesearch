"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Check, Globe2, History, Layers, ListFilter, ShieldCheck, Trash2, UserRound } from "lucide-react";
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
      className={`relative h-7 w-12 shrink-0 rounded-full border transition-colors ${
        checked ? "border-accent bg-accent" : "border-line bg-slate-200"
      }`}
    >
      <motion.span
        animate={{ x: checked ? 21 : 0 }}
        transition={{ type: "spring", stiffness: 520, damping: 34 }}
        className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm"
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
    <div className="inline-flex flex-wrap rounded-xl border border-line bg-card p-1">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            onClick={() => onChange(option.value)}
            className={`relative rounded-lg px-4 py-2 text-sm font-medium transition ${
              active ? "text-accent" : "text-slate-500 hover:text-ink"
            }`}
          >
            {active && (
              <motion.span
                layoutId={`segmented-${id}`}
                className="absolute inset-0 rounded-lg border border-indigo-100 bg-white shadow-sm"
                transition={{ type: "spring", stiffness: 450, damping: 34 }}
              />
            )}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function SettingRow({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div className="flex items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-card text-accent">
          {icon}
        </div>
        <div>
          <h3 className="text-sm font-semibold text-ink">{title}</h3>
          <p className="mt-0.5 max-w-md text-sm leading-relaxed text-slate-500">{description}</p>
        </div>
      </div>
      <div className="shrink-0 pl-[54px] sm:pl-0">{children}</div>
    </div>
  );
}

export default function SettingsPage() {
  const { settings, updateSettings, user, authReady, toast } = useApp();

  const handleClearHistory = () => {
    clearLocalHistory();
    toast("Local search history cleared", "success");
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink">Settings</h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Tune how KreativeSearch searches, ranks, and opens results. Changes save instantly.
          </p>
        </div>
        {authReady && (
          <div className="chip shrink-0">
            {user ? (
              <>
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                Synced to your account
              </>
            ) : (
              <>
                <UserRound className="h-3.5 w-3.5 text-accent" />
                <span>
                  Saved on this device.{" "}
                  <Link href="/account" className="font-semibold text-accent hover:underline">
                    Log in to sync
                  </Link>
                </span>
              </>
            )}
          </div>
        )}
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="card divide-y divide-line overflow-hidden"
      >
        <SettingRow
          icon={<ShieldCheck className="h-5 w-5" />}
          title="SafeSearch Filter"
          description="Filter adult content from live web results and from searches against the local index."
        >
          <div className="flex items-center gap-3">
            <span className={`text-xs font-semibold ${settings.safe_search ? "text-accent" : "text-slate-400"}`}>
              {settings.safe_search ? "On" : "Off"}
            </span>
            <Toggle
              checked={settings.safe_search}
              onChange={(value) => void updateSettings({ safe_search: value })}
              label="SafeSearch Filter"
            />
          </div>
        </SettingRow>

        <SettingRow
          icon={<ListFilter className="h-5 w-5" />}
          title="Results Per Page"
          description="Choose how many result cards appear on each page of search results."
        >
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
        </SettingRow>

        <SettingRow
          icon={<Layers className="h-5 w-5" />}
          title="Open Links in New Tab"
          description="Open result links in a new browser tab so your search stays open."
        >
          <div className="flex items-center gap-3">
            <span className={`text-xs font-semibold ${settings.open_in_new_tab ? "text-accent" : "text-slate-400"}`}>
              {settings.open_in_new_tab ? "On" : "Off"}
            </span>
            <Toggle
              checked={settings.open_in_new_tab}
              onChange={(value) => void updateSettings({ open_in_new_tab: value })}
              label="Open Links in New Tab"
            />
          </div>
        </SettingRow>

        <SettingRow
          icon={<Globe2 className="h-5 w-5" />}
          title="Search Region"
          description="Bias live web results toward a region: Global, United Kingdom, United States, or Europe."
        >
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
        </SettingRow>

        <div className="p-5 sm:p-6">
          <div className="mb-4 flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-card text-accent">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-ink">Cache Mode</h3>
              <p className="mt-0.5 max-w-md text-sm leading-relaxed text-slate-500">
                Cache-First answers from Supabase search_cache or the PostgreSQL index in milliseconds.
                Bypass Cache always goes to the live web and refreshes the cache with fresh results.
              </p>
            </div>
          </div>
          <div className="grid gap-3 pl-[54px] sm:grid-cols-2 sm:pl-[54px]">
            {(
              [
                {
                  value: "cache_first" as const,
                  title: "Cache-First",
                  badge: "Fastest",
                  description: "Instant answers from cache, index, then live web fallback.",
                },
                {
                  value: "bypass" as const,
                  title: "Bypass Cache",
                  badge: "Fresh Web",
                  description: "Skip the cache and fetch live results every time.",
                },
              ] as const
            ).map((option) => {
              const active = settings.cache_preference === option.value;
              return (
                <motion.button
                  key={option.value}
                  type="button"
                  whileTap={{ scale: 0.985 }}
                  onClick={() => void updateSettings({ cache_preference: option.value })}
                  className={`relative rounded-xl border p-4 text-left transition ${
                    active
                      ? "border-accent bg-accent-soft/60 ring-4 ring-accent/10"
                      : "border-line bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ink">{option.title}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        active ? "bg-accent text-white" : "bg-card text-slate-500"
                      }`}
                    >
                      {option.badge}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{option.description}</p>
                  {active && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-white shadow">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </motion.button>
              );
            })}
          </div>
        </div>

        <SettingRow
          icon={<History className="h-5 w-5" />}
          title="Local Search History"
          description="Recent searches are stored only in this browser to power quick re-search chips on the home page."
        >
          <button type="button" onClick={handleClearHistory} className="btn-danger">
            <Trash2 className="h-4 w-4" />
            Clear Local Search History
          </button>
        </SettingRow>
      </motion.div>

      <p className="mt-5 text-center text-xs text-slate-400">
        Settings are stored in localStorage and saved to your Supabase account when you are logged in.
      </p>
    </div>
  );
}
