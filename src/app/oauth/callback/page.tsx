"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { AlertCircle, KeyRound, Loader2 } from "lucide-react";
import { BrandMark } from "@/components/Logo";

const SECRET_STORAGE_PREFIX = "kreativesearch.oauth_secret.";
const TEST_STORAGE_KEY = "kreativesearch.oauth_last_test";

interface TestContext {
  client_id: string;
  redirect_uri: string;
  state: string;
}

interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope: string;
  provider?: string;
}

interface UserInfo {
  sub: string;
  email: string;
  name: string;
  provider: string;
}

type Status = "working" | "done" | "manual" | "error";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function CallbackScreen() {
  const searchParams = useSearchParams();
  const startedRef = useRef(false);

  const code = searchParams.get("code") ?? "";
  const state = searchParams.get("state") ?? "";
  const oauthError = searchParams.get("error");
  const oauthErrorDescription = searchParams.get("error_description");

  const [status, setStatus] = useState<Status>("working");
  const [message, setMessage] = useState("Checking the authorization response…");
  const [token, setToken] = useState<TokenResponse | null>(null);
  const [profile, setProfile] = useState<UserInfo | null>(null);
  const [manualClientId, setManualClientId] = useState("");
  const [manualSecret, setManualSecret] = useState("");
  const [manualRedirect, setManualRedirect] = useState("");
  const [manualBusy, setManualBusy] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [hasOpener, setHasOpener] = useState(false);

  const notifyOpener = useCallback((payload: Record<string, unknown>) => {
    try {
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage({ type: "ks-oauth-result", ...payload }, window.location.origin);
      }
    } catch {
      // cross-origin opener: ignore
    }
  }, []);

  const exchange = useCallback(
    async (input: { code: string; clientId: string; clientSecret: string; redirectUri: string }) => {
      const tokenRes = await fetch("/api/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grant_type: "authorization_code",
          code: input.code,
          client_id: input.clientId,
          client_secret: input.clientSecret,
          redirect_uri: input.redirectUri,
        }),
      });
      const tokenJson = (await tokenRes.json()) as TokenResponse & {
        error?: string;
        error_description?: string;
      };
      if (!tokenRes.ok || !tokenJson.access_token) {
        throw new Error(tokenJson.error_description || tokenJson.error || "Token exchange failed.");
      }

      const infoRes = await fetch("/api/oauth/userinfo", {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        cache: "no-store",
      });
      const infoJson = (await infoRes.json()) as UserInfo & { error_description?: string; error?: string };
      if (!infoRes.ok || !infoJson.sub) {
        throw new Error(infoJson.error_description || infoJson.error || "UserInfo request failed.");
      }

      setToken({
        access_token: tokenJson.access_token,
        token_type: tokenJson.token_type,
        expires_in: tokenJson.expires_in,
        scope: tokenJson.scope,
        provider: tokenJson.provider,
      });
      setProfile(infoJson);
    },
    []
  );

  useEffect(() => {
    try {
      setHasOpener(Boolean(window.opener && !window.opener.closed));
    } catch {
      setHasOpener(false);
    }
  }, []);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    (async () => {
      if (oauthError) {
        const text = oauthErrorDescription || `The authorization was not completed (${oauthError}).`;
        setStatus("error");
        setMessage(text);
        notifyOpener({ ok: false, message: text });
        return;
      }
      if (!code) {
        const text = "No authorization code was returned.";
        setStatus("error");
        setMessage(text);
        notifyOpener({ ok: false, message: text });
        return;
      }

      let context: TestContext | null = null;
      try {
        const raw = window.sessionStorage.getItem(TEST_STORAGE_KEY);
        if (raw) context = JSON.parse(raw) as TestContext;
      } catch {
        context = null;
      }

      if (context?.state && state && context.state !== state) {
        const text = "The state parameter does not match. The authorization response was rejected.";
        setStatus("error");
        setMessage(text);
        notifyOpener({ ok: false, message: text });
        return;
      }

      const ctxClientId = context?.client_id ?? "";
      let secret = "";
      try {
        if (ctxClientId) {
          secret = window.sessionStorage.getItem(`${SECRET_STORAGE_PREFIX}${ctxClientId}`) ?? "";
        }
      } catch {
        secret = "";
      }
      const redirect = context?.redirect_uri ?? `${window.location.origin}/oauth/callback`;

      setManualClientId(ctxClientId);
      setManualRedirect(redirect);

      if (ctxClientId && secret) {
        setStatus("working");
        setMessage("Exchanging the authorization code for an access token…");
        try {
          await exchange({ code, clientId: ctxClientId, clientSecret: secret, redirectUri: redirect });
          setStatus("done");
          notifyOpener({ ok: true });
        } catch (err) {
          const text = err instanceof Error ? err.message : "Token exchange failed.";
          setManualError(text);
          setStatus("manual");
          notifyOpener({ ok: false, message: text });
        }
      } else {
        setStatus("manual");
        setMessage("Enter the client secret to finish the token exchange.");
      }
    })();
  }, [code, state, oauthError, oauthErrorDescription, exchange, notifyOpener]);

  const submitManual = async (event: React.FormEvent) => {
    event.preventDefault();
    setManualError(null);
    if (!manualClientId.trim() || !manualSecret.trim()) {
      setManualError("client_id and client_secret are required.");
      return;
    }
    setManualBusy(true);
    try {
      await exchange({
        code,
        clientId: manualClientId.trim(),
        clientSecret: manualSecret.trim(),
        redirectUri: manualRedirect.trim(),
      });
      setStatus("done");
      setManualSecret("");
      notifyOpener({ ok: true });
    } catch (err) {
      const text = err instanceof Error ? err.message : "Token exchange failed.";
      setManualError(text);
      notifyOpener({ ok: false, message: text });
    } finally {
      setManualBusy(false);
    }
  };

  const labelClass = "text-[11px] font-medium uppercase tracking-[0.08em] text-muted";

  return (
    <div className="flex min-h-[78vh] items-center justify-center py-4">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-lg overflow-hidden rounded-xl border border-line bg-white shadow-pop"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <BrandMark className="h-5 w-5 text-ink" />
            <span className="text-[15px] font-semibold leading-none tracking-tightest text-ink">
              KreativeSearch <span className="font-normal text-muted">/ OAuth callback</span>
            </span>
          </div>
          <span className="font-mono text-[11px] text-muted">Authorization Code</span>
        </div>

        <div className="space-y-4 px-6 py-6">
          {status === "working" && (
            <div className="flex flex-col items-center gap-2.5 py-8 text-center">
              <Loader2 className="h-5 w-5 animate-spin text-muted" strokeWidth={1.5} />
              <p className="text-[13px] text-muted">{message}</p>
            </div>
          )}

          {status === "error" && (
            <div className="flex flex-col items-center gap-2 py-6 text-center">
              <AlertCircle className="h-5 w-5 text-red-600" strokeWidth={1.5} />
              <h1 className="text-base font-semibold text-ink">Authorization failed</h1>
              <p className="max-w-sm text-[13px] leading-relaxed text-muted">{message}</p>
              <button type="button" onClick={() => window.close()} className="btn-secondary mt-3">
                Close window
              </button>
            </div>
          )}

          {status === "manual" && (
            <>
              <div className="rounded-lg border border-line bg-paper p-3.5">
                <div className={labelClass}>Authorization code received</div>
                <div className="mt-2 flex items-start gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-lg border border-line bg-white px-3 py-2 font-mono text-[11px] text-ink">
                    {code}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyText(code);
                      if (ok) {
                        setCopiedCode(true);
                        window.setTimeout(() => setCopiedCode(false), 1600);
                      }
                    }}
                    className="btn-secondary shrink-0 !px-2.5 !py-1.5 !text-xs"
                  >
                    {copiedCode ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="mt-2 text-[12px] text-muted">{message}</p>
              </div>

              <form onSubmit={submitManual} className="space-y-3">
                <div>
                  <label className="label" htmlFor="cb-client-id">
                    client_id
                  </label>
                  <input
                    id="cb-client-id"
                    className="input font-mono text-xs"
                    value={manualClientId}
                    onChange={(event) => setManualClientId(event.target.value)}
                    placeholder="ks_client_..."
                    autoComplete="off"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="cb-client-secret">
                    client_secret
                  </label>
                  <input
                    id="cb-client-secret"
                    type="password"
                    className="input font-mono text-xs"
                    value={manualSecret}
                    onChange={(event) => setManualSecret(event.target.value)}
                    placeholder="ks_secret_..."
                    autoComplete="off"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="cb-redirect">
                    redirect_uri
                  </label>
                  <input
                    id="cb-redirect"
                    className="input font-mono text-xs"
                    value={manualRedirect}
                    onChange={(event) => setManualRedirect(event.target.value)}
                    autoComplete="off"
                  />
                </div>
                {manualError && <p className="text-[13px] text-red-600">{manualError}</p>}
                <button type="submit" disabled={manualBusy} className="btn-primary w-full">
                  {manualBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <KeyRound className="h-4 w-4" strokeWidth={1.5} />
                  )}
                  Exchange code for token
                </button>
              </form>
            </>
          )}

          {status === "done" && token && profile && (
            <>
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                <h1 className="text-base font-semibold text-ink">Log In with KreativeSearch complete</h1>
              </div>
              <p className="-mt-2 text-[13px] text-muted">
                The code was exchanged and the access token works.
              </p>

              <dl className="divide-y divide-line border-y border-line">
                <div className="flex items-baseline justify-between gap-4 py-2.5">
                  <dt className={labelClass}>Name</dt>
                  <dd className="truncate text-sm font-medium text-ink">{profile.name}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4 py-2.5">
                  <dt className={labelClass}>Email</dt>
                  <dd className="truncate text-sm font-medium text-ink">{profile.email}</dd>
                </div>
              </dl>

              <div>
                <div className={`mb-1.5 ${labelClass}`}>userinfo response</div>
                <pre className="code-block max-h-48 overflow-auto">{JSON.stringify(profile, null, 2)}</pre>
              </div>
              <div>
                <div className={`mb-1.5 ${labelClass}`}>token response</div>
                <pre className="code-block max-h-56 overflow-auto">
                  {JSON.stringify(
                    {
                      ...token,
                      access_token: `${token.access_token.slice(0, 24)}…${token.access_token.slice(-12)}`,
                    },
                    null,
                    2
                  )}
                </pre>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyText(JSON.stringify({ token, profile }, null, 2));
                    if (ok) {
                      setCopiedToken(true);
                      window.setTimeout(() => setCopiedToken(false), 1600);
                    }
                  }}
                  className="btn-secondary w-full sm:w-auto"
                >
                  {copiedToken ? "Copied full response" : "Copy token + userinfo"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (hasOpener) window.close();
                    else window.location.href = "/account";
                  }}
                  className="btn-primary w-full"
                >
                  {hasOpener ? "Close this window" : "Go to my account"}
                </button>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}

export default function OAuthCallbackPage() {
  return (
    <Suspense fallback={null}>
      <CallbackScreen />
    </Suspense>
  );
}
