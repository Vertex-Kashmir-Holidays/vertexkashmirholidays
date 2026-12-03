// URLs left over from the old WordPress site that Google still lists
// (portfolio pages, lorem-ipsum demo activities, category feeds…). They answer
// 410 Gone (src/proxy.ts) so Google drops them faster than a plain 404.
// Old URLs that DO have a real replacement are 301-redirected instead, in
// next.config.ts redirects() — keep LEGACY_REDIRECT_TOP_LEVEL in sync with it.

/** Top-level folders that only ever existed on the old WordPress site. */
const GONE_TOP_LEVEL = [
  "farooq-sheikh",
  "category",
  "transport",
  "tag",
  "author",
  "feed",
  "comments",
  "wp-admin",
  "wp-includes",
  "wp-content",
] as const;

/** Old WordPress demo activities with no real equivalent on the new site. */
const GONE_ACTIVITY_SLUGS = ["caving", "surfing", "hot-air-balloon-ride", "jungle-hiking"] as const;

/** Top-level folders redirected to their new home in next.config.ts. */
const LEGACY_REDIRECT_TOP_LEVEL = ["privacy-policy-2", "location", "destination", "tour"] as const;

/** Every legacy top-level slug — no Tour Collection may use one (it would be unreachable). */
export const LEGACY_TOP_LEVEL_SLUGS: readonly string[] = [...GONE_TOP_LEVEL, ...LEGACY_REDIRECT_TOP_LEVEL];

const GONE_RE = new RegExp(
  `^/(?:(?:${GONE_TOP_LEVEL.join("|")})(?:/.*)?|wp-login\\.php|xmlrpc\\.php|activities/(?:${GONE_ACTIVITY_SLUGS.join("|")}))/?$`,
);

export function isLegacyGonePath(pathname: string): boolean {
  return GONE_RE.test(pathname);
}
