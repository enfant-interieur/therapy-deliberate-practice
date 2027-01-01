import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalRedirect, siteBindings } from "../../worker/src/hostedOrigin";
import { resolveEnv, type EnvBindings } from "../src/env";

const old = "https://therapy-deliberate-practice.com";
const site = "https://quotitherapy.com";
const bindings: EnvBindings = Object.freeze({
  ENV: "production",
  AUTH_BASE_URL: old,
  AUTH_TRUSTED_ORIGINS: "https://www.therapy-deliberate-practice.com",
  STUDIO_CREDITS_MODE: "live",
  STUDIO_CREDITS_OPENAI_API_KEY: "unused",
  STRIPE_CREDITS_SECRET_KEY: "sk_live_fixture",
  STRIPE_CREDITS_WEBHOOK_SECRET: "whsec_fixture",
});

test("auth, reset and checkout use the exact site of this request", () => {
  for (const origin of [old, site, old]) {
    const url = new URL("/api/auth/get-session", origin);
    assert.equal(canonicalRedirect(url, "production"), undefined);
    const runtime = resolveEnv(siteBindings(url, bindings));
    assert.equal(runtime.authBaseUrl, origin);
    assert.equal(runtime.studioCredits?.returnOrigin, origin);
    assert.deepEqual(runtime.authTrustedOrigins, [
      origin.replace("://", "://www."),
    ]);
  }
});

test("only known hosts redirect and even double-slash paths cannot change origin", () => {
  for (const origin of [site, old]) {
    const path = "//other.test/auth?next=%2Fsettings%3Fid%3D1&mode=confirm";
    for (const prefix of ["http://www.", "https://www.", "http://"]) {
      const url = new URL(prefix + new URL(origin).hostname + path);
      const redirect = canonicalRedirect(url, "production");
      assert.equal(redirect?.status, 308);
      assert.equal(redirect?.headers.get("location"), origin + path);
      assert.equal(canonicalRedirect(url, "test"), undefined);
    }
  }
});

test("alternate ports, dev servers and lookalike domains cannot set the billing origin", () => {
  for (const address of [
    site + ":8443",
    site + ".invalid",
    site + "@other.test",
    "https://www.quotitherapy.com.other.test",
    "http://localhost:8787",
  ]) {
    const url = new URL(address);
    assert.equal(canonicalRedirect(url, "production"), undefined);
    assert.equal(siteBindings(url, bindings), bindings);
  }
  const dev = { ...bindings, ENV: "development" };
  assert.equal(siteBindings(new URL(site), dev), dev);
});
