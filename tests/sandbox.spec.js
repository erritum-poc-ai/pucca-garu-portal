import { expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";

let appServer;
let portalServer;
let appOrigin;
let portalOrigin;
let template;
const assets = new Map();
const downloadAttempts = new Set();

function send(response, status, type, body, headers = {}) {
  response.writeHead(status, { "Content-Type": type, ...headers });
  response.end(body);
}

function sendDownload(url, response) {
  const name = url.searchParams.get("case");
  if (!name) return false;
  downloadAttempts.add(name);
  send(response, 200, "text/plain", name + " fixture download\n", {
    "Content-Disposition": `attachment; filename="${name}-fixture.txt"`,
  });
  return true;
}

function appPage(name, downloadUrl, navigateUrl) {
  return `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>${name} fixture</title></head>
  <body>
    <main data-testid="marker">${name}</main>
    <p data-testid="script">pending</p>
    <p data-testid="parent-read">pending</p>
    <p data-testid="opener">pending</p>
    <a href="${downloadUrl}" download>Download fixture</a>
    ${navigateUrl ? `<a href="${navigateUrl}">Navigate to portal origin</a>` : ""}
    <script>
      document.querySelector('[data-testid="script"]').textContent = "ran";
      let parentRead = "allowed";
      try {
        void parent.document.title;
      } catch (error) {
        parentRead = error.name;
      }
      document.querySelector('[data-testid="parent-read"]').textContent = parentRead;
      document.querySelector('[data-testid="opener"]').textContent =
        window.opener === null ? "null" : "present";
    </script>
  </body>
</html>`;
}

function card(name, title, href, updated, art) {
  return `<article data-category="Games" data-name="${name}" data-updated="${updated}">
  <img src="/${art}" alt="" width="400" height="210" />
  <div class="body"><span class="tag">Games</span><h3>${title}</h3>
  <p>Local sandbox fixture.</p><div class="actions">
  <a class="primary" href="${href}" data-return="toolbar" aria-label="Open app — ${title}">Open app</a>
  </div></div></article>`;
}

function portalPage() {
  const cards = [
    card(
      "same-origin",
      "Same Origin App",
      `${portalOrigin}/app/same`,
      "2026-01-01",
      "dojo.svg",
    ),
    card(
      "cross-origin",
      "Cross Origin App",
      `${appOrigin}/app/cross`,
      "2026-02-01",
      "playroom.svg",
    ),
  ].join("");
  return template
    .replace("FRAME_ORIGINS", `'self' ${appOrigin}`)
    .replace("<!--cards-->", cards)
    .replace("<!--count-->", "2 apps");
}

function handlePortal(request, response) {
  const url = new URL(request.url, portalOrigin);
  if (url.pathname === "/") {
    send(response, 200, "text/html", portalPage());
    return;
  }
  if (url.pathname === "/app/same") {
    send(
      response,
      200,
      "text/html",
      appPage("same", `${portalOrigin}/download?case=same`),
    );
    return;
  }
  if (url.pathname === "/app/navigated") {
    send(
      response,
      200,
      "text/html",
      appPage("navigated", `${portalOrigin}/download?case=navigated`),
    );
    return;
  }
  if (url.pathname === "/download" && sendDownload(url, response)) return;
  const asset = assets.get(url.pathname);
  if (asset) {
    send(response, 200, asset.type, asset.body);
    return;
  }
  send(response, 404, "text/plain", "Not found");
}

function handleApp(request, response) {
  const url = new URL(request.url, appOrigin);
  if (url.pathname === "/app/cross") {
    send(
      response,
      200,
      "text/html",
      appPage(
        "cross",
        `${appOrigin}/download?case=cross`,
        `${portalOrigin}/app/navigated`,
      ),
    );
    return;
  }
  if (url.pathname === "/download" && sendDownload(url, response)) return;
  send(response, 404, "text/plain", "Not found");
}

async function listen(server) {
  await new Promise((resolve, reject) => {
    const failed = (error) => reject(error);
    server.once("error", failed);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", failed);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Fixture server did not receive a TCP port");
  return `http://127.0.0.1:${address.port}`;
}

async function close(server) {
  if (!server) return;
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

test.beforeAll(async () => {
  template = await readFile("template.html", "utf8");
  for (const entry of await readdir("public", { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const type = {
      css: "text/css",
      js: "text/javascript",
      svg: "image/svg+xml",
    }[entry.name.split(".").pop()];
    if (type)
      assets.set("/" + entry.name, {
        type,
        body: await readFile("public/" + entry.name),
      });
  }
  appServer = createServer(handleApp);
  appOrigin = await listen(appServer);
  portalServer = createServer(handlePortal);
  portalOrigin = await listen(portalServer);
});

test.afterAll(async () => {
  await Promise.all([close(portalServer), close(appServer)]);
});

const fixtures = [
  {
    name: "same",
    title: "Same Origin App",
    href: () => `${portalOrigin}/app/same`,
  },
  {
    name: "cross",
    title: "Cross Origin App",
    href: () => `${appOrigin}/app/cross`,
  },
];

for (const fixture of fixtures)
  test(`${fixture.name}-origin apps keep downloads outside the sandbox`, async ({
    context,
    page,
  }) => {
    await page.goto(portalOrigin);
    const launch = page.getByRole("link", {
      name: `Open app — ${fixture.title}`,
    });
    await launch.click();

    const iframe = page.locator("iframe");
    const frame = page.frameLocator("iframe");
    await expect(iframe).toHaveAttribute("sandbox", "allow-scripts");
    await expect(frame.getByTestId("marker")).toHaveText(fixture.name);
    await expect(frame.getByTestId("script")).toHaveText("ran");
    await expect(frame.getByTestId("parent-read")).toHaveText("SecurityError");

    downloadAttempts.delete(fixture.name);
    let observedDownload = null;
    const observeDownload = (download) => {
      observedDownload = download;
    };
    page.on("download", observeDownload);
    await frame.getByRole("link", { name: "Download fixture" }).click();
    await expect.poll(() => downloadAttempts.has(fixture.name)).toBe(true);
    await page.waitForTimeout(500);
    page.off("download", observeDownload);
    expect(observedDownload).toBeNull();

    const newTab = page.getByRole("link", {
      name: "New tab for this app",
    });
    await expect(newTab).toHaveAttribute("href", fixture.href());
    const popupPromise = context.waitForEvent("page");
    await newTab.click();
    const popup = await popupPromise;
    await popup.waitForLoadState("domcontentloaded");
    expect(popup.url()).toBe(fixture.href());
    await expect(popup.getByTestId("opener")).toHaveText("null");

    const downloadPromise = popup.waitForEvent("download");
    await popup.getByRole("link", { name: "Download fixture" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(`${fixture.name}-fixture.txt`);
    expect(await readFile(await download.path(), "utf8")).toBe(
      `${fixture.name} fixture download\n`,
    );
    await popup.close();
  });

test("close and Back preserve catalog state and focus", async ({ page }) => {
  await page.goto(portalOrigin);
  const input = page.getByRole("searchbox");
  const sort = page.getByRole("combobox");
  await input.fill("Same Origin App");
  await sort.selectOption("date");
  const launch = page.getByRole("link", { name: "Open app — Same Origin App" });

  await launch.click();
  await page.getByRole("button", { name: "Back to portal" }).click();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(input).toHaveValue("Same Origin App");
  await expect(sort).toHaveValue("date");
  await expect(launch).toBeFocused();
  await expect(page).toHaveURL(portalOrigin + "/");

  await launch.click();
  await page.goBack();
  await expect(page.locator("dialog")).not.toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(input).toHaveValue("Same Origin App");
  await expect(sort).toHaveValue("date");
  await expect(launch).toBeFocused();
});

test("cross-origin navigation keeps the portal origin opaque", async ({
  page,
}) => {
  await page.goto(portalOrigin);
  await page.getByRole("link", { name: "Open app — Cross Origin App" }).click();
  const iframe = page.locator("iframe");
  const frame = page.frameLocator("iframe");
  await frame.getByRole("link", { name: "Navigate to portal origin" }).click();

  await expect(frame.getByTestId("marker")).toHaveText("navigated");
  const childFrame = page
    .frames()
    .find((candidate) => candidate !== page.mainFrame());
  expect(childFrame.url()).toBe(`${portalOrigin}/app/navigated`);
  await expect(frame.getByTestId("parent-read")).toHaveText("SecurityError");
  await expect(iframe).toHaveAttribute("sandbox", "allow-scripts");
});
