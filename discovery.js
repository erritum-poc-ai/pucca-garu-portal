import { org, safeUrl, eligible } from "./catalog.js";

// Only managed hosting endpoints are probed. Never forward GitHub credentials.
const hosts = [
  ".azurestaticapps.net",
  ".azurewebsites.net",
  ".cloudfront.net",
  ".amplifyapp.com",
  ".awsapprunner.com",
  ".pages.dev",
  ".workers.dev",
];
const never = new AbortController().signal;

export const probeTimeouts = Object.freeze({
  request: 8_000,
  api: 20_000,
  repository: 24_000,
  run: 180_000,
});
export const probeLimits = Object.freeze({
  repository: 16,
  run: 40,
  concurrency: 6,
});

export function exhausted(message = "Discovery budget exhausted") {
  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

function abortReason(signal) {
  return signal.reason || exhausted();
}

export function requestSignal(
  signal = never,
  deadline = Infinity,
  maximum = Infinity,
  now = Date.now,
) {
  if (signal.aborted) return signal;
  const current = now();
  const requestDeadline = Math.min(deadline, current + maximum);
  if (current >= requestDeadline)
    return AbortSignal.abort(exhausted("Discovery deadline expired"));
  if (!Number.isFinite(requestDeadline)) return signal;
  const timeout = AbortSignal.timeout(
    Math.max(1, Math.ceil(requestDeadline - current)),
  );
  return AbortSignal.any([signal, timeout]);
}

export function probeBudget(
  limit,
  deadline = Infinity,
  signal = never,
  now = Date.now,
) {
  let remaining = limit;
  const runSignal = requestSignal(signal, deadline, Infinity, now);
  return Object.freeze({
    deadline,
    signal: runSignal,
    active() {
      return !runSignal.aborted && now() < deadline;
    },
    available() {
      return remaining > 0 && this.active();
    },
    take() {
      if (!this.available()) return false;
      remaining--;
      return true;
    },
    get remaining() {
      return remaining;
    },
  });
}

export function repositoryBudget(runBudget, now = Date.now) {
  const controller = new AbortController();
  const signal = AbortSignal.any([runBudget.signal, controller.signal]);
  let deadline = runBudget.deadline;
  let remaining = probeLimits.repository;
  let timer;
  let started = false;
  return Object.freeze({
    signal,
    start() {
      if (started) return;
      started = true;
      deadline = Math.min(runBudget.deadline, now() + probeTimeouts.repository);
      if (now() >= deadline) {
        controller.abort(exhausted("Repository discovery deadline expired"));
        return;
      }
      if (Number.isFinite(deadline)) {
        timer = setTimeout(
          () =>
            controller.abort(
              exhausted("Repository discovery deadline expired"),
            ),
          Math.max(1, Math.ceil(deadline - now())),
        );
        timer.unref?.();
      }
    },
    finish() {
      clearTimeout(timer);
    },
    active() {
      return (
        runBudget.active() && !signal.aborted && (!started || now() < deadline)
      );
    },
    available() {
      return remaining > 0 && runBudget.available() && this.active();
    },
    take() {
      if (!this.available() || !runBudget.take()) return false;
      remaining--;
      return true;
    },
    get deadline() {
      return deadline;
    },
    get remaining() {
      return remaining;
    },
  });
}

export function createScheduler(limit = probeLimits.concurrency) {
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new RangeError("Concurrency must be a positive integer");
  const queue = [];
  let active = 0;

  function pump() {
    while (active < limit && queue.length) {
      const entry = queue.shift();
      if (entry.cancelled) continue;
      if (entry.signal.aborted || !entry.shouldStart()) {
        entry.cancelled = true;
        entry.signal.removeEventListener("abort", entry.onAbort);
        entry.reject(
          entry.signal.aborted
            ? abortReason(entry.signal)
            : exhausted("Scheduled discovery work is no longer needed"),
        );
        continue;
      }
      entry.started = true;
      entry.signal.removeEventListener("abort", entry.onAbort);
      active++;
      Promise.resolve()
        .then(entry.task)
        .then(entry.resolve, entry.reject)
        .finally(() => {
          active--;
          pump();
        });
    }
  }

  return Object.freeze({
    run(task, signal = never, shouldStart = () => true) {
      return new Promise((resolve, reject) => {
        const entry = {
          task,
          signal,
          shouldStart,
          resolve,
          reject,
          started: false,
          cancelled: false,
          onAbort: null,
        };
        entry.onAbort = () => {
          if (entry.started || entry.cancelled) return;
          entry.cancelled = true;
          reject(abortReason(signal));
          pump();
        };
        if (signal.aborted || !shouldStart()) {
          entry.cancelled = true;
          reject(
            signal.aborted
              ? abortReason(signal)
              : exhausted("Scheduled discovery work is no longer needed"),
          );
          return;
        }
        signal.addEventListener("abort", entry.onAbort, { once: true });
        queue.push(entry);
        pump();
      });
    },
    get active() {
      return active;
    },
    get pending() {
      return queue.filter((entry) => !entry.cancelled).length;
    },
  });
}

export function hosted(value) {
  const href = safeUrl(value);
  if (!href) return null;
  const u = new URL(href);
  if (u.search || u.hash || !/^[-a-z0-9.]+$/.test(u.hostname)) return null;
  if (
    u.hostname === org + ".github.io" ||
    hosts.some((s) => u.hostname.endsWith(s))
  )
    return href;
  return null;
}

export function allowsToolbar(headers) {
  return (
    !headers.has("x-frame-options") &&
    !/frame-ancestors/i.test(headers.get("content-security-policy") || "")
  );
}

export async function online(
  url,
  frames = new Set(),
  budget = repositoryBudget(probeBudget(Infinity)),
  fetchImpl = globalThis.fetch,
) {
  budget.start();
  if (!budget.active()) return false;
  const signal = requestSignal(
    budget.signal,
    budget.deadline,
    probeTimeouts.request,
  );
  if (signal.aborted) return false;
  try {
    const response = await fetchImpl(url, {
      redirect: "error",
      signal,
    });
    await response.body?.cancel();
    const ok =
      response.status === 200 &&
      /^text\/html\b/i.test(response.headers.get("content-type") || "");
    if (ok && allowsToolbar(response.headers)) frames.add(url);
    return ok;
  } catch {
    return false;
  }
}

export async function discover(
  repo,
  readme,
  api,
  check = (url, budget) => online(url, new Set(), budget),
  runBudget = probeBudget(Infinity),
  budget = repositoryBudget(runBudget),
) {
  if (!eligible(repo)) return null;
  const tried = new Set();
  async function verify(value) {
    const url = hosted(value);
    if (!url || tried.has(url) || !budget.take()) return null;
    tried.add(url);
    try {
      return (await check(url, budget)) ? url : null;
    } catch {
      return null;
    }
  }
  async function list(path) {
    if (!budget.available()) return [];
    try {
      const value = await api(path, false, budget.signal, () =>
        budget.available(),
      );
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  const home = safeUrl(repo.homepage);
  // Keep explicit custom domains as links, without fetching arbitrary origins.
  if (home && !hosted(home)) return home;
  if (home && (await verify(home))) return home;
  if (!budget.available()) return null;

  const base = "repos/" + org + "/" + repo.name + "/deployments";
  const deployments = await list(base + "?per_page=30");
  const playroom =
    repo.id === 1510972621 && repo.name === "pucca-avatar-studio";
  const production = deployments.filter(
    (d) =>
      !d.transient_environment &&
      /^(production|prod|live|github-pages|public)$/i.test(d.environment) &&
      Number.isSafeInteger(d.id),
  );
  for (const d of production.slice(0, 5)) {
    if (!budget.available()) break;
    const [status] = await list(base + "/" + d.id + "/statuses?per_page=1");
    if (status?.state !== "success") continue;
    const url =
      (await verify(status.environment_url)) ||
      (await verify(status.target_url));
    if (url) return url;
  }
  if (repo.has_pages) {
    const pages = await verify(
      "https://" +
        org +
        ".github.io/" +
        (repo.name === org + ".github.io" ? "" : repo.name + "/"),
    );
    if (pages) return pages;
  }
  const links = String(readme || "").matchAll(
    /(?:^|\s)\[(?:open app|play now|live demo|live app|production|play online)\]\((https:\/\/[^\s)]+)\)/gim,
  );
  for (const match of Array.from(links).slice(0, 5)) {
    const url = await verify(match[1]);
    if (url) return url;
  }
  // The original approved Azure deployment recorded its URL only in the build log.
  if (playroom)
    return verify("https://black-sand-09b657300.4.azurestaticapps.net/");
  return null;
}
