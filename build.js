import { cp, copyFile, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { app, eligible, org } from "./catalog.js";
import {
  createScheduler,
  discover,
  exhausted,
  online,
  probeBudget,
  probeLimits,
  probeTimeouts,
  repositoryBudget,
  requestSignal,
} from "./discovery.js";
import { card } from "./render.js";

function abortReason(signal) {
  return signal.reason || exhausted();
}

function readWithSignal(promise, signal) {
  if (signal.aborted) return Promise.reject(abortReason(signal));
  return new Promise((resolveRead, rejectRead) => {
    const onAbort = () => rejectRead(abortReason(signal));
    signal.addEventListener("abort", onAbort, { once: true });
    Promise.resolve(promise).then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolveRead(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        rejectRead(error);
      },
    );
  });
}

async function cancelBody(response) {
  try {
    await response?.body?.cancel();
  } catch {
    // A body reader may already hold the stream when its signal is aborted.
  }
}

export function createApi({
  fetchImpl = globalThis.fetch,
  scheduler = createScheduler(),
  budget = probeBudget(probeLimits.run, Date.now() + probeTimeouts.run),
  token = process.env.GITHUB_TOKEN,
} = {}) {
  return async function api(
    path,
    raw = false,
    signal = budget.signal,
    shouldStart = () => true,
    onStart = () => {},
  ) {
    const allowed = () => budget.active() && !signal.aborted && shouldStart();
    return scheduler.run(
      async () => {
        if (!allowed()) throw exhausted("GitHub request is no longer needed");
        onStart();
        const request = requestSignal(
          signal,
          budget.deadline,
          probeTimeouts.api,
        );
        if (request.aborted) throw abortReason(request);
        const headers = {
          Accept: raw
            ? "application/vnd.github.raw+json"
            : "application/vnd.github+json",
        };
        if (token) headers.Authorization = "Bearer " + token;
        let response;
        try {
          response = await fetchImpl("https://api.github.com/" + path, {
            headers,
            signal: request,
            redirect: "error",
          });
          if (raw && response.status === 404) {
            await cancelBody(response);
            return "";
          }
          if (!response.ok) {
            await cancelBody(response);
            throw Error(path + " HTTP " + response.status);
          }
          const value = await readWithSignal(
            raw ? response.text() : response.json(),
            request,
          );
          return raw ? value.slice(0, 32768) : value;
        } catch (error) {
          if (request.aborted) {
            await cancelBody(response);
            throw abortReason(request);
          }
          throw error;
        }
      },
      signal,
      allowed,
    );
  };
}

export async function collectRepositories(api, budget) {
  const repositories = [];
  let inventoryLoaded = false;
  for (let page = 1; ; page++) {
    if (!budget.active()) {
      if (!inventoryLoaded)
        throw Error("Repository inventory exhausted before its first page");
      break;
    }
    let repos;
    try {
      repos = await api(
        "orgs/" + org + "/repos?type=public&per_page=100&page=" + page,
        false,
        budget.signal,
        () => budget.active(),
      );
    } catch (cause) {
      if (!inventoryLoaded)
        throw new Error("Unable to load repository inventory", { cause });
      break;
    }
    if (!Array.isArray(repos)) {
      if (!inventoryLoaded)
        throw Error("GitHub returned an invalid repository inventory");
      break;
    }
    inventoryLoaded = true;
    repositories.push(...repos);
    if (repos.length < 100) break;
  }
  return repositories;
}

export async function discoverApps(
  repositories,
  {
    api,
    scheduler,
    budget,
    fetchImpl = globalThis.fetch,
    frames = new Set(),
    now = Date.now,
  },
) {
  const items = await Promise.all(
    repositories.filter(eligible).map(async (repo) => {
      const scope = repositoryBudget(budget, now);
      const scopedApi = (
        path,
        raw = false,
        signal = scope.signal,
        shouldStart = () => true,
      ) =>
        api(
          path,
          raw,
          signal,
          () => scope.active() && shouldStart(),
          () => scope.start(),
        );
      try {
        let readme = null;
        try {
          readme = await scopedApi(
            "repos/" + org + "/" + repo.name + "/readme",
            true,
          );
        } catch {
          // Keep metadata-backed and curated cards when discovery is exhausted.
        }
        const item = app(repo, readme || "", {
          preserveKnown: readme === null,
        });
        if (!item) return null;
        item.live = await discover(
          repo,
          readme || "",
          scopedApi,
          (url) =>
            scheduler.run(
              () => {
                scope.start();
                return online(url, frames, scope, fetchImpl);
              },
              scope.signal,
              () => scope.active(),
            ),
          budget,
          scope,
        );
        return item;
      } finally {
        scope.finish();
      }
    }),
  );
  return items
    .filter(Boolean)
    .sort(
      (a, b) =>
        a.title.localeCompare(b.title, "en") ||
        a.name.localeCompare(b.name, "en"),
    );
}

export async function buildPortal({
  root = process.cwd(),
  output = join(root, "dist"),
  fetchImpl = globalThis.fetch,
  token = process.env.GITHUB_TOKEN,
  now = Date.now,
  signal,
  budget = probeBudget(probeLimits.run, now() + probeTimeouts.run, signal, now),
  scheduler = createScheduler(probeLimits.concurrency),
  logger = console,
} = {}) {
  root = resolve(root);
  output = resolve(output);
  const api = createApi({ fetchImpl, scheduler, budget, token });
  const repositories = await collectRepositories(api, budget);
  const frames = new Set();
  const apps = await discoverApps(repositories, {
    api,
    scheduler,
    budget,
    fetchImpl,
    frames,
    now,
  });
  logger.log(
    apps.map((item) => [item.name, item.live ? "launch" : "source only"]),
  );

  await cp(join(root, "public"), output, { recursive: true });
  const font = join(root, "node_modules/@fontsource-variable/nunito");
  await copyFile(
    join(font, "files/nunito-latin-wght-normal.woff2"),
    join(output, "nunito.woff2"),
  );
  await copyFile(join(font, "LICENSE"), join(output, "font-license.txt"));
  await writeFile(
    join(output, "index.html"),
    (await readFile(join(root, "template.html"), "utf8"))
      .replace(
        "FRAME_ORIGINS",
        [...new Set([...frames].map((url) => new URL(url).origin))].join(" ") ||
          "'none'",
      )
      .replace("<!--cards-->", () =>
        apps.map((item) => card(item, frames)).join(""),
      )
      .replace(
        "<!--count-->",
        apps.length + " " + (apps.length === 1 ? "app" : "apps"),
      ),
  );
  return { apps, frames, output };
}

const entry = process.argv[1]
  ? pathToFileURL(resolve(process.argv[1])).href
  : null;
if (entry === import.meta.url) await buildPortal();
