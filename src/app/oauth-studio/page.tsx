"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Loader2,
  Palette,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { OAuthButton } from "@/components/OAuthButton";
import {
  MODE_LABELS,
  RADIUS_LABELS,
  SIZE_LABELS,
  THEME_LABELS,
  buildAuthorizeUrl,
  buildCallbackSnippet,
  buildHtmlSnippet,
  buildReactSnippet,
  kindsForMode,
  type OAuthButtonKind,
  type OAuthRadius,
  type OAuthSize,
  type OAuthTheme,
  type OAuthWidgetMode,
} from "@/lib/oauthWidget";
import type { OAuthAppPublic } from "@/lib/types";
import { formatDate } from "@/lib/utils";

type CodeLang = "html" | "react" | "callback";

const SECRET_STORAGE_PREFIX = "kreativesearch.oauth_secret.";
const TEST_STORAGE_KEY = "kreativesearch.oauth_last_test";

function randomState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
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

function OptionPills<T extends string>({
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
    <div className="inline-flex flex-wrap rounded-xl border border-line bg-card p-1">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={`relative rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-[13px] ${
              active ? "text-accent" : "text-slate-500 hover:text-ink"
            }`}
          >
            {active && (
              <motion.span
                layoutId={`oauth-option-${id}`}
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

export default function OAuthStudioPage() {
  const { user, authReady, getAccessToken, toast } = useApp();

  const [origin, setOrigin] = useState("");
  const [apps, setApps] = useState<OAuthAppPublic[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);
  const [appName, setAppName] = useState("");
  const [uriInput, setUriInput] = useState("");
  const [uriList, setUriList] = useState<string[]>([]);
  const [creatingApp, setCreatingApp] = useState(false);
  const [createdApp, setCreatedApp] = useState<{ app: OAuthAppPublic; clientSecret: string } | null>(null);
  const [busyAppId, setBusyAppId] = useState<string | null>(null);

  const [selectedClientId, setSelectedClientId] = useState("");
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<OAuthWidgetMode>("login");
  const [theme, setTheme] = useState<OAuthTheme>("white");
  const [radius, setRadius] = useState<OAuthRadius>("rounded");
  const [size, setSize] = useState<OAuthSize>("standard");
  const [lang, setLang] = useState<CodeLang>("html");
  const [preferredRedirect, setPreferredRedirect] = useState("");

  // Set the recommended callback URL once the origin is known
  useEffect(() => {
    const currentOrigin = window.location.origin;
    setOrigin(currentOrigin);
    const callbackUri = `${currentOrigin}/oauth/callback`;
    setUriInput((current) => current || callbackUri);
    setUriList((current) => (current.length > 0 ? current : [callbackUri]));
    try {
      const nextSecrets: Record<string, string> = {};
      for (let i = 0; i < window.sessionStorage.length; i += 1) {
        const key = window.sessionStorage.key(i);
        if (key && key.startsWith(SECRET_STORAGE_PREFIX)) {
          const value = window.sessionStorage.getItem(key);
          if (value) nextSecrets[key.slice(SECRET_STORAGE_PREFIX.length)] = value;
        }
      }
      setSecrets(nextSecrets);
    } catch {
      // ignore
    }
  }, []);

  const loadApps = useCallback(async () => {
    setLoadingApps(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch("/api/oauth/apps", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as { apps?: OAuthAppPublic[] };
      const list = json.apps ?? [];
      setApps(list);
      setSelectedClientId((current) =>
        current && list.some((app) => app.client_id === current) ? current : list[0]?.client_id ?? ""
      );
    } catch {
      // keep previous
    } finally {
      setLoadingApps(false);
    }
  }, [getAccessToken]);

  useEffect(() => {
    if (user) void loadApps();
    else {
      setApps([]);
      setSelectedClientId("");
    }
  }, [user, loadApps]);

  // Listen for results from the live-test popup
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; ok?: boolean; email?: string; message?: string } | null;
      if (!data || data.type !== "ks-oauth-result") return;
      if (data.ok) {
        toast(`OAuth test passed${data.email ? ` — signed in as ${data.email}` : ""}`, "success");
      } else {
        toast(`OAuth test failed: ${data.message ?? "unknown error"}`, "error");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [toast]);

  const selectedApp = useMemo(
    () => apps.find((app) => app.client_id === selectedClientId) ?? null,
    [apps, selectedClientId]
  );

  const redirectUri = useMemo(() => {
    if (!selectedApp) return "";
    const callbackUri = origin ? `${origin}/oauth/callback` : "";
    if (preferredRedirect && selectedApp.redirect_uris.includes(preferredRedirect)) return preferredRedirect;
    return selectedApp.redirect_uris.find((uri) => uri === callbackUri) ?? selectedApp.redirect_uris[0] ?? "";
  }, [selectedApp, preferredRedirect, origin]);

  useEffect(() => {
    setPreferredRedirect("");
  }, [selectedClientId]);

  const addUri = () => {
    const value = uriInput.trim();
    if (!value) return;
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("bad protocol");
      if (parsed.protocol === "http:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
        throw new Error("http not allowed");
      }
    } catch {
      toast("Enter a valid https:// redirect URI (http:// is allowed for localhost).", "error");
      return;
    }
    const normalized = value.replace(/\/$/, "");
    if (uriList.includes(normalized)) {
      toast("That redirect URI is already in the list.", "info");
      return;
    }
    setUriList((current) => [...current, normalized]);
    setUriInput("");
  };

  const registerApp = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!appName.trim()) {
      toast("Enter an app name.", "error");
      return;
    }
    let uris = uriList;
    if (uriInput.trim() && uris.length === 0) {
      addUri();
      uris = [uriInput.trim().replace(/\/$/, "")];
    }
    if (uris.length === 0) {
      toast("Add at least one redirect URI.", "error");
      return;
    }
    setCreatingApp(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("no session");
      const res = await fetch("/api/oauth/apps", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ app_name: appName.trim(), redirect_uris: uris }),
      });
      const json = (await res.json()) as {
        app?: OAuthAppPublic;
        client_secret?: string;
        error?: { message?: string };
      };
      if (!res.ok || !json.app || !json.client_secret) {
        throw new Error(json.error?.message ?? "Could not register the app.");
      }
      const app = json.app;
      setCreatedApp({ app, clientSecret: json.client_secret });
      setApps((current) => [app, ...current]);
      setSelectedClientId(app.client_id);
      setSecrets((current) => ({ ...current, [app.client_id]: json.client_secret as string }));
      try {
        window.sessionStorage.setItem(`${SECRET_STORAGE_PREFIX}${app.client_id}`, json.client_secret);
      } catch {
        // ignore
      }
      setAppName("");
      const callbackUri = `${origin}/oauth/callback`;
      setUriList([callbackUri]);
      setUriInput(callbackUri);
      toast("OAuth app registered. Copy the client secret now.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not register the app.", "error");
    } finally {
      setCreatingApp(false);
    }
  };

  const deleteApp = async (app: OAuthAppPublic) => {
    if (!window.confirm(`Delete OAuth app "${app.app_name}"? Existing codes and tokens for it will stop working.`)) return;
    setBusyAppId(app.id);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("no session");
      const res = await fetch(`/api/oauth/apps?id=${encodeURIComponent(app.id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("delete failed");
      setApps((current) => current.filter((item) => item.id !== app.id));
      if (selectedClientId === app.client_id) {
        const next = apps.find((item) => item.client_id !== app.client_id);
        setSelectedClientId(next?.client_id ?? "");
      }
      if (createdApp?.app.client_id === app.client_id) setCreatedApp(null);
      toast("OAuth app deleted", "success");
    } catch {
      toast("Could not delete the OAuth app.", "error");
    } finally {
      setBusyAppId(null);
    }
  };

  const launchPreview = (kind: OAuthButtonKind) => {
    if (!selectedApp || !origin) {
      toast("Register an OAuth app first to launch the live test popup.", "error");
      return;
    }
    if (!redirectUri) {
      toast("The selected app has no redirect URI.", "error");
      return;
    }
    const state = randomState();
    const secret = secrets[selectedApp.client_id] ?? null;
    try {
      window.sessionStorage.setItem(
        TEST_STORAGE_KEY,
        JSON.stringify({
          client_id: selectedApp.client_id,
          redirect_uri: redirectUri,
          state,
          has_secret: Boolean(secret),
        })
      );
    } catch {
      // ignore
    }
    const url = buildAuthorizeUrl({
      baseUrl: origin,
      clientId: selectedApp.client_id,
      redirectUri,
      kind,
      state,
    });
    const popup = window.open(url, "ks_oauth_preview", "width=540,height=760,popup=yes");
    if (!popup) {
      toast("The popup was blocked. Allow popups for this site and try again.", "error");
      return;
    }
    popup.focus();
  };

  const codeOptions = useMemo(
    () => ({
      baseUrl: origin || "https://your-app.vercel.app",
      clientId: selectedApp?.client_id ?? "ks_client_register_an_app_first",
      redirectUri: redirectUri || `${origin || "https://your-app.vercel.app"}/oauth/callback`,
      mode,
      theme,
      radius,
      size,
    }),
    [origin, selectedApp, redirectUri, mode, theme, radius, size]
  );

  const snippet = useMemo(() => {
    if (lang === "html") return buildHtmlSnippet(codeOptions);
    if (lang === "react") return buildReactSnippet(codeOptions);
    return buildCallbackSnippet(codeOptions);
  }, [lang, codeOptions]);

  const previewKinds = kindsForMode(mode);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink">OAuth Login Studio</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-500">
            Add “Log In with KreativeSearch” and “Sign Up with KreativeSearch” to any app. Register a client,
            customize the button, test the real flow, and copy production code.
          </p>
        </div>
        <span className="chip shrink-0">
          <ShieldCheck className="h-3.5 w-3.5 text-accent" /> OAuth 2.0 Authorization Code
        </span>
      </div>

      {/* Register app */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-ink">1. Register an OAuth application</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              You get a real <code className="font-mono">ks_client_...</code> id and a one-time{" "}
              <code className="font-mono">ks_secret_...</code> secret (stored hashed).
            </p>
          </div>
          {user && (
            <span className="chip">
              {apps.length} {apps.length === 1 ? "app" : "apps"}
            </span>
          )}
        </div>

        {!authReady ? (
          <div className="space-y-3 p-6">
            <div className="shimmer h-10 w-full rounded-xl" />
            <div className="shimmer h-24 w-full rounded-xl" />
          </div>
        ) : !user ? (
          <div className="flex flex-col items-center gap-4 p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-ink">Log in to register OAuth applications</h3>
              <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
                Apps belong to your KreativeSearch account, so you can manage them and see connected users.
              </p>
            </div>
            <Link href="/account" className="btn-primary">
              Log in or sign up
            </Link>
          </div>
        ) : (
          <div className="space-y-5 p-6">
            <form onSubmit={registerApp} className="rounded-2xl border border-line bg-card p-5">
              <div className="grid gap-4 lg:grid-cols-2">
                <div>
                  <label className="label" htmlFor="oauth-app-name">
                    App name
                  </label>
                  <input
                    id="oauth-app-name"
                    className="input"
                    value={appName}
                    onChange={(event) => setAppName(event.target.value)}
                    placeholder="Acme Notes"
                    maxLength={80}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="oauth-redirect-uri">
                    Redirect URI
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="oauth-redirect-uri"
                      className="input font-mono text-xs"
                      value={uriInput}
                      onChange={(event) => setUriInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          addUri();
                        }
                      }}
                      placeholder="https://yourapp.com/api/auth/callback"
                    />
                    <button type="button" onClick={addUri} className="btn-secondary shrink-0 !px-3" aria-label="Add redirect URI">
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {uriList.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {uriList.map((uri) => (
                    <span
                      key={uri}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 font-mono text-[11px] text-slate-600"
                    >
                      {uri}
                      <button
                        type="button"
                        onClick={() => setUriList((current) => current.filter((item) => item !== uri))}
                        className="rounded-full p-0.5 text-slate-400 transition hover:bg-card hover:text-red-500"
                        aria-label={`Remove ${uri}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-4 flex justify-end">
                <motion.button
                  type="submit"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  disabled={creatingApp}
                  className="btn-primary"
                >
                  {creatingApp ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Register OAuth App
                </motion.button>
              </div>
            </form>

            <AnimatePresence>
              {createdApp && (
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
                        “{createdApp.app.app_name}” is ready
                      </div>
                      <button
                        type="button"
                        onClick={() => setCreatedApp(null)}
                        className="text-xs font-semibold text-emerald-700 hover:underline"
                      >
                        Dismiss
                      </button>
                    </div>
                    <p className="mt-1.5 text-xs text-emerald-700">
                      Copy the client secret now. It is stored hashed in Supabase and cannot be shown again.
                    </p>
                    <div className="mt-3 space-y-2.5">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <span className="w-24 shrink-0 text-xs font-semibold uppercase tracking-wide text-emerald-700">Client ID</span>
                        <code className="min-w-0 flex-1 break-all rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5 font-mono text-xs text-ink">
                          {createdApp.app.client_id}
                        </code>
                        <CopyButton text={createdApp.app.client_id} label="Copy ID" />
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <span className="w-24 shrink-0 text-xs font-semibold uppercase tracking-wide text-emerald-700">Client Secret</span>
                        <code className="min-w-0 flex-1 break-all rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5 font-mono text-xs text-ink">
                          {createdApp.clientSecret}
                        </code>
                        <CopyButton text={createdApp.clientSecret} label="Copy secret" />
                      </div>
                    </div>
                    <p className="mt-2 text-[11px] text-emerald-700">
                      The secret is kept in this browser tab&apos;s session storage so the live preview can
                      complete the token exchange automatically.
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {loadingApps && apps.length === 0 ? (
              <div className="space-y-2">
                <div className="shimmer h-14 w-full rounded-xl" />
                <div className="shimmer h-14 w-full rounded-xl" />
              </div>
            ) : apps.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-slate-500">
                No OAuth apps yet. Register one above to unlock the live preview and code generator.
              </div>
            ) : (
              <ul className="space-y-2">
                {apps.map((app) => (
                  <li
                    key={app.id}
                    className={`flex flex-col gap-2 rounded-2xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${
                      app.client_id === selectedClientId ? "border-accent/40 bg-accent-soft/40" : "border-line bg-white"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-ink">{app.app_name}</span>
                        <code className="rounded-lg bg-card px-2 py-0.5 font-mono text-[11px] text-slate-500">
                          {app.client_id}
                        </code>
                      </div>
                      <p className="mt-1 truncate text-xs text-slate-400">
                        {app.redirect_uris.join(" · ")} · created {formatDate(app.created_at)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedClientId(app.client_id)}
                        disabled={app.client_id === selectedClientId}
                        className="btn-secondary !px-3 !py-1.5 !text-xs"
                      >
                        {app.client_id === selectedClientId ? "Selected" : "Use app"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteApp(app)}
                        disabled={busyAppId === app.id}
                        className="btn-danger !px-3 !py-1.5 !text-xs"
                        aria-label={`Delete ${app.app_name}`}
                      >
                        {busyAppId === app.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Customizer + preview */}
      <section className="card overflow-hidden">
        <div className="border-b border-line px-6 py-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <Palette className="h-4 w-4 text-accent" /> 2. Customize the button
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Pick a mode, style, radius, and size. The live preview is the real button, wired to the selected client.
          </p>
        </div>

        <div className="grid gap-0 lg:grid-cols-2">
          <div className="space-y-5 border-b border-line p-6 lg:border-b-0 lg:border-r">
            <div>
              <label className="label" htmlFor="oauth-app-select">
                Application (client_id)
              </label>
              <select
                id="oauth-app-select"
                className="input"
                value={selectedClientId}
                onChange={(event) => setSelectedClientId(event.target.value)}
                disabled={apps.length === 0}
              >
                {apps.length === 0 && <option value="">No apps registered yet</option>}
                {apps.map((app) => (
                  <option key={app.id} value={app.client_id}>
                    {app.app_name} — {app.client_id}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="label">Button mode</span>
              <div className="grid gap-2">
                {(Object.keys(MODE_LABELS) as OAuthWidgetMode[]).map((option) => {
                  const active = mode === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setMode(option)}
                      className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-medium transition ${
                        active
                          ? "border-accent bg-accent-soft/60 text-accent ring-4 ring-accent/10"
                          : "border-line bg-white text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      <span>{MODE_LABELS[option]}</span>
                      {active && <Check className="h-4 w-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <span className="label">Theme</span>
                <OptionPills<OAuthTheme>
                  id="theme"
                  value={theme}
                  onChange={setTheme}
                  options={(Object.keys(THEME_LABELS) as OAuthTheme[]).map((value) => ({
                    value,
                    label: THEME_LABELS[value],
                  }))}
                />
              </div>
              <div>
                <span className="label">Corner radius</span>
                <OptionPills<OAuthRadius>
                  id="radius"
                  value={radius}
                  onChange={setRadius}
                  options={(Object.keys(RADIUS_LABELS) as OAuthRadius[]).map((value) => ({
                    value,
                    label: RADIUS_LABELS[value],
                  }))}
                />
              </div>
              <div>
                <span className="label">Size</span>
                <OptionPills<OAuthSize>
                  id="size"
                  value={size}
                  onChange={setSize}
                  options={(Object.keys(SIZE_LABELS) as OAuthSize[]).map((value) => ({
                    value,
                    label: SIZE_LABELS[value],
                  }))}
                />
              </div>
            </div>

            {selectedApp && selectedApp.redirect_uris.length > 0 && (
              <div>
                <label className="label" htmlFor="oauth-test-redirect">
                  Test redirect URI
                </label>
                <select
                  id="oauth-test-redirect"
                  className="input font-mono text-xs"
                  value={redirectUri}
                  onChange={(event) => setPreferredRedirect(event.target.value)}
                >
                  {selectedApp.redirect_uris.map((uri) => (
                    <option key={uri} value={uri}>
                      {uri}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  {selectedApp.redirect_uris.includes(`${origin}/oauth/callback`)
                    ? "The KreativeSearch test callback completes the full code → token → userinfo exchange."
                    : "External redirect URIs will receive ?code=...&state=... directly."}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-col justify-between gap-5 bg-card/50 p-6">
            <div>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-ink">Live interactive preview</h3>
                <span className="chip">
                  <Sparkles className="h-3.5 w-3.5 text-accent" />
                  Click to test
                </span>
              </div>
              <div className="flex min-h-[220px] items-center justify-center rounded-2xl border border-line bg-white p-8 [background-image:radial-gradient(#E2E8F0_1px,transparent_1px)] [background-size:16px_16px]">
                <div className="flex w-full flex-wrap items-center justify-center gap-3">
                  {previewKinds.map((kind) => (
                    <OAuthButton
                      key={kind}
                      kind={kind}
                      theme={theme}
                      radius={radius}
                      size={size}
                      onClick={() => launchPreview(kind)}
                    />
                  ))}
                </div>
              </div>
              {!selectedApp && (
                <p className="mt-2.5 text-xs text-slate-500">
                  Register an OAuth app above to make the preview buttons launch a live{" "}
                  <code className="font-mono">/oauth/authorize</code> popup.
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-line bg-white p-4 text-xs leading-relaxed text-slate-500">
              <div className="mb-2 font-semibold uppercase tracking-[0.08em] text-slate-400">What the popup tests</div>
              <ol className="space-y-1.5">
                <li>
                  <span className="font-semibold text-ink">1.</span> Opens{" "}
                  <code className="font-mono text-[11px] text-slate-600">/oauth/authorize</code> in {mode === "both" ? "Login or Signup" : mode === "signup" ? "Signup" : "Login"} mode.
                </li>
                <li>
                  <span className="font-semibold text-ink">2.</span> Issues a single-use code in{" "}
                  <code className="font-mono text-[11px] text-slate-600">oauth_codes</code> and redirects to{" "}
                  <code className="font-mono text-[11px] text-slate-600">redirect_uri</code>.
                </li>
                <li>
                  <span className="font-semibold text-ink">3.</span> At <code className="font-mono text-[11px] text-slate-600">{origin}/oauth/callback</code>, exchanges the code at{" "}
                  <code className="font-mono text-[11px] text-slate-600">/api/oauth/token</code> and loads{" "}
                  <code className="font-mono text-[11px] text-slate-600">/api/oauth/userinfo</code>.
                </li>
              </ol>
            </div>
          </div>
        </div>

        {/* Code generator */}
        <div className="border-t border-line p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Code2 className="h-4 w-4 text-accent" /> 3. Embed code generator
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Pre-filled with the selected client_id, redirect URI, button style, and your deployment URL.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-line bg-card p-1">
                {(
                  [
                    { key: "html" as const, label: "HTML / JS" },
                    { key: "react" as const, label: "React / Next.js" },
                    { key: "callback" as const, label: "Callback Handler" },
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
                        layoutId="oauth-code-tab"
                        className="absolute inset-0 rounded-lg border border-indigo-100 bg-white shadow-sm"
                        transition={{ type: "spring", stiffness: 450, damping: 34 }}
                      />
                    )}
                    <span className="relative">{item.label}</span>
                  </button>
                ))}
              </div>
              <CopyButton text={snippet} label="Copy code" />
            </div>
          </div>
          {!selectedApp && (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
              Register an OAuth app above, then select it. The generated code fills in that app&apos;s real client_id
              and redirect URI.
            </p>
          )}
          <pre className="code-block mt-4 max-h-[480px] overflow-auto">{snippet}</pre>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <a
              href={`/api/oauth/token`}
              target="_blank"
              rel="noreferrer"
              className="chip hover:border-indigo-200 hover:text-accent"
            >
              POST /api/oauth/token <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={`/api/oauth/userinfo`}
              target="_blank"
              rel="noreferrer"
              className="chip hover:border-indigo-200 hover:text-accent"
            >
              GET /api/oauth/userinfo <ArrowUpRight className="h-3 w-3" />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
