import { NextResponse } from "next/server";

// Surface isolation: admin.<root> serves only the Admin console; school subdomains never serve /admin.
const ROOT = process.env.NEXT_PUBLIC_ROOT_DOMAIN || "apnaeschool.com";

export function middleware(req) {
  const host = (req.headers.get("host") || "").toLowerCase().split(":")[0];
  const { pathname } = req.nextUrl;
  if (!host.endsWith(`.${ROOT}`)) return NextResponse.next(); // preview / localhost: single host
  const sub = host.slice(0, -(ROOT.length + 1));
  if (sub === "admin") {
    if (!pathname.startsWith("/admin") && !pathname.startsWith("/activate")) return NextResponse.redirect(new URL("/admin", req.url));
    return NextResponse.next();
  }
  if (sub !== "www" && pathname.startsWith("/admin")) return new NextResponse("Not found", { status: 404 });
  if (sub !== "www" && pathname === "/login" && !req.nextUrl.searchParams.get("school")) {
    const url = req.nextUrl.clone(); url.searchParams.set("school", sub); return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!api|_next|seed|logo|favicon).*)"] };
