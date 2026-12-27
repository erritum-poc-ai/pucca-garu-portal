import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.js",
  use: { baseURL: "http://127.0.0.1:4372" },
  webServer: { command: "node tests/server.js", url: "http://127.0.0.1:4372" },
});
