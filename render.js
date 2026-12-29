import { escape as e } from "./catalog.js";

export function launch(a, frames) {
  if (!a.live) return "";
  const url = new URL(a.live);
  if (url.origin === "https://pucca-garu-portal.pages.dev") return "";
  let mode = 'target="_blank"';
  let label = "Open app in new tab";
  if (a.name === "sunset-run") {
    url.searchParams.set("from", "app-club");
    mode = 'data-return="native"';
    label = "Open app";
  } else if (frames.has(a.live)) {
    mode = 'data-return="toolbar"';
    label = "Open app";
  }
  return `<a class="primary" href="${e(url.href)}" ${mode} rel="noopener noreferrer" aria-label="${label} — ${e(a.title)}">${label}${mode.startsWith("target") ? " ↗" : ""}</a>`;
}

export function card(a, frames) {
  const source =
    '<a href="' +
    a.source +
    '" aria-label="View ' +
    e(a.title) +
    ' on GitHub">GitHub ↗</a>';
  return `<article data-category="${a.category}" data-name="${e(a.name)}" data-updated="${e(a.updated)}">
<img src="${a.art}.svg" alt="" width="400" height="210" />
<div class="body"><span class="tag">${a.category}</span><h3>${e(a.title)}</h3>
<p>${e(a.summary)}</p><div class="actions">${launch(a, frames)}${source}</div></div></article>`;
}
