"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, CheckCircle2, ChevronLeft, Loader2, Lock, ShieldCheck } from "lucide-react";
import { getBrowserSupabase, hasBrowserSupabase } from "@/lib/supabase/browser";

type Mode = "login" | "signup";

interface ClientInfo {
  app_name: string;
  client_id: string;
  redirect_uris: string[];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function KMark({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <span
      className={`flex items-center justify-center bg-accent font-extrabold text-white shadow-[0_6px_18px_-6px_rgba(79,70,229,0.7)] ${
        size === "md" ? "h-9 w-9 rounded-xl text-lg" : "h-7 w-7 rounded-lg text-sm"
      }`}
    >
      K
    </span>
  );
}

function AuthorizeScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startedRef = useRef(false);

  const clientId = (searchParams.get("client_id") ?? "").trim();
  const redirectUriParam = (searchParams.get("redirect_uri") ?? "").trim();
  const state = searchParams.get("state") ?? "";
  const initialMode: Mode = searchParams.get("mode") === "signup" ? "signup" : "login";

  const [clientInfo, setClientInfo] = useState<ClientInfo | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [validating, setValidating] = useState(true);

  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);

  const [existingEmail, setExistingEmail] = useState<string | null>(null);
  const [showFormForExisting, setShowFormForExisting] = useState(false);

  const normalizedRedirect = useMemo(() => redirectUriParam.replace(/\/$/, ""), [redirectUriParam]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    (async () => {
      if (!clientId) {
        setRequestError("The authorization request is missing client_id.");
        setValidating(false);
        return;
      }
      if (!redirectUriParam) {
        setRequestError("The authorization request is missing redirect_uri.");
        setValidating(false);
        return;
      }
      try {
        const res = await fetch(`/api/oauth/client?client_id=${encodeURIComponent(clientId)}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          setRequestError("This application is not registered with KreativeSearch.");
          setValidating(false);
          return;
        }
        const info = (await res.json()) as ClientInfo;
        const allowed = Array.isArray(info.redirect_uris) ? info.redirect_uris : [];
        if (!allowed.includes(redirectUriParam) && !allowed.includes(normalizedRedirect)) {
          setRequestError("The redirect_uri is not registered for this application.");
          setValidating(false);
          return;
        }
        setClientInfo(info);
        setValidating(false);
      } catch {
        setRequestError("Could not verify the application. Please try again.");
        setValidating(false);
      }
    })();

    if (hasBrowserSupabase()) {
      getBrowserSupabase()
        .auth.getSession()
        .then(({ data }) => {
          const emailValue = data.session?.user?.email;
          if (emailValue) setExistingEmail(emailValue);
        })
        .catch(() => undefined);
    }
  }, [clientId, redirectUriParam, normalizedRedirect]);

  const completeAuthorization = useCallback(
    async (accessToken: string) => {
      const res = await fetch("/api/oauth/authorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          access_token: accessToken,
          client_id: clientId,
          redirect_uri: redirectUriParam,
          state,
        }),
      });
      const json = (await res.json()) as { redirect_url?: string; error?: { message?: string } };
      if (!res.ok || !json.redirect_url) {
        throw new Error(json.error?.message ?? "Could not complete authorization.");
      }
      setRedirecting(true);
      window.location.href = json.redirect_url;
    },
    [clientId, redirectUriParam, state]
  );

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
    if (!hasBrowserSupabase()) {
      setError("Supabase Auth is not configured.");
      return;
    }

    setBusy(true);
    try {
      const supabase = getBrowserSupabase();
      if (mode === "signup") {
        const signupRes = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: cleanEmail, password, full_name: fullName.trim() }),
        });
        const signupJson = (await signupRes.json()) as { error?: { code?: string; message?: string } };
        if (!signupRes.ok) {
          setError(signupJson.error?.message ?? "Could not create the account.");
          return;
        }
      }

      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (signInError || !data.session) {
        setError(signInError?.message ?? "Could not log in.");
        return;
      }
      await completeAuthorization(data.session.access_token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const continueAsExisting = async () => {
    setError(null);
    setBusy(true);
    try {
      if (!hasBrowserSupabase()) throw new Error("Supabase Auth is not configured.");
      const { data } = await getBrowserSupabase().auth.getSession();
      if (!data.session) {
        setExistingEmail(null);
        setShowFormForExisting(true);
        return;
      }
      await completeAuthorization(data.session.access_token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not continue. Please log in again.");
      setShowFormForExisting(true);
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    if (clientInfo && redirectUriParam) {
      try {
        const url = new URL(redirectUriParam);
        url.searchParams.set("error", "access_denied");
        if (state) url.searchParams.set("state", state);
        window.location.href = url.toString();
        return;
      } catch {
        // fall through to home
      }
    }
    router.push("/");
  };

  if (validating) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <div className="card flex items-center gap-3 px-6 py-5 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Checking the authorization request…
        </div>
      </div>
    );
  }

  if (requestError || !clientInfo) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card w-full max-w-md p-8 text-center shadow-pop">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-500">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-semibold text-ink">Authorization request error</h1>
          <p className="mt-2 text-sm text-slate-500">{requestError}</p>
          <button type="button" onClick={() => router.push("/")} className="btn-secondary mt-6">
            <ChevronLeft className="h-4 w-4" /> Back to KreativeSearch
          </button>
        </motion.div>
      </div>
    );
  }

  const appInitial = clientInfo.app_name.charAt(0).toUpperCase() || "A";
  const showExisting = mode === "login" && existingEmail && !showFormForExisting;
  const redirectHost = (() => {
    try {
      return new URL(redirectUriParam).host;
    } catch {
      return redirectUriParam;
    }
  })();

  return (
    <div className="relative flex min-h-[78vh] items-center justify-center py-4">
      <div className="pointer-events-none absolute inset-0 hero-glow" aria-hidden="true" />
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="card relative w-full max-w-md overflow-hidden shadow-pop"
      >
        <div className="border-b border-line px-6 py-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <KMark />
              <span className="text-base font-semibold tracking-tight text-ink">
                Kreative<span className="text-accent">Search</span>
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
              <Lock className="h-3 w-3" /> OAuth 2.0
            </span>
          </div>
        </div>

        <div className="px-6 pb-6 pt-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-line bg-card text-lg font-bold text-accent">
              {appInitial}
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-semibold leading-tight text-ink">{clientInfo.app_name}</h1>
              <p className="mt-0.5 text-xs text-slate-500">wants to access your KreativeSearch account</p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 rounded-xl border border-line bg-card p-1">
            {(["login", "signup"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setMode(item);
                  setError(null);
                  setShowFormForExisting(false);
                }}
                className={`relative rounded-lg py-2 text-sm font-semibold transition ${
                  mode === item ? "text-accent" : "text-slate-500 hover:text-ink"
                }`}
              >
                {mode === item && (
                  <motion.span
                    layoutId="oauth-authorize-tab"
                    className="absolute inset-0 rounded-lg border border-indigo-100 bg-white shadow-sm"
                    transition={{ type: "spring", stiffness: 450, damping: 34 }}
                  />
                )}
                <span className="relative">{item === "login" ? "Log In" : "Sign Up"}</span>
              </button>
            ))}
          </div>

          <p className="mt-4 text-center text-sm text-slate-500">
            {mode === "login" ? (
              <>
                <span className="font-semibold text-ink">Log In with KreativeSearch</span> to continue to{" "}
                {clientInfo.app_name}.
              </>
            ) : (
              <>
                <span className="font-semibold text-ink">Sign Up with KreativeSearch</span> to continue to{" "}
                {clientInfo.app_name}.
              </>
            )}
          </p>

          <AnimatePresence mode="wait">
            {showExisting ? (
              <motion.div
                key="existing"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="mt-5 space-y-3"
              >
                <div className="rounded-xl border border-line bg-card p-4">
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">Signed in as</div>
                  <div className="mt-1 truncate text-sm font-semibold text-ink">{existingEmail}</div>
                </div>
                {error && (
                  <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-600">{error}</p>
                )}
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => void continueAsExisting()}
                  disabled={busy || redirecting}
                  className="btn-primary w-full"
                >
                  {busy || redirecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <KMark size="sm" />}
                  Continue as {existingEmail}
                </motion.button>
                <button
                  type="button"
                  onClick={() => {
                    setShowFormForExisting(true);
                    setError(null);
                  }}
                  className="w-full text-center text-xs font-semibold text-accent hover:underline"
                >
                  Not you? Log in with another account
                </button>
              </motion.div>
            ) : (
              <motion.form
                key="form"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                onSubmit={submit}
                className="mt-5 space-y-3.5"
              >
                {mode === "signup" && (
                  <div>
                    <label className="label" htmlFor="oauth-name">
                      Full name
                    </label>
                    <input
                      id="oauth-name"
                      className="input"
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      placeholder="Ada Lovelace"
                      autoComplete="name"
                    />
                  </div>
                )}
                <div>
                  <label className="label" htmlFor="oauth-email">
                    Email
                  </label>
                  <input
                    id="oauth-email"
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
                  <label className="label" htmlFor="oauth-password">
                    Password
                  </label>
                  <input
                    id="oauth-password"
                    type="password"
                    className="input"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="At least 8 characters"
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    required
                  />
                </div>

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

                <motion.button
                  type="submit"
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  disabled={busy || redirecting}
                  className="btn-primary w-full"
                >
                  {busy || redirecting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <span className="flex h-5 w-5 items-center justify-center rounded-md bg-white text-[11px] font-extrabold text-accent">
                      K
                    </span>
                  )}
                  {redirecting
                    ? "Redirecting…"
                    : mode === "login"
                    ? "Log In with KreativeSearch"
                    : "Sign Up with KreativeSearch"}
                </motion.button>

                {existingEmail && mode === "login" && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowFormForExisting(false);
                      setError(null);
                    }}
                    className="w-full text-center text-xs font-semibold text-accent hover:underline"
                  >
                    Use {existingEmail} instead
                  </button>
                )}
              </motion.form>
            )}
          </AnimatePresence>

          <div className="mt-5 rounded-xl border border-line bg-card px-3.5 py-3 text-xs leading-relaxed text-slate-500">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>
                This shares your <span className="font-semibold text-ink">name</span> and{" "}
                <span className="font-semibold text-ink">email address</span> with {clientInfo.app_name}. You will
                return to <span className="font-semibold text-ink">{redirectHost}</span>.
              </span>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between text-xs">
            <button type="button" onClick={cancel} className="font-semibold text-slate-500 transition hover:text-ink">
              Cancel
            </button>
            <span className="inline-flex items-center gap-1 text-slate-400">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Secure authorization code flow
            </span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

export default function OAuthAuthorizePage() {
  return (
    <Suspense fallback={null}>
      <AuthorizeScreen />
    </Suspense>
  );
}
