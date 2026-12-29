"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Activity,
  KeyRound,
  Link2,
  Loader2,
  LockKeyhole,
  LogOut,
  Search,
  ShieldCheck,
  Unlink,
  UserRound,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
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
    <div className="mx-auto max-w-md">
      <div className="mb-6 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          <UserRound className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-ink">Your KreativeSearch account</h1>
        <p className="mt-1.5 text-sm text-slate-500">
          Log in or create an account to sync settings, manage API keys, and review OAuth access.
        </p>
      </div>

      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card p-6">
        <div className="mb-5 grid grid-cols-2 rounded-xl border border-line bg-card p-1">
          {(["login", "signup"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setMode(item);
                setError(null);
              }}
              className={`relative rounded-lg py-2 text-sm font-semibold transition ${
                mode === item ? "text-accent" : "text-slate-500 hover:text-ink"
              }`}
            >
              {mode === item && (
                <motion.span
                  layoutId="account-auth-tab"
                  className="absolute inset-0 rounded-lg border border-indigo-100 bg-white shadow-sm"
                  transition={{ type: "spring", stiffness: 450, damping: 34 }}
                />
              )}
              <span className="relative">{item === "login" ? "Log In" : "Sign Up"}</span>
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
            <motion.p
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-600"
              role="alert"
            >
              {error}
            </motion.p>
          )}

          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "login" ? "Log In" : "Create Account"}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-slate-400">
          By continuing you agree to use KreativeSearch responsibly. Emails are verified automatically on signup.
        </p>
      </motion.div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  hint,
  index,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
  index: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05, duration: 0.3 }}
      className="stat-card"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">{label}</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-white text-accent">
          {icon}
        </span>
      </div>
      <div className="mt-3 text-3xl font-semibold tabular-nums tracking-tight text-ink">{value}</div>
      <div className="mt-1 text-xs text-slate-400">{hint}</div>
    </motion.div>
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
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink">Account</h1>
          <p className="mt-1.5 text-sm text-slate-500">Manage your profile, security, and connected apps.</p>
        </div>
        <button type="button" onClick={() => void signOut()} className="btn-secondary self-start">
          <LogOut className="h-4 w-4" />
          Log Out
        </button>
      </div>

      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-accent text-2xl font-bold text-white shadow-[0_10px_30px_-10px_rgba(79,70,229,0.7)]">
            {initial}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-xl font-semibold text-ink">{name || "KreativeSearch user"}</h2>
              <span className="chip">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Verified
              </span>
            </div>
            <p className="mt-0.5 truncate text-sm text-slate-500">{user.email}</p>
            <p className="mt-1 text-xs text-slate-400">
              Member since {formatDate(user.created_at)} · ID {user.id.slice(0, 8)}…
            </p>
          </div>
        </div>
      </motion.div>

      <div className="grid gap-4 lg:grid-cols-2">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="card p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <UserRound className="h-4 w-4 text-accent" /> Profile Display Name
          </h3>
          <p className="mt-1 text-xs text-slate-500">This name is shared with apps you authorize through KreativeSearch.</p>
          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
            <input
              className="input"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Your display name"
              maxLength={80}
            />
            <button type="button" onClick={() => void saveName()} disabled={savingName} className="btn-primary shrink-0">
              {savingName && <Loader2 className="h-4 w-4 animate-spin" />}
              Save name
            </button>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="card p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <LockKeyhole className="h-4 w-4 text-accent" /> Update Password
          </h3>
          <p className="mt-1 text-xs text-slate-500">Use at least 8 characters. You stay logged in after the change.</p>
          <div className="mt-4 space-y-2.5">
            <input
              type="password"
              className="input"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="New password"
              autoComplete="new-password"
            />
            <input
              type="password"
              className="input"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="Confirm new password"
              autoComplete="new-password"
            />
            {passwordError && <p className="text-xs font-medium text-red-600">{passwordError}</p>}
            <button type="button" onClick={() => void savePassword()} disabled={savingPassword} className="btn-secondary w-full">
              {savingPassword && <Loader2 className="h-4 w-4 animate-spin" />}
              Update password
            </button>
          </div>
        </motion.div>
      </div>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.08em] text-slate-500">
          Live account telemetry
        </h2>
        {loadingTelemetry && !telemetry ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="stat-card">
                <div className="shimmer h-3 w-24 rounded-full" />
                <div className="shimmer mt-4 h-8 w-16 rounded-lg" />
                <div className="shimmer mt-3 h-3 w-32 rounded-full" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              index={0}
              icon={<Search className="h-4 w-4" />}
              label="Total searches"
              value={String(telemetry?.total_searches ?? 0)}
              hint="Searches run while logged in"
            />
            <StatCard
              index={1}
              icon={<KeyRound className="h-4 w-4" />}
              label="Total API calls"
              value={String(telemetry?.total_api_calls ?? 0)}
              hint="Across all of your API keys"
            />
            <StatCard
              index={2}
              icon={<Activity className="h-4 w-4" />}
              label="Active OAuth apps"
              value={String(telemetry?.active_oauth_apps ?? 0)}
              hint="Apps registered in OAuth Studio"
            />
            <StatCard
              index={3}
              icon={<Link2 className="h-4 w-4" />}
              label="Connected apps"
              value={String(telemetry?.connected_authorizations ?? 0)}
              hint="Active OAuth authorizations"
            />
          </div>
        )}
      </section>

      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div>
            <h2 className="text-sm font-semibold text-ink">Connected OAuth authorizations</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Third-party apps that currently hold a KreativeSearch access token.
            </p>
          </div>
          <button type="button" onClick={() => void loadTelemetry()} className="btn-ghost !text-xs">
            Refresh
          </button>
        </div>

        {loadingTelemetry && !telemetry ? (
          <div className="space-y-3 p-6">
            <div className="shimmer h-12 w-full rounded-xl" />
            <div className="shimmer h-12 w-full rounded-xl" />
          </div>
        ) : activeAuthorizations.length === 0 && revokedAuthorizations.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No connected apps yet. Apps you authorize through{" "}
            <Link href="/oauth-studio" className="font-semibold text-accent hover:underline">
              KreativeSearch OAuth
            </Link>{" "}
            will appear here.
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {[...activeAuthorizations, ...revokedAuthorizations].map((authorization) => {
              const active = !authorization.revoked_at;
              return (
                <li key={authorization.id} className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{authorization.app_name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {active ? "Active" : "Revoked"}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                      <code className="rounded bg-card px-1.5 py-0.5 font-mono text-[11px] text-slate-500">
                        {authorization.client_id}
                      </code>
                      <span>·</span>
                      <span>Scope: {authorization.scope}</span>
                      <span>·</span>
                      <span>Granted {formatDate(authorization.created_at)}</span>
                      {authorization.revoked_at && (
                        <>
                          <span>·</span>
                          <span>Revoked {formatDate(authorization.revoked_at)}</span>
                        </>
                      )}
                    </div>
                  </div>
                  {active && (
                    <button
                      type="button"
                      onClick={() => void revoke(authorization)}
                      disabled={revokingId === authorization.id}
                      className="btn-danger shrink-0 self-start sm:self-center"
                    >
                      {revokingId === authorization.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Unlink className="h-4 w-4" />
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
      <div className="mx-auto max-w-md space-y-4 pt-10">
        <div className="shimmer mx-auto h-12 w-12 rounded-2xl" />
        <div className="shimmer mx-auto h-6 w-56 rounded-full" />
        <div className="shimmer h-72 w-full rounded-2xl" />
      </div>
    );
  }

  return user ? <Dashboard /> : <AuthCard />;
}
