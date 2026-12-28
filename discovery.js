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
export async function online(url, frames = new Set()) {
  try {
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(8000),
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

export async function discover(repo, readme, api, check = online) {
  if (!eligible(repo)) return null;
  const tried = new Set();
  async function verify(value) {
    const url = hosted(value);
    if (!url || tried.has(url)) return null;
    tried.add(url);
    return (await check(url)) ? url : null;
  }
  const home = safeUrl(repo.homepage);
  // Keep explicit custom domains as links, without fetching arbitrary origins.
  if (home && (!hosted(home) || (await verify(home)))) return home;
  const base = "repos/" + org + "/" + repo.name + "/deployments";
  const deployments = await api(base + "?per_page=30");
  const playroom =
    repo.id === 1510972621 && repo.name === "pucca-avatar-studio";
  const production = deployments.filter(
    (d) =>
      !d.transient_environment &&
      /^(production|prod|live|github-pages|public)$/i.test(d.environment) &&
      Number.isSafeInteger(d.id),
  );
  for (const d of production.slice(0, 5)) {
    const [status] = await api(base + "/" + d.id + "/statuses?per_page=1");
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
  const links = readme.matchAll(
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
