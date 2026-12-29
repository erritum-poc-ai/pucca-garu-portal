import { launch } from "../render.js";
import test from "node:test";
import assert from "node:assert/strict";
import { app, org, escape, safeUrl } from "../catalog.js";
const r = { name: "new-app", owner: { login: org }, visibility: "public" };
test("discovers across metadata and README", () => {
  assert.equal(app(r), null);
  for (const props of [
    { name: "pucca-world" },
    { topics: ["garu"] },
    { description: "PUCCA" },
  ])
    assert.ok(app({ ...r, ...props }));
  assert.ok(app(r, "Play as Garu"));
});
test("excludes private, unrelated and inactive projects", () => {
  for (const props of [
    { private: true },
    { visibility: "internal" },
    { visibility: undefined },
    { owner: { login: "other" } },
    { fork: true },
    { archived: true },
    { disabled: true },
    { name: "pucca-garu-portal" },
    { name: "../pucca" },
  ])
    assert.equal(app({ ...r, ...props }, "Pucca"), null);
});
test("untrusted metadata cannot inject markup or executable links", () => {
  assert.equal(escape('<script>"&'), "&#60;script&#62;&#34;&#38;");
  for (const url of [
    "javascript:alert(1)",
    "data:text/html,x",
    "http://example.com",
    "https://user@evil.com",
    "//evil.com",
  ])
    assert.equal(safeUrl(url), null);
  assert.equal(safeUrl("https://example.com"), "https://example.com/");
});
import { allowsToolbar, discover, hosted } from "../discovery.js";
test("only probes approved HTTPS providers without credentials or signed URLs", () => {
  for (const url of [
    "https://cloudfront.net.evil.test",
    "https://another-org.github.io",
    "https://127.0.0.1",
    "https://a.pages.dev/?signature=test",
    "http://a.pages.dev",
    "https://evil@a.pages.dev",
  ])
    assert.equal(hosted(url), null);
});
test("discovers Azure, AWS and Cloudflare deployments and skips previews", async () => {
  for (const host of [
    "app.4.azurestaticapps.net",
    "a.azurewebsites.net",
    "d123.cloudfront.net",
    "main.id.amplifyapp.com",
    "app.pages.dev",
    "app.dev.workers.dev",
  ]) {
    const url = "https://" + host + "/";
    const api = async (path) =>
      path.endsWith("/statuses?per_page=1")
        ? [{ state: "success", environment_url: url }]
        : [
            { id: 1, environment: "preview" },
            { id: 2, environment: "production" },
          ];
    assert.equal(await discover(r, "", api, async () => true), url);
  }
});
test("ignores failed deployments and rejects unreachable links", async () => {
  const api = async (path) =>
    path.includes("statuses")
      ? [{ state: "failure", environment_url: "https://bad.pages.dev/" }]
      : [{ id: 1, environment: "prod" }];
  const checks = [];
  assert.equal(
    await discover(
      { ...r, has_pages: true },
      "[Play now](https://new-app.pages.dev)",
      api,
      async (url) => {
        checks.push(url);
        return url.includes("pages.dev");
      },
    ),
    "https://new-app.pages.dev/",
  );
  assert.deepEqual(checks, [
    "https://erritum-poc-ai.github.io/new-app/",
    "https://new-app.pages.dev/",
  ]);
});
test("Pages discovery and private repository isolation", async () => {
  const empty = async () => [];
  assert.equal(
    await discover({ ...r, has_pages: true }, "", empty, async () => true),
    "https://erritum-poc-ai.github.io/new-app/",
  );
  assert.equal(
    await discover(
      { ...r, private: true, homepage: "https://example.com" },
      "",
      assert.fail,
      assert.fail,
    ),
    null,
  );
  assert.equal(
    await discover(
      { ...r, name: "pucca-avatar-studio" },
      "",
      async () => [{ id: 1, environment: "dev" }],
      assert.fail,
    ),
    null,
  );
});

test("respect app framing restrictions", () => {
  assert.equal(allowsToolbar(new Headers()), true);
  assert.equal(
    allowsToolbar(new Headers({ "X-Frame-Options": "DENY" })),
    false,
  );
  assert.equal(
    allowsToolbar(
      new Headers({
        "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'",
      }),
    ),
    false,
  );
});

test("the production portal origin cannot be an app destination", () => {
  const live = "https://pucca-garu-portal.pages.dev:443/other/";
  for (const name of ["other", "sunset-run"]) {
    for (const frames of [new Set(), new Set([live])])
      assert.equal(launch({ name, live }, frames), "");
  }
  const app = "https://erritum-poc-ai.github.io/other/";
  assert.match(
    launch({ name: "other", title: "Other", live: app }, new Set([app])),
    /data-return="toolbar"/,
  );
});
