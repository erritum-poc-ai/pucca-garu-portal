import { cp, copyFile, readFile, writeFile } from "node:fs/promises";
import { app, eligible, escape as e, org } from "./catalog.js";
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
    const item =
      app(r) ||
      app(r, await api("repos/" + org + "/" + r.name + "/readme", true));
    if (item) apps.push(item);
  }
  if (repos.length < 100) break;
}
apps.sort((a, b) => a.title.localeCompare(b.title, "en"));
console.log(apps.map((x) => x.name));
function card(a) {
  const source =
    '<a href="' +
    a.source +
    '" aria-label="View ' +
    e(a.title) +
    ' on GitHub">GitHub ↗</a>';
  return `<article data-category="${a.category}" data-name="${e(a.name)}" data-updated="${e(a.updated)}">
<img src="${a.art}.svg" alt="" width="400" height="210">
<div class="body"><span class="tag">${a.category}</span><h3>${e(a.title)}</h3>
<p>${e(a.summary)}</p><div class="actions">${a.live ? '<a class="primary" href="' + e(a.live) + '" aria-label="Open ' + e(a.title) + '">Open app ↗</a>' : ""}${source}</div></div></article>`;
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
    .replaceAll(" />", ">")
    .replace("<!--cards-->", () => apps.map(card).join(""))
    .replace(
      "<!--count-->",
      apps.length + " " + (apps.length === 1 ? "app" : "apps"),
    ),
);
