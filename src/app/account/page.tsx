"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Loader2, LogOut, Unlink } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { BrandMark } from "@/components/Logo";
import { getBrowserSupabase, hasBrowserSupabase } from "@/lib/supabase/browser";
import type { OAuthAuthorization, Telemetry } from "@/lib/types";
import { formatDate } from "@/lib/utils";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type AuthMode = "login" | "signup";

function AuthCard() {
  const { toast, refreshUser } = useApp();
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("The password must be at least 8 characters long.");
      return;
    }
    if (mode === "signup" && password !== confirmPassword) {
      setError("The two passwords do not match.");
      return;
    }
    if (!hasBrowserSupabase()) {
      setError("Supabase is not configured. Add the public Supabase env vars.");
      return;
    }

    setBusy(true);
    try {
      const supabase = getBrowserSupabase();
      if (mode === "signup") {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: cleanEmail, password, full_name: fullName.trim() }),
        });
        const json = (await res.json()) as { error?: { message?: string } };
        if (!res.ok) {
          setError(json.error?.message ?? "Could not create the account.");
          return;
        }
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (signInError) {
          setError(signInError.message);
          return;
        }
        toast("Account created. Welcome to KreativeSearch!", "success");
        setPassword("");
        setConfirmPassword("");
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (signInError) {
          setError(signInError.message);
          return;
        }
        await refreshUser();
        toast("Welcome back!", "success");
        setPassword("");
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[400px]">
      <div className="mb-6">
        <BrandMark className="h-6 w-6 text-ink" />
        <h1 className="mt-4 text-2xl font-semibold tracking-tightest text-ink">Account</h1>
        <p className="mt-1 text-sm text-muted">
          Log in or create an account to sync settings, manage API keys, and review OAuth access.
        </p>
      </div>

      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="card p-6">
        <div className="mb-5 grid grid-cols-2 border-b border-line">
          {(["login", "signup"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setMode(item);
                setError(null);
              }}
              className={`relative pb-2.5 text-[13px] font-medium transition-colors ${
                mode === item ? "text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {mode === item && (
                <motion.span
                  layoutId="account-auth-tab"
                  className="absolute inset-x-0 -bottom-px h-px bg-ink"
                  transition={{ type: "spring", stiffness: 520, damping: 40 }}
                />
              )}
              {item === "login" ? "Log In" : "Sign Up"}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="space-y-4">
          {mode === "signup" && (
            <div>
              <label className="label" htmlFor="full-name">
                Display name
              </label>
              <input
                id="full-name"
                className="input"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                placeholder="Ada Lovelace"
                autoComplete="name"
              />
            </div>
          )}
          <div>
            <label className="label" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              type="email"
              className="input"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              className="input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 8 characters"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
            />
          </div>
          {mode === "signup" && (
            <div>
              <label className="label" htmlFor="confirm-password">
                Confirm password
              </label>
              <input
                id="confirm-password"
                type="password"
                className="input"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Repeat your password"
                autoComplete="new-password"
                required
              />
            </div>
          )}

          {error && (
            <p className="text-[13px] text-red-600" role="alert">
              {error}
            </p>
          )}

          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />}
            {mode === "login" ? "Log In" : "Create Account"}
          </button>
        </form>

        <p className="mt-4 text-[12px] leading-relaxed text-zinc-400">
          By continuing you agree to use KreativeSearch responsibly. Emails are verified automatically on signup.
        </p>
      </motion.div>
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="bg-white p-5">
      <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">{label}</div>
      <div className="mt-2 font-mono text-[26px] font-medium leading-none tabular-nums tracking-tight text-ink">{value}</div>
      <div className="mt-2 text-[12px] text-zinc-400">{hint}</div>
    </div>
  );
}

function Dashboard() {
  const { user, getAccessToken, signOut, toast, refreshUser } = useApp();
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);
  const [loadingTelemetry, setLoadingTelemetry] = useState(true);
  const [displayName, setDisplayName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  useEffect(() => {
    const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
    setDisplayName(typeof meta.full_name === "string" ? meta.full_name : "");
  }, [user]);

  const loadTelemetry = useCallback(async () => {
    setLoadingTelemetry(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch("/api/account/telemetry", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as { telemetry?: Telemetry };
      if (json.telemetry) setTelemetry(json.telemetry);
    } catch {
      // keep previous data
    } finally {
      setLoadingTelemetry(false);
    }
  }, [getAccessToken]);

  useEffect(() => {
    if (user) void loadTelemetry();
  }, [user, loadTelemetry]);

  const saveName = async () => {
    if (!hasBrowserSupabase() || !user) return;
    setSavingName(true);
    try {
      const { error } = await getBrowserSupabase().auth.updateUser({
        data: { full_name: displayName.trim() },
      });
      if (error) throw error;
      await refreshUser();
      toast("Display name updated", "success");
    } catch {
      toast("Could not update the display name", "error");
    } finally {
      setSavingName(false);
    }
  };

  const savePassword = async () => {
    setPasswordError(null);
    if (newPassword.length < 8) {
      setPasswordError("The new password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("The two passwords do not match.");
      return;
    }
    if (!hasBrowserSupabase()) return;
    setSavingPassword(true);
    try {
      const { error } = await getBrowserSupabase().auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      toast("Password updated", "success");
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : "Could not update the password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const revoke = async (authorization: OAuthAuthorization) => {
    setRevokingId(authorization.id);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("no session");
      const res = await fetch(`/api/account/authorizations?id=${encodeURIComponent(authorization.id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("revoke failed");
      toast(`Access revoked for ${authorization.app_name}`, "success");
      await loadTelemetry();
    } catch {
      toast("Could not revoke access. Please try again.", "error");
    } finally {
      setRevokingId(null);
    }
  };

  if (!user) return null;

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name = typeof meta.full_name === "string" && meta.full_name.trim() ? meta.full_name.trim() : "";
  const initial = (name || user.email || "K").charAt(0).toUpperCase();
  const activeAuthorizations = (telemetry?.authorizations ?? []).filter((a) => !a.revoked_at);
  const revokedAuthorizations = (telemetry?.authorizations ?? []).filter((a) => a.revoked_at);

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tightest text-ink">Account</h1>
          <p className="mt-1 text-sm text-muted">Profile, security, and connected applications.</p>
        </div>
        <button type="button" onClick={() => void signOut()} className="btn-secondary self-start !py-2">
          <LogOut className="h-4 w-4" strokeWidth={1.5} />
          Log Out
        </button>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6"
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-paper font-mono text-sm font-medium text-ink">
          {initial}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="truncate text-lg font-semibold tracking-tight text-ink">{name || "KreativeSearch user"}</h2>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" /> VERIFIED
            </span>
          </div>
          <p className="mt-0.5 truncate text-sm text-muted">{user.email}</p>
          <p className="mt-1 font-mono text-[11px] text-zinc-400">
            Member since {formatDate(user.created_at)} · ID {user.id.slice(0, 8)}…
          </p>
        </div>
      </motion.div>

      <div className="grid gap-4 lg:grid-cols-2">
        <motion.section initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04, duration: 0.2 }} className="card p-5 sm:p-6">
          <h2 className="text-sm font-medium text-ink">Profile Display Name</h2>
          <p className="mt-0.5 text-[13px] text-muted">Shared with apps you authorize through KreativeSearch.</p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              className="input"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Your display name"
              maxLength={80}
              aria-label="Display name"
            />
            <button type="button" onClick={() => void saveName()} disabled={savingName} className="btn-primary shrink-0">
              {savingName && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />}
              Save name
            </button>
          </div>
        </motion.section>

        <motion.section initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08, duration: 0.2 }} className="card p-5 sm:p-6">
          <h2 className="text-sm font-medium text-ink">Update Password</h2>
          <p className="mt-0.5 text-[13px] text-muted">At least 8 characters. You stay logged in after the change.</p>
          <div className="mt-4 space-y-2.5">
            <input
              type="password"
              className="input"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="New password"
              autoComplete="new-password"
              aria-label="New password"
            />
            <input
              type="password"
              className="input"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="Confirm new password"
              autoComplete="new-password"
              aria-label="Confirm new password"
            />
            {passwordError && <p className="text-[13px] text-red-600">{passwordError}</p>}
            <button type="button" onClick={() => void savePassword()} disabled={savingPassword} className="btn-secondary w-full">
              {savingPassword && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />}
              Update password
            </button>
          </div>
        </motion.section>
      </div>

      <section>
        <h2 className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted">Live account telemetry</h2>
        <div className="card grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4">
          {loadingTelemetry && !telemetry ? (
            [0, 1, 2, 3].map((item) => (
              <div key={item} className="bg-white p-5">
                <div className="shimmer h-2.5 w-20 rounded-full" />
                <div className="shimmer mt-3 h-6 w-12 rounded" />
                <div className="shimmer mt-3 h-2.5 w-28 rounded-full" />
              </div>
            ))
          ) : (
            <>
              <Metric label="Total searches" value={String(telemetry?.total_searches ?? 0)} hint="Searches run while logged in" />
              <Metric label="Total API calls" value={String(telemetry?.total_api_calls ?? 0)} hint="Across all of your keys" />
              <Metric label="OAuth apps" value={String(telemetry?.active_oauth_apps ?? 0)} hint="Registered in OAuth Studio" />
              <Metric label="Connected apps" value={String(telemetry?.connected_authorizations ?? 0)} hint="Active authorizations" />
            </>
          )}
        </div>
      </section>

      <motion.section
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.16, duration: 0.2 }}
        className="card overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-sm font-medium text-ink">Connected OAuth authorizations</h2>
            <p className="mt-0.5 text-[13px] text-muted">Third-party apps that hold a KreativeSearch access token.</p>
          </div>
          <button type="button" onClick={() => void loadTelemetry()} className="btn-ghost shrink-0 !text-[12px]">
            Refresh
          </button>
        </div>

        {loadingTelemetry && !telemetry ? (
          <div className="space-y-3 p-5 sm:p-6">
            <div className="shimmer h-10 w-full rounded-md" />
            <div className="shimmer h-10 w-full rounded-md" />
          </div>
        ) : activeAuthorizations.length === 0 && revokedAuthorizations.length === 0 ? (
          <div className="px-5 py-8 text-center text-[13px] text-muted">
            No connected apps yet. Apps you authorize through{" "}
            <Link href="/oauth-studio" className="font-medium text-accent hover:underline underline-offset-2">
              KreativeSearch OAuth
            </Link>{" "}
            appear here.
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {[...activeAuthorizations, ...revokedAuthorizations].map((authorization) => {
              const active = !authorization.revoked_at;
              return (
                <li key={authorization.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-sm font-medium text-ink">{authorization.app_name}</span>
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted">
                        <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-emerald-600" : "bg-zinc-400"}`} />
                        {active ? "ACTIVE" : "REVOKED"}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-zinc-500">
                      <span>{authorization.client_id}</span>
                      <span className="text-zinc-300">/</span>
                      <span>scope: {authorization.scope}</span>
                      <span className="text-zinc-300">/</span>
                      <span>granted {formatDate(authorization.created_at)}</span>
                      {authorization.revoked_at && (
                        <>
                          <span className="text-zinc-300">/</span>
                          <span>revoked {formatDate(authorization.revoked_at)}</span>
                        </>
                      )}
                    </div>
                  </div>
                  {active && (
                    <button
                      type="button"
                      onClick={() => void revoke(authorization)}
                      disabled={revokingId === authorization.id}
                      className="btn-danger shrink-0 self-start !text-[12px] sm:self-center"
                    >
                      {revokingId === authorization.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                      ) : (
                        <Unlink className="h-4 w-4" strokeWidth={1.5} />
                      )}
                      Revoke Access
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </motion.section>
    </div>
  );
}

export default function AccountPage() {
  const { user, authReady } = useApp();

  if (!authReady) {
    return (
      <div className="mx-auto max-w-[400px] space-y-4 pt-6">
        <div className="shimmer h-6 w-6 rounded" />
        <div className="shimmer h-7 w-40 rounded-md" />
        <div className="shimmer h-72 w-full rounded-lg" />
      </div>
    );
  }

  return user ? <Dashboard /> : <AuthCard />;
}
