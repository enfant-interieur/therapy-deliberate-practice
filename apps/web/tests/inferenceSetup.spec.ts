import path from "node:path";
import { test, type Page } from "@playwright/test";
import type { UserSettings } from "../src/store/api";
import {
  createManagedSession,
  DEFAULT_GATEWAY_ORIGIN,
  expect,
  expectNoSeriousAccessibilityViolations,
  fulfillJson,
  installAnonymousBrowser,
  installManagedBrowser,
} from "./fixtures";

const unconfigured: UserSettings = {
  aiMode: "local_prefer",
  localAiBaseUrl: DEFAULT_GATEWAY_ORIGIN,
  localSttUrl: null,
  localLlmUrl: null,
  storeAudio: false,
  hasOpenAiKey: false,
  hasServerOpenAiKey: false,
  hasPersonalOpenAiKey: false,
};

const installInference = async (
  page: Page,
  initial: UserSettings = unconfigured,
) => {
  let settings = { ...initial };
  const savedModes: unknown[] = [];
  await page.route("**/api/v1/me/settings", async (route) => {
    if (route.request().method() === "PUT") {
      const submitted = route.request().postDataJSON();
      savedModes.push(submitted);
      settings = { ...settings, ...submitted };
    }
    return fulfillJson(route, settings);
  });
  await page.route("**/api/v1/me", (route) =>
    fulfillJson(route, {
      id: "user-1",
      display_name: "Learner",
      email: "dev@example.com",
    }),
  );
  await page.route("**/api/v1/admin/whoami", (route) =>
    fulfillJson(route, { isAuthenticated: false, isAdmin: false, email: null }),
  );
  await page.route("**/api/v1/tasks?*", (route) => fulfillJson(route, []));
  await page.route("**/api/v1/tasks/languages", (route) =>
    fulfillJson(route, { languages: [] }),
  );
  await page.route("**/api/v1/tasks/skill-domains", (route) =>
    fulfillJson(route, { skill_domains: [] }),
  );
  await page.route("**/api/v1/tasks/tags", (route) =>
    fulfillJson(route, { tags: [] }),
  );

  return {
    savedModes,
    setSettings: (value: UserSettings) => {
      settings = value;
    },
  };
};

const setup = (page: Page) =>
  page.getByRole("dialog", { name: "Choose how you’ll practise" });

test("signup explains the choice and verified sign-in can use the shared Studio connection", async ({
  page,
}) => {
  const auth = await installAnonymousBrowser(page);
  const inference = await installInference(page, {
    ...unconfigured,
    hasOpenAiKey: true,
    hasServerOpenAiKey: true,
    localAiBaseUrl: "http://localhost:34912",
  });
  await page.route("**/api/auth/sign-up/email", (route) =>
    fulfillJson(route, {
      token: null,
      user: { ...createManagedSession().user, emailVerified: false },
    }),
  );
  await page.route("**/api/auth/sign-in/email", (route) => {
    auth.setSession(createManagedSession());
    return fulfillJson(route, {
      token: "fixture",
      user: createManagedSession().user,
    });
  });

  await page.goto("/signup");
  await expect(
    page.getByText(
      /after signing in, you can use the Studio or your own AI setup/i,
    ),
  ).toBeVisible();
  await expect(setup(page)).toHaveCount(0);
  await page.getByLabel("Email", { exact: true }).fill("learner@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill("synthetic sign-in passphrase");
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill("synthetic sign-in passphrase");
  await page
    .getByRole("button", { name: "Create an account", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Check your inbox" }),
  ).toBeVisible();
  await expect(setup(page)).toHaveCount(0);

  await page.goto("/login?verified=1");
  await page.getByLabel("Email", { exact: true }).fill("learner@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill("synthetic sign-in passphrase");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const dialog = setup(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading")).toBeFocused();
  await expect(
    dialog.getByRole("button", { name: "Studio connection" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Studio AI", exact: true }),
  ).toHaveCount(0);
  await expect(
    dialog.getByText(/credit purchases are unavailable/i),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Custom setup" }),
  ).toBeVisible();
  await expect(dialog.getByText("Use my computer")).toHaveCount(0);
  await expectNoSeriousAccessibilityViolations(page);
  await dialog.getByRole("button", { name: "Studio connection" }).click();
  await expect(dialog).toHaveCount(0);
  expect(inference.savedModes).toEqual([
    { aiMode: "openai_only", openAiKeySource: "studio" },
  ]);

  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: "What would you say next?" }),
  ).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await page.goto("/settings");
  await expect(
    page.getByText(/You’re using the Studio connection/),
  ).toBeVisible();
  await expect(page.getByText("No key saved", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Manage Practice Credits" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Change how practice runs" }).click();
  await expect(dialog).toBeVisible();
});

