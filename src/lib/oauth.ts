import { SignJWT, jwtVerify } from "jose";

export const OAUTH_TOKEN_TTL_SECONDS = 3600;
export const OAUTH_SCOPES = "openid email profile";

export interface OAuthAccessClaims {
  sub: string;
  email: string;
  name: string;
  provider: "KreativeSearch";
  client_id: string;
  scope: string;
  jti: string;
  iat?: number;
  exp?: number;
  iss?: string;
}

function getSecretKey(): Uint8Array {
  const secret = process.env.OAUTH_JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("OAUTH_JWT_SECRET is not configured.");
  }
  return new TextEncoder().encode(secret);
}

export async function signAccessToken(
  claims: Omit<OAuthAccessClaims, "provider" | "iat" | "exp">,
  issuer: string
): Promise<string> {
  return new SignJWT({
    email: claims.email,
    name: claims.name,
    provider: "KreativeSearch",
    client_id: claims.client_id,
    scope: claims.scope,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(claims.sub)
    .setJti(claims.jti)
    .setIssuer(issuer)
    .setAudience(claims.client_id)
    .setIssuedAt()
    .setExpirationTime(`${OAUTH_TOKEN_TTL_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifyAccessToken(token: string): Promise<OAuthAccessClaims | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), { algorithms: ["HS256"] });
    if (!payload.sub || typeof payload.jti !== "string") return null;
    if (payload.provider !== "KreativeSearch") return null;
    return {
      sub: payload.sub,
      email: typeof payload.email === "string" ? payload.email : "",
      name: typeof payload.name === "string" ? payload.name : "",
      provider: "KreativeSearch",
      client_id: typeof payload.client_id === "string" ? payload.client_id : "",
      scope: typeof payload.scope === "string" ? payload.scope : OAUTH_SCOPES,
      jti: payload.jti,
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}
