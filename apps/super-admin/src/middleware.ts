import { NextResponse, type NextRequest } from "next/server";
import { requestHasAccessCookie } from "@/lib/access";

export function middleware(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", request.nextUrl.pathname);

  if (request.nextUrl.pathname.startsWith("/dashboard")) {
    // UI-only bypass is local development only — never honor it in production builds.
    const uiOnly =
      process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_UI_ONLY === "1";
    if (!uiOnly && !requestHasAccessCookie(request.headers.get("cookie"))) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
  }

  return NextResponse.next({
    request: { headers: requestHeaders },
  });
}

export const config = { matcher: ["/dashboard/:path*", "/login"] };
