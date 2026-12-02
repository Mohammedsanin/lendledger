import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Refreshes the Supabase session cookie and bounces signed-out users to /login. */
export async function middleware(req: NextRequest) {
  // Fail with a readable message instead of MIDDLEWARE_INVOCATION_FAILED when env is missing.
  const missing = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "ADMIN_EMAIL"].filter((k) => !process.env[k]);
  if (missing.length) {
    return new NextResponse(
      `LendLedger isn't configured: missing ${missing.join(", ")}.\n` +
        "Add them in Vercel → Project → Settings → Environment Variables, then Redeploy.",
      { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }

  let res = NextResponse.next({ request: req });

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list: { name: string; value: string; options: CookieOptions }[]) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });

  // Local JWT verification (cached JWKS) — refreshes the session if it expired, no per-request round trip.
  const { data } = await supabase.auth.getClaims();
  const email = (data?.claims?.email as string | undefined)?.toLowerCase();
  const ok = !!email && email === process.env.ADMIN_EMAIL?.trim().toLowerCase();

  if (!ok && !req.nextUrl.pathname.startsWith("/login")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return res;
}

export const config = {
  // Public: friend pages, cron (bearer-protected), static assets.
  matcher: ["/((?!f/|api/cron|_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
