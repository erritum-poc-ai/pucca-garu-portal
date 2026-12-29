import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { card as launchCard } from "../render.js";
import { launchFrames, launchModes, sourceOnlyApp } from "./launch-fixture.js";

const portalOrigin = "http://127.0.0.1:4372";
const appOrigin = "http://127.0.0.1:4373";
const fixtureRoot = "/toolbar-fixture/";
const mimeTypes = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  svg: "image/svg+xml",
  woff2: "font/woff2",
};

async function loadAssets(directory) {
  const loaded = new Map();
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const mime = mimeTypes[entry.name.split(".").pop()];
    if (mime)
      loaded.set("/" + entry.name, {
        mime,
        data: await readFile(directory + "/" + entry.name),
      });
  }
  return loaded;
}

const assets = await loadAssets("dist");
const launchApps = [...launchModes.map((mode) => mode.app), sourceOnlyApp];
const launchFixture = (await readFile("template.html", "utf8"))
  .replace(
    "FRAME_ORIGINS",
    [...new Set([...launchFrames].map((url) => new URL(url).origin))].join(
      " ",
    ) || "'none'",
  )
  .replace("<!--cards-->", () =>
    launchApps.map((app) => launchCard(app, launchFrames)).join(""),
  )
  .replace("<!--count-->", launchApps.length + " apps");
assets.set("/launch-fixture.html", {
  mime: "text/html",
  data: launchFixture,
});
for (const mode of launchModes)
  assets.set(new URL(mode.app.live).pathname, {
    mime: "text/html",
    data: `<!doctype html><html lang="en"><title>Launch destination</title><main>${mode.marker}</main></html>`,
  });

const fixtureAssets = await loadAssets("public");
const fixtureApps = [
  {
    name: "same-origin-fixture",
    title: "Same-origin fixture",
    updated: "2026-01-01",
    href: portalOrigin + fixtureRoot + "apps/same-origin",
  },
  {
    name: "cross-origin-fixture",
    title: "Cross-origin fixture",
    updated: "2026-01-02",
    href: appOrigin + "/cross-origin",
  },
];

function card(app) {
  return `<article data-category="Games" data-name="${app.name}" data-updated="${app.updated}">
<img src="default.svg" alt="" width="400" height="210" />
<div class="body"><span class="tag">Games</span><h3>${app.title}</h3>
<p>Deterministic local toolbar fixture.</p><div class="actions"><a class="primary" href="${app.href}" data-return="toolbar" aria-label="Open app — ${app.title}">Open app</a><a href="${app.href}">Fixture source ↗</a></div></div></article>`;
}

const fixturePage = (await readFile("template.html", "utf8"))
  .replace("FRAME_ORIGINS", portalOrigin + " " + appOrigin)
  .replace("<!--cards-->", fixtureApps.map(card).join(""))
  .replace("<!--count-->", fixtureApps.length + " apps");

function appPage({ marker, download, navigate }) {
  const navigation = navigate
    ? `<a href="${navigate}">Navigate to portal origin</a>`
    : "";
  return `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${marker}</title></head>
  <body>
    <main data-testid="destination-marker">${marker}</main>
    <p id="script-status">not executed</p>
    <p id="parent-read">not attempted</p>
    <a href="${download}" download>Download fixture</a>
    ${navigation}
    <script>
      document.querySelector("#script-status").textContent = "executed";
      try {
        const parentRoot = parent.document.documentElement;
        parentRoot.dataset.iframeWrite = ${JSON.stringify(marker)};
        document.querySelector("#parent-read").textContent = "allowed";
      } catch (error) {
        document.querySelector("#parent-read").textContent = error.name;
      }
    </script>
  </body>
</html>`;
}

function send(res, status, mime, data, headers = {}) {
  res.writeHead(status, { "Content-Type": mime, ...headers });
  res.end(data);
}

function sendAsset(res, asset) {
  if (!asset) {
    send(res, 404, "text/plain; charset=utf-8", "Not found");
    return;
  }
  send(res, 200, asset.mime, asset.data);
}

await new Promise((resolve) => {
  createServer((req, res) => {
    const path = req.url.split("?")[0];
    if (path === "/cross-origin") {
      send(
        res,
        200,
        mimeTypes.html,
        appPage({
          marker: "cross-origin app",
          download: appOrigin + "/cross-origin.txt",
          navigate: portalOrigin + fixtureRoot + "apps/portal-destination",
        }),
      );
      return;
    }
    if (path === "/cross-origin.txt") {
      send(res, 200, "text/plain; charset=utf-8", "cross-origin download\n", {
        "Content-Disposition":
          'attachment; filename="cross-origin-fixture.txt"',
      });
      return;
    }
    send(res, 404, "text/plain; charset=utf-8", "Not found");
  }).listen(4373, "127.0.0.1", resolve);
});

createServer((req, res) => {
  const path = req.url.split("?")[0];
  if (path === fixtureRoot) {
    send(res, 200, mimeTypes.html, fixturePage);
    return;
  }
  if (path === fixtureRoot + "apps/same-origin") {
    send(
      res,
      200,
      mimeTypes.html,
      appPage({
        marker: "same-origin app",
        download: portalOrigin + fixtureRoot + "apps/same-origin.txt",
      }),
    );
    return;
  }
  if (path === fixtureRoot + "apps/portal-destination") {
    send(
      res,
      200,
      mimeTypes.html,
      appPage({
        marker: "portal-origin destination",
        download: portalOrigin + fixtureRoot + "apps/portal-destination.txt",
      }),
    );
    return;
  }
  if (path === fixtureRoot + "apps/same-origin.txt") {
    send(res, 200, "text/plain; charset=utf-8", "same-origin download\n", {
      "Content-Disposition": 'attachment; filename="same-origin-fixture.txt"',
    });
    return;
  }
  if (path.startsWith(fixtureRoot)) {
    const assetPath = "/" + path.slice(fixtureRoot.length);
    sendAsset(res, fixtureAssets.get(assetPath) || assets.get(assetPath));
    return;
  }
  sendAsset(res, assets.get(path === "/" ? "/index.html" : path));
}).listen(4372, "127.0.0.1");