test("dismissal lasts for the authenticated browser session and opens again at a new sign-in", async ({
  page,
}) => {
  const auth = await installManagedBrowser(page);
  await installInference(page);
  await page.goto("/");
  const dialog = setup(page);
  await dialog.getByRole("button", { name: "Browse for now" }).click();
  await expect(dialog).toHaveCount(0);

  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: "What would you say next?" }),
  ).toBeVisible();
  await expect(dialog).toHaveCount(0);

  const nextSession = createManagedSession();
  auth.setSession({
    ...nextSession,
    session: { ...nextSession.session, id: "new-fixture-session" },
  });
  await page.reload();
  await expect(dialog).toBeVisible();
  await page.goto("/settings#openai-key");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("OpenAI API key")).toBeFocused();
});

test("French mobile setup recovers from key rejection and saves only a successful connection", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 720 });
  await page.addInitScript(() => localStorage.setItem("i18nextLng", "fr"));
  await installManagedBrowser(page);
  const inference = await installInference(page);
  let checks = 0;
  await page.route("**/api/v1/me/openai-key/connect", (route) => {
    const submitted = route.request().postDataJSON();
    expect(Object.keys(submitted)).toEqual(["openaiApiKey"]);
    checks += 1;
    if (checks === 1) return fulfillJson(route, { code: "rejected" }, 400);
    const connected = {
      ...unconfigured,
      aiMode: "openai_only" as const,
      hasOpenAiKey: true,
      hasPersonalOpenAiKey: true,
    };
    inference.setSettings(connected);
    return fulfillJson(route, connected);
  });

  await page.goto("/");
  const choice = page.getByRole("dialog", {
    name: "Choisissez comment pratiquer",
  });
  await expect(choice).toBeVisible();
  expect(
    await choice.evaluate(
      (element) => element.scrollWidth <= element.clientWidth + 1,
    ),
  ).toBe(true);
  await expect(
    choice.getByRole("button", { name: "IA du Studio" }),
  ).toHaveCount(0);
  await expect(choice.getByText("IA du Studio", { exact: true })).toBeVisible();
  await choice
    .getByRole("button", { name: "Configuration personnalisée" })
    .click();

  const keyDialog = page.getByRole("dialog", {
    name: "Connectez une clé OpenAI",
  });
  await expect(
    keyDialog.getByRole("button", { name: "Utiliser mon ordinateur" }),
  ).toBeVisible();
  await expect(
    keyDialog.getByText("Puis-je utiliser mon abonnement ChatGPT ?"),
  ).toBeVisible();
  await expect(
    keyDialog.getByRole("link", {
      name: "Vérifier l’éligibilité aux crédits API OpenAI",
    }),
  ).toBeHidden();
  if (process.env.AI_SETUP_PREVIEW_DIR) {
    await keyDialog.screenshot({
      path: path.join(
        process.env.AI_SETUP_PREVIEW_DIR,
        "custom-setup-fr-mobile.png",
      ),
      animations: "disabled",
    });
  }
  const key = keyDialog.getByLabel("Clé API OpenAI");
  const connect = keyDialog.getByRole("button", {
    name: "Tester et connecter",
  });
  await key.fill("sk-rejected-fixture-000000000000");
  await connect.click();
  await expect(keyDialog.getByRole("alert")).toContainText(
    "OpenAI a refusé la clé",
  );
  await expectNoSeriousAccessibilityViolations(page);
  await key.fill("sk-accepted-fixture-111111111111");
  await connect.click();
  await expect(keyDialog).toHaveCount(0);
  expect(checks).toBe(2);
  expect(inference.savedModes).toEqual([]);
});

