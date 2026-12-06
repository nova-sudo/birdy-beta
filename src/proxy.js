import { NextResponse } from "next/server"
import { SESSION_COOKIE, ADMIN_HOME, parseSession, isExpired } from "@/lib/session"
import { PUBLIC_ROUTES, SETUP_PATH, isProtectedPath, isOpenDuringSetup } from "@/lib/constants"
import { HANDOFF_COOKIE, isIntegrationCallback, safeHandoffPath } from "@/lib/oauth-handoff"

/**
 * Next 16 calls this file `proxy`; it is the same request interceptor the
 * `middleware` convention was, renamed upstream.
 *
 * Apply the session's routing rules before the page renders, so a signed-out
 * visitor never sees a frame of the app shell and a signed-in one never waits
 * on hydration to be sent where they belong.
 *
 * ── It only acts on evidence ───────────────────────────────────────────────
 *
 * The absence of the cookie is NOT read as "signed out". It cannot be: the
 * cookie is new, and every session that predates it would be thrown back to
 * /login on the deploy that introduced it — everyone signed out at once, for a
 * change that was supposed to be about speed. Those sessions are still valid,
 * and ProtectedLayout writes them the cookie on their next authenticated load.
 *
 * So this redirects only when the cookie is there and says something: present
 * and expired means signed out; present and in a role means the admin console
 * can be answered here. Anything else falls through to the client checks that
 * were doing this before.
 *
 * Once the cookie has been out long enough that live sessions have it, absence
 * can be tightened into a redirect and the client gate can go.
 *
 * ── It is not a security boundary ──────────────────────────────────────────
 *
 * The cookie carries no token and is writable by anyone with devtools. It
 * decides what to *render*; the API decides what anyone actually gets, by
 * checking the real JWT on every request. See lib/session.js.
 */
// Addresses people type that aren't the route's real spelling. Next routes are
// case-sensitive, and /Sales-Hub is the only capitalised one, so "/sales-hub"
// fell through to a bare 404 inside the app shell. Matched case-insensitively
// here, redirecting only when the spelling differs, so the real route never
// redirects to itself.
const ROUTE_ALIASES = {
  "/sales-hub": "/Sales-Hub",
  "/saleshub": "/Sales-Hub",
  "/sales": "/Sales-Hub",
}

export function proxy(request) {
  const { pathname } = request.nextUrl

  const canonical = ROUTE_ALIASES[pathname.toLowerCase().replace(/\/+$/, "")]
  if (canonical && canonical !== pathname) {
    return redirectTo(request, canonical + (request.nextUrl.search || ""))
  }

  // ── An integration callback that is only passing through ──────────────────
  //
  // Every provider's OAuth callback lands on /settings, because that is the
  // redirect URI registered with them — including the hops the onboarding
  // wizard starts, which want to come straight back to the wizard. That return
  // trip used to be made by the settings page once it had rendered, and the
  // rendering is the problem: /settings is prerendered with the sidebar and
  // top bar in it, so the user watched an app shell and an integrations panel
  // paint and then vanish, mid-wizard, every time they connected something.
  //
  // Answering it here means /settings is never served, so there is nothing to
  // flash. It runs ahead of the session checks below because it needs to hold
  // for sessions that predate the session cookie too — those fall through to
  // `NextResponse.next()` and would have gone on rendering the page.
  //
  // Deliberately not gated on the callback being successful: an error comes
  // back to the same place and belongs to the same wizard step, which knows
  // how to ask again. The settings page still banks the tokens on the hops
  // that end there, and the wizard re-probes /api/status on arrival, so
  // nothing here is the only writer of anything.
  const handoff = request.cookies.get(HANDOFF_COOKIE)?.value
  if (handoff && isIntegrationCallback(request.nextUrl.search)) {
    // A malformed cookie (bad %-escape) must not take the request down; it is
    // simply not a destination.
    let destination = null
    try {
      destination = safeHandoffPath(decodeURIComponent(handoff))
    } catch { /* falls through to the normal /settings response */ }
    if (destination) {
      const response = redirectTo(request, destination)
      // Consume it on the way past: a return path that outlived its hop would
      // bounce the next callback — one started from the settings page, by
      // someone who means to stay there — off to the wizard.
      response.cookies.set(HANDOFF_COOKIE, "", { path: "/", maxAge: 0 })
      return response
    }
  }

  const session = parseSession(request.cookies.get(SESSION_COOKIE)?.value)

  // No hint — this is a session older than the cookie, or a genuine visitor.
  // Either way, let the page render and let the client decide.
  if (!session) return NextResponse.next()

  const isPublicRoute = PUBLIC_ROUTES.includes(pathname)
  const isProtectedRoute = isProtectedPath(pathname)
  const isAdminRoute = pathname.startsWith("/admin")

  if (isExpired(session)) {
    if (isProtectedRoute || isAdminRoute) {
      return redirectTo(request, `/login?redirect=${encodeURIComponent(pathname)}`)
    }
    return NextResponse.next()
  }

  // Signed in from here down.

  // An admin's whole app is the admin console — no onboarding, no agency
  // screens. While they impersonate an agency the session carries that
  // agency's role, so this never catches them mid-impersonation.
  if (session.role === "admin") {
    return isAdminRoute ? NextResponse.next() : redirectTo(request, ADMIN_HOME)
  }

  if (session.ob && !isOpenDuringSetup(pathname) && !isPublicRoute) {
    return redirectTo(request, SETUP_PATH)
  }

  if (isAdminRoute && session.role !== "admin") {
    return redirectTo(request, "/dashboard")
  }

  // Signed in, the landing page and the auth screens have nothing to offer.
  if (isPublicRoute) {
    return redirectTo(request, session.ob ? SETUP_PATH : "/clients")
  }

  return NextResponse.next()
}

function redirectTo(request, path) {
  return NextResponse.redirect(new URL(path, request.url))
}

export const config = {
  // Pages only. Static assets and image requests have no routing decision to
  // make, and putting middleware in front of them would tax every one of them.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|.*\\.).*)"],
}
