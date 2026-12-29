import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { card } from "../render.js";
import { launchFrames, launchModes } from "./launch-fixture.js";

const assets = new Map();
for (const entry of await readdir("dist", { withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const mime = {
    html: "text/html",
    css: "text/css",
    js: "text/javascript",
    svg: "image/svg+xml",
    woff2: "font/woff2",
  }[entry.name.split(".").pop()];
  if (mime)
    assets.set("/" + entry.name, {
      mime,
      data: await readFile("dist/" + entry.name),
    });
}

const launchFixture = (await readFile("template.html", "utf8"))
  .replace(
    "FRAME_ORIGINS",
    [...new Set([...launchFrames].map((url) => new URL(url).origin))].join(
      " ",
    ) || "'none'",
  )
  .replace("<!--cards-->", () =>
    launchModes.map((mode) => card(mode.app, launchFrames)).join(""),
  )
  .replace("<!--count-->", launchModes.length + " apps");
assets.set("/launch-fixture.html", {
  mime: "text/html",
  data: launchFixture,
});
for (const mode of launchModes)
  assets.set(new URL(mode.app.live).pathname, {
    mime: "text/html",
    data: `<!doctype html><html lang="en"><title>Launch destination</title><main>${mode.marker}</main></html>`,
  });

createServer((req, res) => {
  const asset = assets.get(
    req.url === "/" ? "/index.html" : req.url.split("?")[0],
  );
  if (!asset) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "Content-Type": asset.mime });
  res.end(asset.data);
}).listen(4372, "127.0.0.1");
