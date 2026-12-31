import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const externalBaseUrl = process.env.E2E_BASE_URL;
const localBaseUrl = "http://127.0.0.1:5174";
const viteCli = fileURLToPath(
  new URL("../../node_modules/vite/bin/vite.js", import.meta.url),
);

export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  expect: {
    timeout: 7_500,
  },
  use: {
    baseURL: externalBaseUrl ?? localBaseUrl,
    ignoreHTTPSErrors: Boolean(process.env.REAL_HTTPS_APP_URL),
    trace: "retain-on-failure",
    launchOptions:
      process.platform === "darwin" && process.env.AVATAR_METAL === "1"
        ? { args: ["--use-gl=angle", "--use-angle=metal"] }
        : undefined,
  },
  webServer: externalBaseUrl
    ? undefined
    : {
        command: `"${process.execPath}" "${viteCli}" --host 127.0.0.1 --port 5174 --strictPort`,
        url: localBaseUrl,
        env: { PRACTICE_E2E: "1" },
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
