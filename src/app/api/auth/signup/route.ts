import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { getAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  let body: { email?: string; password?: string; full_name?: string };
  try {
    body = (await req.json()) as { email?: string; password?: string; full_name?: string };
  } catch {
    return jsonError(400, "invalid_json", "Send a JSON object.");
  }

  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  const fullName = (body.full_name ?? "").trim().slice(0, 80);

  if (!EMAIL_RE.test(email)) {
    return jsonError(400, "invalid_email", "Enter a valid email address.");
  }
  if (password.length < 8) {
    return jsonError(400, "weak_password", "The password must be at least 8 characters long.");
  }

  try {
    const admin = getAdminClient();
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: fullName ? { full_name: fullName } : {},
    });
    const message = error?.message?.toLowerCase() ?? "";
    if (error) {
      if (message.includes("already") || message.includes("registered") || message.includes("exists")) {
        return jsonError(409, "email_taken", "An account with this email already exists. Log in instead.");
      }
      return jsonError(400, "signup_failed", error.message);
    }
    return NextResponse.json(
      { user: { id: data.user.id, email: data.user.email } },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("signup failed:", error);
    return jsonError(500, "signup_failed", "Could not create the account. Please try again.");
  }
}