test("local pairing verifies the gateway and keeps its credential out of hosted settings", async ({
  page,
}) => {
  await installManagedBrowser(page);
  const inference = await installInference(page, {
    ...unconfigured,
    aiMode: "local_only",
    hasOpenAiKey: true,
    hasServerOpenAiKey: true,
  });
  const pairingKey = "synthetic-pairing-key-for-test-only-123456";
  const authorization: Array<string | undefined> = [];
  const health = {
    service: "therapy-local-runtime",
    protocol_version: "1",
    status: "ready",
  };
  await page.route(`${DEFAULT_GATEWAY_ORIGIN}/**`, (route) => {
    authorization.push(route.request().headers()["authorization"]);
    return fulfillJson(route, health);
  });

  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Pair your computer" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Local runtime address")).toBeHidden();
  await dialog.getByLabel("Local pairing key").fill(pairingKey);
  await dialog.getByRole("button", { name: "Test and pair" }).click();
  await expect(dialog).toHaveCount(0);
  expect(authorization).toEqual([undefined, `Bearer ${pairingKey}`]);
  expect(inference.savedModes).toEqual([
    { aiMode: "local_only", localAiBaseUrl: DEFAULT_GATEWAY_ORIGIN },
  ]);

  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: "What would you say next?" }),
  ).toBeVisible();
  await expect(setup(page)).toHaveCount(0);
});

test("an existing personal key in local-preferred mode keeps its setup", async ({
  page,
}) => {
  await installManagedBrowser(page);
  const inference = await installInference(page, {
    ...unconfigured,
    hasOpenAiKey: true,
    hasPersonalOpenAiKey: true,
  });

  await page.goto("/settings");
  await expect(
    page.getByRole("button", { name: "Change how practice runs" }),
  ).toBeVisible();
  await expect(setup(page)).toHaveCount(0);
  await expect(page.getByLabel("AI mode")).toHaveValue("local_prefer");
  expect(inference.savedModes).toEqual([]);
});

test("custom setup reuses a personal key without presenting it as Studio AI", async ({
  page,
}) => {
  await installManagedBrowser(page);
  const inference = await installInference(page, {
    ...unconfigured,
    aiMode: "openai_only",
    hasOpenAiKey: true,
    hasPersonalOpenAiKey: true,
    hasServerOpenAiKey: true,
  });
  await page.goto("/settings");
  await expect(setup(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Change how practice runs" }).click();
  const choice = setup(page);
  await expect(
    choice.getByRole("button", { name: "Studio AI", exact: true }),
  ).toHaveCount(0);
  await choice.getByRole("button", { name: "Custom setup" }).click();
  const custom = page.getByRole("dialog", { name: "Connect an OpenAI key" });
  await custom.getByRole("button", { name: "Use a different key" }).click();
  await expect(
    custom.getByLabel("OpenAI API key", { exact: true }),
  ).toBeFocused();
  await custom.getByRole("button", { name: "Use my computer" }).click();
  await expect(
    page.getByRole("dialog", { name: "Pair your computer" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(custom).toBeVisible();
  await custom.getByRole("button", { name: "Back" }).click();
  await choice.getByRole("button", { name: "Custom setup" }).click();
  await custom.getByRole("button", { name: "Use saved OpenAI key" }).click();
  await expect(custom).toBeHidden();
  expect(inference.savedModes).toEqual([
    { aiMode: "openai_only", openAiKeySource: "personal" },
  ]);
});
