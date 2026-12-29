export type OAuthWidgetMode = "login" | "signup" | "both";
export type OAuthTheme = "white" | "slate" | "indigo";
export type OAuthRadius = "rounded" | "pill" | "sharp";
export type OAuthSize = "compact" | "standard" | "large";
export type OAuthButtonKind = "login" | "signup";

export const THEME_CLASSES: Record<OAuthTheme, string> = {
  white:
    "border border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#C7D2FE] hover:bg-[#F8FAFC]",
  slate: "border border-transparent bg-[#F1F5F9] text-[#0F172A] hover:bg-[#E2E8F0]",
  indigo: "border border-transparent bg-[#4F46E5] text-white hover:bg-[#4338CA]",
};

export const THEME_LABELS: Record<OAuthTheme, string> = {
  white: "Pure White Outline",
  slate: "Soft Slate",
  indigo: "Electric Indigo",
};

export const RADIUS_CLASSES: Record<OAuthRadius, string> = {
  rounded: "rounded-xl",
  pill: "rounded-full",
  sharp: "rounded-md",
};

export const RADIUS_LABELS: Record<OAuthRadius, string> = {
  rounded: "Rounded",
  pill: "Pill",
  sharp: "Sharp",
};

export const SIZE_CLASSES: Record<OAuthSize, string> = {
  compact: "h-9 px-3.5 text-[13px]",
  standard: "h-11 px-5 text-sm",
  large: "h-[52px] px-6 text-[15px]",
};

export const SIZE_LABELS: Record<OAuthSize, string> = {
  compact: "Compact",
  standard: "Standard",
  large: "Large",
};

export const THEME_CSS: Record<
  OAuthTheme,
  { background: string; color: string; border: string; hoverBackground: string }
> = {
  white: {
    background: "#FFFFFF",
    color: "#0F172A",
    border: "1px solid #E2E8F0",
    hoverBackground: "#F8FAFC",
  },
  slate: {
    background: "#F1F5F9",
    color: "#0F172A",
    border: "1px solid transparent",
    hoverBackground: "#E2E8F0",
  },
  indigo: {
    background: "#4F46E5",
    color: "#FFFFFF",
    border: "1px solid transparent",
    hoverBackground: "#4338CA",
  },
};

export const RADIUS_CSS: Record<OAuthRadius, string> = {
  rounded: "12px",
  pill: "9999px",
  sharp: "6px",
};

export const SIZE_CSS: Record<OAuthSize, { height: string; padding: string; fontSize: string }> = {
  compact: { height: "36px", padding: "0 14px", fontSize: "13px" },
  standard: { height: "44px", padding: "0 20px", fontSize: "14px" },
  large: { height: "52px", padding: "0 24px", fontSize: "15px" },
};

export const MODE_LABELS: Record<OAuthWidgetMode, string> = {
  login: "Log In with KreativeSearch",
  signup: "Sign Up with KreativeSearch",
  both: "Side-by-Side Dual Buttons (Both)",
};

export function buttonLabel(kind: OAuthButtonKind): string {
  return kind === "login" ? "Log In with KreativeSearch" : "Sign Up with KreativeSearch";
}

export function kindsForMode(mode: OAuthWidgetMode): OAuthButtonKind[] {
  if (mode === "both") return ["login", "signup"];
  return [mode];
}

export interface AuthorizeUrlParams {
  baseUrl: string;
  clientId: string;
  redirectUri: string;
  kind: OAuthButtonKind;
  state?: string;
  scope?: string;
}

export function buildAuthorizeUrl({
  baseUrl,
  clientId,
  redirectUri,
  kind,
  state,
  scope = "openid email profile",
}: AuthorizeUrlParams): string {
  const url = new URL("/oauth/authorize", baseUrl.replace(/\/$/, ""));
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("mode", kind);
  url.searchParams.set("scope", scope);
  if (state) url.searchParams.set("state", state);
  return url.toString();
}

export interface WidgetCodeOptions {
  baseUrl: string;
  clientId: string;
  redirectUri: string;
  mode: OAuthWidgetMode;
  theme: OAuthTheme;
  radius: OAuthRadius;
  size: OAuthSize;
}

