"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, ChevronLeft, Loader2, Lock, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/Logo";
import { getBrowserSupabase, hasBrowserSupabase } from "@/lib/supabase/browser";

type Mode = "login" | "signup";

interface ClientInfo {
  app_name: string;
  client_id: string;
  redirect_uris: string[];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
        <div className="flex items-center gap-2.5 text-[13px] text-muted">
          <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
          Checking the authorization request…
        </div>
      </div>
    );
  }

  if (requestError || !clientInfo) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
          className="w-full max-w-[400px] rounded-xl border border-line bg-white p-8 text-center"
        >
          <AlertCircle className="mx-auto h-5 w-5 text-red-600" strokeWidth={1.5} />
          <h1 className="mt-3 text-base font-semibold text-ink">Authorization request error</h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{requestError}</p>
          <button type="button" onClick={() => router.push("/")} className="btn-secondary mt-6">
            <ChevronLeft className="h-4 w-4" strokeWidth={1.5} /> Back to KreativeSearch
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
    <div className="flex min-h-[78vh] items-center justify-center py-4">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-[420px] overflow-hidden rounded-xl border border-line bg-white shadow-pop"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <BrandMark className="h-5 w-5 text-ink" />
            <span className="text-[15px] font-semibold leading-none tracking-tightest text-ink">KreativeSearch</span>
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted">
            <Lock className="h-3 w-3" strokeWidth={1.5} /> OAuth 2.0
          </span>
        </div>

        <div className="px-6 pb-6 pt-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-paper font-mono text-sm font-medium text-ink">
              {appInitial}
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold leading-tight text-ink">{clientInfo.app_name}</h1>
              <p className="mt-0.5 text-[13px] text-muted">wants to access your KreativeSearch account</p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 border-b border-line">
            {(["login", "signup"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setMode(item);
                  setError(null);
                  setShowFormForExisting(false);
                }}
                className={`relative pb-2.5 text-[13px] font-medium transition-colors ${
                  mode === item ? "text-ink" : "text-muted hover:text-ink"
                }`}
              >
                {item === "login" ? "Log In" : "Sign Up"}
                {mode === item && (
                  <motion.span
                    layoutId="oauth-authorize-tab"
                    className="absolute inset-x-0 -bottom-px h-px bg-ink"
                    transition={{ type: "spring", stiffness: 520, damping: 40 }}
                  />
                )}
              </button>
            ))}
          </div>

          <p className="mt-4 text-[13px] text-muted">
            {mode === "login" ? (
              <>
                <span className="font-medium text-ink">Log In with KreativeSearch</span> to continue to {clientInfo.app_name}.
              </>
            ) : (
              <>
                <span className="font-medium text-ink">Sign Up with KreativeSearch</span> to continue to {clientInfo.app_name}.
              </>
            )}
          </p>

          <AnimatePresence mode="wait">
            {showExisting ? (
              <motion.div
                key="existing"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                className="mt-4 space-y-3"
              >
                <div className="rounded-lg border border-line bg-paper px-3.5 py-3">
                  <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">Signed in as</div>
                  <div className="mt-0.5 truncate text-sm font-medium text-ink">{existingEmail}</div>
                </div>
                {error && (
                  <p className="text-[13px] text-red-600" role="alert">
                    {error}
                  </p>
                )}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.99 }}
                  onClick={() => void continueAsExisting()}
                  disabled={busy || redirecting}
                  className="btn-primary w-full"
                >
                  {busy || redirecting ? (
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <BrandMark className="h-4 w-4 text-white" />
                  )}
                  Continue as {existingEmail}
                </motion.button>
                <button
                  type="button"
                  onClick={() => {
                    setShowFormForExisting(true);
                    setError(null);
                  }}
                  className="w-full text-center text-[12px] font-medium text-accent hover:underline"
                >
                  Not you? Log in with another account
                </button>
              </motion.div>
            ) : (
              <motion.form
                key="form"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                onSubmit={submit}
                className="mt-4 space-y-3.5"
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
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="text-[13px] text-red-600"
                    role="alert"
                  >
                    {error}
                  </motion.p>
                )}

                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.99 }}
                  disabled={busy || redirecting}
                  className="btn-primary w-full"
                >
                  {busy || redirecting ? (
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <BrandMark className="h-4 w-4 text-white" />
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
                    className="w-full text-center text-[12px] font-medium text-accent hover:underline"
                  >
                    Use {existingEmail} instead
                  </button>
                )}
              </motion.form>
            )}
          </AnimatePresence>

          <div className="mt-5 rounded-lg border border-line bg-paper px-3.5 py-3 text-[12px] leading-relaxed text-muted">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.5} />
              <span>
                This shares your <span className="font-medium text-ink">name</span> and{" "}
                <span className="font-medium text-ink">email address</span> with {clientInfo.app_name}. You will
                return to <span className="font-medium text-ink">{redirectHost}</span>.
              </span>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between">
            <button
              type="button"
              onClick={cancel}
              className="text-[12px] font-medium text-muted transition-colors hover:text-ink"
            >
              Cancel
            </button>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Authorization code flow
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
