import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
createServer(async (req, res) => {
  const path = req.url === "/" ? "/index.html" : req.url;
  const mime = {
    html: "text/html",
    css: "text/css",
    js: "text/javascript",
    svg: "image/svg+xml",
    woff2: "font/woff2",
  }[path.split(".").pop()];
  try {
    if (!/^\/[a-z]+\.[a-z0-9]+$/.test(path) || !mime) throw Error();
    const data = await readFile("dist" + path);
    res.writeHead(200, { "Content-Type": mime });
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
}).listen(4372, "127.0.0.1");