function cssFor(theme: OAuthTheme, radius: OAuthRadius, size: OAuthSize) {
  const t = THEME_CSS[theme];
  const r = RADIUS_CSS[radius];
  const s = SIZE_CSS[size];
  return { ...t, radius: r, ...s };
}

function jsString(value: string): string {
  return JSON.stringify(value);
}

export function buildHtmlSnippet(opts: WidgetCodeOptions): string {
  const css = cssFor(opts.theme, opts.radius, opts.size);
  const kinds = kindsForMode(opts.mode);
  const authorizeBase = `${opts.baseUrl.replace(/\/$/, "")}/oauth/authorize`;
  const buttons = kinds
    .map((kind) => {
      const label = buttonLabel(kind);
      return `  <button type="button" class="ks-btn" data-mode="${kind}" aria-label="${label}">
    <span class="ks-mark" aria-hidden="true">K</span>
    <span>${label}</span>
  </button>`;
    })
    .join("\n");

  return `<!-- KreativeSearch OAuth widget -->
<div class="ks-oauth" data-client-id="${opts.clientId}" data-redirect-uri="${opts.redirectUri}">
${buttons}
</div>

<style>
  .ks-oauth { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
  .ks-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 10px;
    height: ${css.height}; padding: ${css.padding}; font-size: ${css.fontSize};
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    font-weight: 600; line-height: 1; cursor: pointer;
    border-radius: ${css.radius}; background: ${css.background}; color: ${css.color};
    border: ${css.border}; transition: background .15s ease, transform .15s ease, border-color .15s ease;
  }
  .ks-btn:hover { background: ${css.hoverBackground}; border-color: #C7D2FE; }
  .ks-btn:active { transform: scale(0.97); }
  .ks-mark {
    display: inline-flex; align-items: center; justify-content: center;
    width: 22px; height: 22px; border-radius: 7px; font-size: 12px; font-weight: 800;
    background: ${opts.theme === "indigo" ? "#FFFFFF" : "#4F46E5"};
    color: ${opts.theme === "indigo" ? "#4F46E5" : "#FFFFFF"};
  }
</style>

<script>
  (function () {
    var AUTHORIZE_URL = ${jsString(authorizeBase)};
    var CLIENT_ID = ${jsString(opts.clientId)};
    var REDIRECT_URI = ${jsString(opts.redirectUri)};

    function randomState() {
      var bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, function (b) { return b.toString(16).padStart(2, "0"); }).join("");
    }

    document.querySelectorAll(".ks-oauth .ks-btn").forEach(function (button) {
      button.addEventListener("click", function () {
        var state = randomState();
        sessionStorage.setItem("ks_oauth_state", state);
        var url = new URL(AUTHORIZE_URL);
        url.searchParams.set("client_id", CLIENT_ID);
        url.searchParams.set("redirect_uri", REDIRECT_URI);
        url.searchParams.set("mode", button.dataset.mode);
        url.searchParams.set("scope", "openid email profile");
        url.searchParams.set("state", state);
        window.location.href = url.toString();
      });
    });
  })();
</script>`;
}

