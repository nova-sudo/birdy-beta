// Sent with every response. Nothing here changes what the app itself may load
// (scripts, images, the Meta video preview iframes, Whop checkout), so none of
// it can break a page; it limits what other sites can do with ours.
export const SECURITY_HEADERS = [
  // No site may frame any page: a framed button can be clickjacked.
  // X-Frame-Options for older browsers, frame-ancestors for current ones.
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Content-Security-Policy",
    value: [
      "frame-ancestors 'none'",
      // An injected <base> could repoint every relative URL on the page.
      "base-uri 'self'",
      // No plugins (<object>, <embed>): the app uses none.
      "object-src 'none'",
    ].join("; "),
  },
  // Serve files only as the type they are declared as.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other sites see the origin only, never a path or query string.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Turn off powerful features the app never uses. The clipboard stays on
  // (copy buttons need it), and so does payment: Whop's embedded checkout may
  // offer Apple Pay or Google Pay through it.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), usb=(), interest-cohort=()",
  },
  // Always HTTPS for two years. Without includeSubDomains, so a subdomain
  // served elsewhere is not affected.
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // dashkit ships ESM built for a bundler; compiling it with the app keeps it
  // on the app's single React instead of resolving its own.
  transpilePackages: ["dashkit"],

  // "/" is the landing page for visitors; signed-in users are sent on to the
  // app by proxy.js, so there is no redirect here.
  async rewrites() {
    return [
      {
        source: "/ingest/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://us.i.posthog.com/:path*",
      },
    ];
  },
  // BirdyHub, its Dashboards and Ask Birdy are gone; old links land on Agency Ops.
  async redirects() {
    return [
      { source: "/hub", destination: "/dashboard", permanent: false },
      { source: "/hub/dashboards/:path*", destination: "/dashboard", permanent: false },
      { source: "/dashboards/:path*", destination: "/dashboard", permanent: false },
      { source: "/ask-birdy", destination: "/dashboard", permanent: false },
    ];
  },
  // Every route, the OAuth consent page included: a framed "Allow" there could
  // be clickjacked into approving a connection (RFC 6819 §4.4.1.9).
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // This is required to support PostHog trailing slash API requests
  skipTrailingSlashRedirect: true,
};

export default nextConfig;
