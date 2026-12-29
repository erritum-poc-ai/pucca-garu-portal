import test from "node:test";
import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPortal, createApi } from "../build.js";
import { createScheduler, probeBudget, probeLimits } from "../discovery.js";
import { org } from "../catalog.js";

const root = fileURLToPath(new URL("..", import.meta.url));

test("aborts slow GitHub body reads with the run signal", async () => {
  const controller = new AbortController();
  const budget = probeBudget(probeLimits.run, Infinity, controller.signal);
  let bodySignal;
  let cancelled = false;
  let bodyStarted;
  const started = new Promise((resolve) => {
    bodyStarted = resolve;
  });
  const api = createApi({
    budget,
    scheduler: createScheduler(1),
    token: null,
    fetchImpl: async (url, options) => {
      assert.equal(url, "https://api.github.com/orgs/" + org + "/repos");
      bodySignal = options.signal;
      return {
        ok: true,
        status: 200,
        json() {
          bodyStarted();
          return new Promise(() => {});
        },
        body: {
          async cancel() {
            cancelled = true;
          },
        },
      };
    },
  });
  const pending = api("orgs/" + org + "/repos");
  await started;
  controller.abort(Error("run deadline"));
  await assert.rejects(pending, /run deadline/);
  assert.equal(bodySignal.aborted, true);
  assert.equal(cancelled, true);
});

test("production build emits a source-only card after exhaustion", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "portal-build-"));
  const output = join(temporary, "dist");
  const controller = new AbortController();
  const budget = probeBudget(probeLimits.run, Infinity, controller.signal);
  const calls = [];
  const repository = {
    id: 7,
    name: "sunset-run",
    owner: { login: org },
    visibility: "public",
    description: null,
    topics: [],
    homepage: "https://sunset-run.pages.dev/",
    pushed_at: "2026-01-01T00:00:00Z",
  };
  const fetchImpl = async (url, options) => {
    calls.push(url);
    if (url.includes("/orgs/" + org + "/repos?"))
      return Response.json([repository]);
    if (url.endsWith("/repos/" + org + "/sunset-run/readme")) {
      controller.abort(Error("run deadline"));
      throw options.signal.reason;
    }
    throw Error("Unexpected network request: " + url);
  };
  try {
    const result = await buildPortal({
      root,
      output,
      fetchImpl,
      token: null,
      budget,
      logger: { log() {} },
    });
    const html = await readFile(join(output, "index.html"), "utf8");
    assert.deepEqual(
      result.apps.map((item) => item.name),
      ["sunset-run"],
    );
    assert.match(html, /data-name="sunset-run"/);
    assert.match(html, /View Sunset Run on GitHub/);
    assert.doesNotMatch(html, /sunset-run\.pages\.dev/);
    assert.doesNotMatch(html, /class="primary"/);
    await access(join(output, "club.css"));
    await access(join(output, "nunito.woff2"));
    assert.equal(calls.length, 2);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test("production build refuses a missing repository inventory", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "portal-inventory-"));
  const output = join(temporary, "dist");
  try {
    await assert.rejects(
      buildPortal({
        root,
        output,
        token: null,
        fetchImpl: async () => {
          throw Error("offline");
        },
        logger: { log() {} },
      }),
      /Unable to load repository inventory/,
    );
    await assert.rejects(access(output), { code: "ENOENT" });
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