export function buildReactSnippet(opts: WidgetCodeOptions): string {
  const css = cssFor(opts.theme, opts.radius, opts.size);
  const kinds = kindsForMode(opts.mode);
  const authorizeBase = `${opts.baseUrl.replace(/\/$/, "")}/oauth/authorize`;
  const labels = kinds.map((kind) => `${kind}: ${JSON.stringify(buttonLabel(kind))}`).join(", ");

  return `"use client";

import { useState } from "react";

const AUTHORIZE_URL = ${jsString(authorizeBase)};
const CLIENT_ID = ${jsString(opts.clientId)};
const REDIRECT_URI = ${jsString(opts.redirectUri)};
const LABELS: Record<"login" | "signup", string> = { ${labels} };

function randomState() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export default function KreativeSearchAuthButtons() {
  const [hovered, setHovered] = useState<string | null>(null);
  const [pressed, setPressed] = useState<string | null>(null);
  const kinds: Array<"login" | "signup"> = [${kinds.map((k) => JSON.stringify(k)).join(", ")}];

  function startAuth(kind: "login" | "signup") {
    const state = randomState();
    window.sessionStorage.setItem("ks_oauth_state", state);
    const url = new URL(AUTHORIZE_URL);
    url.searchParams.set("client_id", CLIENT_ID);
    url.searchParams.set("redirect_uri", REDIRECT_URI);
    url.searchParams.set("mode", kind);
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("state", state);
    window.location.href = url.toString();
  }

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
      {kinds.map((kind) => (
        <button
          key={kind}
          type="button"
          onClick={() => startAuth(kind)}
          onMouseEnter={() => setHovered(kind)}
          onMouseLeave={() => setHovered(null)}
          onMouseDown={() => setPressed(kind)}
          onMouseUp={() => setPressed(null)}
          aria-label={LABELS[kind]}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            height: ${jsString(css.height)},
            padding: ${jsString(css.padding)},
            fontSize: ${jsString(css.fontSize)},
            fontWeight: 600,
            lineHeight: 1,
            cursor: "pointer",
            borderRadius: ${jsString(css.radius)},
            background: hovered === kind ? ${jsString(css.hoverBackground)} : ${jsString(css.background)},
            color: ${jsString(css.color)},
            border: hovered === kind ? "1px solid #C7D2FE" : ${jsString(css.border)},
            transform: pressed === kind ? "scale(0.97)" : "scale(1)",
            transition: "background .15s ease, transform .15s ease, border-color .15s ease",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 22,
              height: 22,
              borderRadius: 7,
              fontSize: 12,
              fontWeight: 800,
              background: ${jsString(opts.theme === "indigo" ? "#FFFFFF" : "#4F46E5")},
              color: ${jsString(opts.theme === "indigo" ? "#4F46E5" : "#FFFFFF")},
            }}
          >
            K
          </span>
          <span>{LABELS[kind]}</span>
        </button>
      ))}
    </div>
  );
}`;
}

export function buildCallbackSnippet(opts: WidgetCodeOptions): string {
  const tokenUrl = `${opts.baseUrl.replace(/\/$/, "")}/api/oauth/token`;
  const userInfoUrl = `${opts.baseUrl.replace(/\/$/, "")}/api/oauth/userinfo`;

  return `// app/api/auth/kreativesearch/callback/route.ts
// Exchanges the one-time code for a KreativeSearch access token, then loads the user profile.
import { NextRequest, NextResponse } from "next/server";

const TOKEN_URL = ${jsString(tokenUrl)};
const USERINFO_URL = ${jsString(userInfoUrl)};
const CLIENT_ID = ${jsString(opts.clientId)};
const CLIENT_SECRET = process.env.KREATIVESEARCH_CLIENT_SECRET!; // never expose this in the browser
const REDIRECT_URI = ${jsString(opts.redirectUri)};

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const expectedState = request.cookies.get("ks_oauth_state")?.value;
  const error = searchParams.get("error");

  if (error) {
    return NextResponse.redirect(new URL("/login?error=access_denied", request.url));
  }
  if (!code || !state || state !== expectedState) {
    return NextResponse.json({ error: "invalid_state" }, { status: 400 });
  }

  // 1. Exchange the single-use authorization code (valid for 5 minutes)
  const tokenResponse = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      code,
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      redirect_uri: REDIRECT_URI,
    }),
  });
  if (!tokenResponse.ok) {
    return NextResponse.json({ error: "token_exchange_failed" }, { status: 502 });
  }
  const token = (await tokenResponse.json()) as {
    access_token: string;
    token_type: string;
    expires_in: number;
    scope: string;
  };

  // 2. Load the signed-in user
  const userInfoResponse = await fetch(USERINFO_URL, {
    headers: { Authorization: \`Bearer \${token.access_token}\` },
  });
  if (!userInfoResponse.ok) {
    return NextResponse.json({ error: "userinfo_failed" }, { status: 502 });
  }
  const user = (await userInfoResponse.json()) as {
    sub: string;
    email: string;
    name: string;
    provider: "KreativeSearch";
  };

  // 3. Create your own session here. Example: store the user id in a signed cookie.
  const response = NextResponse.redirect(new URL("/dashboard", request.url));
  response.cookies.set("ks_user", user.sub, { httpOnly: true, sameSite: "lax", path: "/" });
  response.cookies.delete("ks_oauth_state");
  return response;
}

// Before redirecting to /oauth/authorize on your login page, set the state cookie:
// response.cookies.set("ks_oauth_state", state, { httpOnly: true, sameSite: "lax", path: "/" });`;
}
