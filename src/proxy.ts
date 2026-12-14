import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE_NAMES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
];

/**
 * Next.js 16 Proxy guard for authenticated workspace routes.
 * Public routes (/ , /join/* , /s/* , /u/*) handle auth conditionally inside pages.
 */
export function proxy(request: NextRequest) {
  const hasSessionCookie = SESSION_COOKIE_NAMES.some((name) =>
    Boolean(request.cookies.get(name)?.value)
  );

  if (!hasSessionCookie) {
    const loginUrl = new URL("/", request.url);
    loginUrl.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/access-pending/:path*",
    "/onboarding/:path*",
    "/setup/:path*",
    "/structure/:path*",
    "/org/:path*",
    "/subjects/:path*",
    "/students/:path*",
    "/members/:path*",
    "/content/:path*",
    "/notes/:path*",
    "/documents/:path*",
    "/ppt/:path*",
    "/schedules/:path*",
    "/calendar/:path*",
    "/projects/:path*",
    "/settings/:path*",
    "/notifications/:path*",
  ],
};
