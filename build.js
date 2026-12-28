import { cp, copyFile, readFile, writeFile } from "node:fs/promises";
import { app, eligible, escape as e, org } from "./catalog.js";
import { discover, online } from "./discovery.js";
const frames = new Set();
async function api(path, raw = false) {
  const headers = {
    Accept: raw
      ? "application/vnd.github.raw+json"
      : "application/vnd.github+json",
  };
  if (process.env.GITHUB_TOKEN)
    headers.Authorization = "Bearer " + process.env.GITHUB_TOKEN;
  const res = await fetch("https://api.github.com/" + path, {
    headers,
    signal: AbortSignal.timeout(20000),
    redirect: "error",
  });
  if (raw && res.status === 404) return "";
  if (!res.ok) throw Error(path + " HTTP " + res.status);
  return raw ? (await res.text()).slice(0, 32768) : res.json();
}
const apps = [];
for (let page = 1; ; page++) {
  const repos = await api(
    "orgs/" + org + "/repos?type=public&per_page=100&page=" + page,
  );
  for (const r of repos.filter(eligible)) {
    const readme = await api("repos/" + org + "/" + r.name + "/readme", true);
    const item = app(r, readme);
    if (item) {
      item.live = await discover(r, readme, api, (url) => online(url, frames));
      apps.push(item);
    }
  }
  if (repos.length < 100) break;
}
apps.sort((a, b) => a.title.localeCompare(b.title, "en"));
console.log(apps.map((x) => [x.name, x.live ? "launch" : "source only"]));
function launch(a) {
  if (!a.live) return "";
  const url = new URL(a.live);
  let mode = 'target="_blank" rel="noopener noreferrer"';
  let label = "Open app in new tab";
  if (a.name === "sunset-run") {
    url.searchParams.set("from", "app-club");
    mode = 'data-return="native"';
    label = "Open app";
  } else if (frames.has(a.live)) {
    mode = 'data-return="toolbar"';
    label = "Open app";
  }
  return `<a class="primary" href="${e(url.href)}" ${mode} aria-label="${label} — ${e(a.title)}">${label}${mode.startsWith("target") ? " ↗" : ""}</a>`;
}
function card(a) {
  const source =
    '<a href="' +
    a.source +
    '" aria-label="View ' +
    e(a.title) +
    ' on GitHub">GitHub ↗</a>';
  return `<article data-category="${a.category}" data-name="${e(a.name)}" data-updated="${e(a.updated)}">
<img src="${a.art}.svg" alt="" width="400" height="210" />
<div class="body"><span class="tag">${a.category}</span><h3>${e(a.title)}</h3>
<p>${e(a.summary)}</p><div class="actions">${launch(a)}${source}</div></div></article>`;
}
await cp("public", "dist", { recursive: true });
const font = "node_modules/@fontsource-variable/nunito/";
await copyFile(
  font + "files/nunito-latin-wght-normal.woff2",
  "dist/nunito.woff2",
);
await copyFile(font + "LICENSE", "dist/font-license.txt");
await writeFile(
  "dist/index.html",
  (await readFile("template.html", "utf8"))

    .replace(
      "FRAME_ORIGINS",
      [...new Set([...frames].map((url) => new URL(url).origin))].join(" ") ||
        "'none'",
    )
    .replace("<!--cards-->", () => apps.map(card).join(""))
    .replace(
      "<!--count-->",
      apps.length + " " + (apps.length === 1 ? "app" : "apps"),
    ),
);
