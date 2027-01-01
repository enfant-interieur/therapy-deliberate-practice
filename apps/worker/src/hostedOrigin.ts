import type { EnvBindings } from "../../api/src/env";

const site = "https://quotitherapy.com";
const legacySite = "https://therapy-deliberate-practice.com";

// Both sites reach the same DB. Never derive a callback URL from arbitrary
// Host, Origin or forwarding headers, or redirect the old site's signed-in users.
export function canonicalRedirect(url: URL, environment?: string) {
  if (environment !== "production") return;
  for (const origin of [site, legacySite]) {
    const host = new URL(origin).host;
    if (
      url.host === "www." + host ||
      (url.host === host && url.protocol === "http:")
    ) {
      const target = new URL(origin);
      target.pathname = url.pathname;
      target.search = url.search;
      return Response.redirect(target.href, 308);
    }
  }
}

export function siteBindings(url: URL, env: EnvBindings): EnvBindings {
  if (env.ENV !== "production" || url.origin !== site) return env;
  // resolveEnv uses this same trusted base for verification, password resets
  // and both Stripe success/cancel URLs. Keep these request-local.
  return {
    ...env,
    AUTH_BASE_URL: site,
    AUTH_TRUSTED_ORIGINS: "https://www.quotitherapy.com",
  };
}
