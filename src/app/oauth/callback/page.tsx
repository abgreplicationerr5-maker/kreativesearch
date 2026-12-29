"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { getBrowserSupabase, hasBrowserSupabase } from "@/lib/supabase/browser";

const SECRET_STORAGE_PREFIX = "kreativesearch.oauth_secret.";
const TEST_STORAGE_KEY = "kreativesearch.oauth_last_test";

interface StoredTestContext {
  client_id?: string;
  redirect_uri?: string;
  state?: string;
  has_secret?: boolean;
}

interface TokenResponse {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface UserInfo {
  sub: string;
  email: string;
  name: string;
  provider: string;
}

function readTestContext(): StoredTestContext {
  try {
    const raw = window.sessionStorage.getItem(TEST_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredTestContext) : {};
  } catch {
    return {};
  }
}

function readSecret(clientId: string): string | null {
  try {
    return window.sessionStorage.getItem(`${SECRET_STORAGE_PREFIX}${clientId}`);
  } catch {
    return null;
  }
}

function postResult(payload: Record<string, unknown>) {
  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage({ type: "ks-oauth-result", ...payload }, window.location.origin);
    }
  } catch {
    // opener not reachable
  }
}

function CallbackInner() {
  const searchParams = useSearchParams();
  const startedRef = useRef(false);

  const code = searchParams.get("code") ?? "";
  const state = searchParams.get("state") ?? "";
  const oauthError = searchParams.get("error") ?? "";

  const [context, setContext] = useState<StoredTestContext>({});
  const [secretInput, setSecretInput] = useState("");
  const [stage, setStage] = useState<"idle" | "exchanging" | "userinfo" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<TokenResponse | null>(null);
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1500);
    } catch {
      // ignore
    }
  };

  const exchange = useCallback(
    async (clientSecret: string) => {
      if (!code) {
        setError("No authorization code was provided.");
        setStage("error");
        postResult({ ok: false, message: "missing code" });
        return;
      }
      const clientId = context.client_id ?? "";
      const redirectUri = context.redirect_uri ?? `${window.location.origin}/oauth/callback`;
      if (!clientId) {
        setError("The OAuth test context is missing. Start the test from OAuth Studio again.");
        setStage("error");
        postResult({ ok: false, message: "missing client context" });
        return;
      }
      if (context.state && state && context.state !== state) {
        setError("The state value does not match the original request. Start the test again.");
        setStage("error");
        postResult({ ok: false, message: "state mismatch" });
        return;
      }

      setError(null);
      setStage("exchanging");
      try {
        const tokenRes = await fetch("/api/oauth/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            grant_type: "authorization_code",
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
          }),
        });
        const tokenJson = (await tokenRes.json()) as TokenResponse;
        if (!tokenRes.ok || !tokenJson.access_token) {
          throw new Error(tokenJson.error_description ?? tokenJson.error ?? "Token exchange failed.");
        }
        setToken(tokenJson);
        setStage("userinfo");

        const infoRes = await fetch("/api/oauth/userinfo", {
          headers: { Authorization: `Bearer ${tokenJson.access_token}` },
          cache: "no-store",
        });
        const infoJson = (await infoRes.json()) as UserInfo & { error?: string; error_description?: string };
        if (!infoRes.ok || !infoJson.sub) {
          throw new Error(infoJson.error_description ?? infoJson.error ?? "UserInfo request failed.");
        }
        setUserInfo({
          sub: infoJson.sub,
          email: infoJson.email,
          name: infoJson.name,
          provider: infoJson.provider,
        });
        setStage("done");
        postResult({ ok: true, email: infoJson.email });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Token exchange failed.";
        setError(message);
        setStage("error");
        postResult({ ok: false, message });
      }
    },
    [code, context, state]
  );

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const stored = readTestContext();
    setContext(stored);

    if (oauthError) {
      const message = oauthError === "access_denied" ? "The user cancelled the authorization." : `Authorization error: ${oauthError}`;
      setError(message);
      setStage("error");
      postResult({ ok: false, message });
      return;
    }

    const autoSecret = stored.client_id ? readSecret(stored.client_id) : null;

    if (autoSecret && stored.client_id) {
      void exchange(autoSecret);
      return;
    }

    // If the user is already logged in, we can read the secret from sessionStorage only.
    // Otherwise show the manual secret entry form.
    if (hasBrowserSupabase()) {
      getBrowserSupabase()
        .auth.getSession()
        .then(({ data }) => {
          const clientId = stored.client_id;
          if (!clientId) return;
          const secret = readSecret(clientId);
          if (secret) void exchange(secret);
        })
        .catch(() => undefined);
    }
  }, [exchange, oauthError]);

  const idToken = token?.access_token ?? "";

  return (
    <div className="flex min-h-[78vh] items-center justify-center py-4">
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="card w-full max-w-lg overflow-hidden shadow-pop"
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-sm font-extrabold text-white">K</span>
            <span className="text-sm font-semibold text-ink">OAuth Callback</span>
          </div>
          <span className="chip">
            <ShieldCheck className="h-3.5 w-3.5 text-accent" /> Authorization Code
          </span>
        </div>

        <div className="space-y-4 px-6 py-6">
          {oauthError || (stage === "error" && error) ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-700">
                <AlertCircle className="h-4 w-4" /> {stage === "idle" ? "Authorization cancelled" : "OAuth test failed"}
              </div>
              <p className="mt-1.5 text-sm text-red-600">{error}</p>
            </div>
          ) : null}

          {!code && !oauthError && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-700">
              No authorization code in the URL. Start the flow from{" "}
              <Link href="/oauth-studio" className="font-semibold underline">
                OAuth Studio
              </Link>{" "}
              or your own app.
            </div>
          )}

          {code && stage === "idle" && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!secretInput.trim()) return;
                void exchange(secretInput.trim());
              }}
              className="space-y-3"
            >
              <div className="rounded-2xl border border-line bg-card p-4 text-xs leading-relaxed text-slate-500">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
                  <KeyRound className="h-4 w-4 text-accent" /> Complete the token exchange
                </div>
                This page received <code className="font-mono text-slate-600">?code=…</code>.
                {context.client_id ? (
                  <>
                    {" "}
                    The client secret for <code className="font-mono text-slate-600">{context.client_id}</code> is not in
                    this browser session (it is only kept when you register or test from OAuth Studio). Paste the{" "}
                    <code className="font-mono text-slate-600">ks_secret_…</code> value to finish the test.
                  </>
                ) : (
                  <>
                    {" "}
                    No test context was found in this browser tab. In your own app, send this code to{" "}
                    <code className="font-mono text-slate-600">POST /api/oauth/token</code> from your backend.
                  </>
                )}
              </div>

              {context.client_id ? (
                <>
                  <div>
                    <label className="label" htmlFor="cb-secret">
                      Client secret
                    </label>
                    <input
                      id="cb-secret"
                      type="password"
                      className="input font-mono text-xs"
                      value={secretInput}
                      onChange={(event) => setSecretInput(event.target.value)}
                      placeholder="ks_secret_..."
                      autoComplete="off"
                    />
                  </div>
                  <button type="submit" disabled={!secretInput.trim()} className="btn-primary w-full">
                    <KeyRound className="h-4 w-4" /> Exchange code for token
                  </button>
                </>
              ) : (
                <div className="flex gap-2">
                  <button type="button" onClick={() => void copy(code, "code")} className="btn-secondary flex-1">
                    <Copy className="h-3.5 w-3.5" /> {copied === "code" ? "Copied" : "Copy code"}
                  </button>
                  <Link href="/oauth-studio" className="btn-primary flex-1">
                    Open OAuth Studio
                  </Link>
                </div>
              )}
            </form>
          )}

          <AnimatePresence>
            {(stage === "exchanging" || stage === "userinfo") && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="space-y-3 rounded-2xl border border-line bg-card p-5"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Loader2 className="h-4 w-4 animate-spin text-accent" />
                  {stage === "exchanging" ? "Exchanging code for a signed JWT…" : "Loading userinfo…"}
                </div>
                <div className="shimmer h-3 w-2/3 rounded-full" />
                <div className="shimmer h-3 w-1/2 rounded-full" />
              </motion.div>
            )}
          </AnimatePresence>

          {stage === "done" && token && userInfo && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
              <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4" /> OAuth flow complete — {userInfo.email}
              </div>

              <div className="rounded-2xl border border-line bg-card p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">UserInfo</div>
                <dl className="mt-2 space-y-1.5 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">sub</dt>
                    <dd className="truncate font-mono text-xs font-semibold text-ink">{userInfo.sub}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">email</dt>
                    <dd className="truncate font-semibold text-ink">{userInfo.email}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">name</dt>
                    <dd className="truncate font-semibold text-ink">{userInfo.name}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">provider</dt>
                    <dd className="font-semibold text-accent">{userInfo.provider}</dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-2xl border border-line bg-card p-4">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">Access token (JWT)</div>
                  <button
                    type="button"
                    onClick={() => void copy(idToken, "token")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-accent"
                  >
                    {copied === "token" ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied === "token" ? "Copied" : "Copy"}
                  </button>
                </div>
                <code className="mt-2 block max-h-24 overflow-auto break-all rounded-xl bg-white px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-600">
                  {idToken}
                </code>
                <div className="mt-2 text-[11px] text-slate-400">
                  token_type: <span className="font-mono">{token.token_type ?? "Bearer"}</span> · expires_in:{" "}
                  <span className="font-mono">{token.expires_in ?? 3600}s</span> · scope:{" "}
                  <span className="font-mono">{token.scope ?? "openid email profile"}</span>
                </div>
              </div>

              <div className="flex gap-2">
                <button type="button" onClick={() => window.close()} className="btn-secondary flex-1">
                  Close window
                </button>
                <Link href="/oauth-studio" className="btn-primary flex-1">
                  Back to OAuth Studio
                </Link>
              </div>
            </motion.div>
          )}

          {(stage === "error" || oauthError) && (
            <div className="flex gap-2">
              <button type="button" onClick={() => window.close()} className="btn-secondary flex-1">
                Close window
              </button>
              <Link href="/oauth-studio" className="btn-primary flex-1">
                Back to OAuth Studio
              </Link>
            </div>
          )}

          {(!code || stage === "idle" || stage === "done") && (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <ArrowLeft className="h-3 w-3" />
              Your own app should exchange the code on its backend and never expose the client secret in the browser.
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}

export default function OAuthCallbackPage() {
  return (
    <Suspense fallback={null}>
      <CallbackInner />
    </Suspense>
  );
}
