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
import {
  allowsToolbar,
  createScheduler,
  discover,
  hosted,
  online,
  probeBudget,
  probeLimits,
  probeTimeouts,
  repositoryBudget,
} from "../discovery.js";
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
test("passes aggregate deadlines to successful hosting probes", async () => {
  const homepage = "https://new-app.pages.dev/";
  const runDeadline = Date.now() + probeTimeouts.run;
  const runBudget = probeBudget(probeLimits.run, runDeadline);
  assert.equal(
    await discover(
      { ...r, homepage },
      "",
      async () => [],
      async (url, budget) => {
        budget.start();
        assert.equal(url, homepage);
        assert.ok(budget.deadline <= runDeadline);
        assert.ok(budget.deadline <= Date.now() + probeTimeouts.repository);
        return true;
      },
      runBudget,
    ),
    homepage,
  );
});

test("shares the hosting probe budget across repositories", async () => {
  let checks = 0;
  const shared = probeBudget(1);
  for (const name of ["pucca-one", "garu-two"])
    assert.equal(
      await discover(
        { ...r, name, homepage: `https://${name}.pages.dev/` },
        "",
        async () => [],
        async () => {
          checks++;
          return false;
        },
        shared,
      ),
      null,
    );
  assert.equal(checks, 1);
});

test("caps each repository and skips expired probe budgets", async () => {
  const deployments = Array.from({ length: 5 }, (_, index) => ({
    id: index + 1,
    environment: "production",
  }));
  const api = async (path) => {
    const id = path.match(/\/(\d+)\/statuses/)?.[1];
    return id
      ? [
          {
            state: "success",
            environment_url: `https://environment-${id}.pages.dev/`,
            target_url: `https://target-${id}.pages.dev/`,
          },
        ]
      : deployments;
  };
  const readme = Array.from(
    { length: 5 },
    (_, index) => `[Play now](https://readme-${index}.pages.dev/)`,
  ).join("\n");
  let checks = 0;
  assert.equal(
    await discover(
      { ...r, homepage: "https://home.pages.dev/", has_pages: true },
      readme,
      api,
      async () => {
        checks++;
        return false;
      },
    ),
    null,
  );
  assert.equal(checks, probeLimits.repository);

  assert.equal(
    await discover(
      { ...r, homepage: "https://expired.pages.dev/" },
      "",
      async () => [],
      assert.fail,
      probeBudget(1, Date.now() - 1),
    ),
    null,
  );
});

test("uses reviewed aggregate discovery limits", () => {
  assert.deepEqual(probeTimeouts, {
    request: 8_000,
    api: 20_000,
    repository: 24_000,
    run: 180_000,
  });
  assert.equal(probeLimits.repository, 16);
  assert.equal(probeLimits.run, 40);
  assert.ok(probeLimits.concurrency > 1);
});

test("stops discovery work while retaining unprobed custom domains", async () => {
  const exhausted = probeBudget(0);
  assert.equal(
    await discover(
      { ...r, homepage: "https://managed.pages.dev/" },
      "",
      assert.fail,
      assert.fail,
      exhausted,
    ),
    null,
  );
  assert.equal(
    await discover(
      { ...r, homepage: "https://app.example.com/" },
      "",
      assert.fail,
      assert.fail,
      exhausted,
    ),
    "https://app.example.com/",
  );
});

test("aborts slow hosting probes through the shared signal", async () => {
  const controller = new AbortController();
  const run = probeBudget(1, Infinity, controller.signal);
  const budget = repositoryBudget(run);
  let request;
  const pending = online(
    "https://slow.pages.dev/",
    new Set(),
    budget,
    async (url, options) => {
      assert.equal(url, "https://slow.pages.dev/");
      request = options.signal;
      return new Promise((resolve, reject) => {
        void resolve;
        options.signal.addEventListener(
          "abort",
          () => reject(options.signal.reason),
          { once: true },
        );
      });
    },
  );
  await new Promise(setImmediate);
  controller.abort(Error("run deadline"));
  assert.equal(await pending, false);
  assert.equal(request.aborted, true);
  budget.finish();
});

test("schedules network work fairly with bounded concurrency", async () => {
  const scheduler = createScheduler(2);
  const started = [];
  const releases = new Map();
  let active = 0;
  let maximum = 0;
  const run = (name) =>
    scheduler.run(
      () =>
        new Promise((resolve) => {
          started.push(name);
          active++;
          maximum = Math.max(maximum, active);
          releases.set(name, () => {
            active--;
            resolve(name);
          });
        }),
    );
  const pending = [run("first"), run("second"), run("third"), run("fourth")];
  await new Promise(setImmediate);
  assert.deepEqual(started, ["first", "second"]);
  releases.get("first")();
  await new Promise(setImmediate);
  assert.deepEqual(started, ["first", "second", "third"]);
  releases.get("second")();
  await new Promise(setImmediate);
  assert.deepEqual(started, ["first", "second", "third", "fourth"]);
  releases.get("third")();
  releases.get("fourth")();
  assert.deepEqual(await Promise.all(pending), [
    "first",
    "second",
    "third",
    "fourth",
  ]);
  assert.equal(maximum, 2);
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
