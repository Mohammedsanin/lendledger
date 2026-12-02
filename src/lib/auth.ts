import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSessionClient } from "./supabase/server";

export function isAdminEmail(email: string | null | undefined): boolean {
  const admin = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  return !!admin && !!email && email.trim().toLowerCase() === admin;
}

/**
 * Verifies the session JWT locally against the project's ES256 signing keys (JWKS is fetched
 * once and cached), so this costs no round trip to Supabase on each request.
 * cache() dedupes it within a single render.
 */
export const getAdmin = cache(async () => {
  const { data } = await createSessionClient().auth.getClaims();
  const email = data?.claims?.email as string | undefined;
  return data?.claims && isAdminEmail(email) ? { id: data.claims.sub, email: email! } : null;
});

/** Call at the top of every admin page, route and server action. */
export async function requireAdmin() {
  const user = await getAdmin();
  if (!user) redirect("/login");
  return user;
}
