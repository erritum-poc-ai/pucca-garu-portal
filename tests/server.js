import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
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
