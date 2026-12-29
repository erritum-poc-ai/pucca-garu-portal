import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { launchModes } from "./launch-fixture.js";

const modifier = process.platform === "darwin" ? "Meta" : "Control";
const modes = Object.fromEntries(launchModes.map((mode) => [mode.id, mode]));
const launchCases = [
  {
    name: "target=_blank Ctrl/Cmd-click isolates the portal opener",
    mode: modes["new-tab"],
    options: { modifiers: [modifier] },
  },
  {
    name: "target=_blank middle-click isolates the portal opener",
    mode: modes["new-tab"],
    options: { button: "middle" },
  },
  {
    name: "toolbar Ctrl/Cmd-click isolates the portal opener",
    mode: modes.toolbar,
    options: { modifiers: [modifier] },
  },
  {
    name: "toolbar middle-click isolates the portal opener",
    mode: modes.toolbar,
    options: { button: "middle" },
  },
  {
    name: "native return Ctrl/Cmd-click isolates the portal opener",
    mode: modes.native,
    options: { modifiers: [modifier] },
  },
  {
    name: "native return middle-click isolates the portal opener",
    mode: modes.native,
    options: { button: "middle" },
  },
];

test("app launches isolate the portal opener", async ({ page }) => {
  await page.goto("/launch-fixture.html");
  for (const mode of launchModes) {
    const link = page.locator(mode.selector);
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute("href", mode.destination);
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }
});

test("source-only cards remain usable without live links", async ({ page }) => {
  await page.goto("/launch-fixture.html");
  const sourceOnly = page.locator('[data-name="pucca-source-only"]');
  await expect(sourceOnly).toHaveCount(1);
  await expect(sourceOnly.locator("a.primary")).toHaveCount(0);
  await expect(
    sourceOnly.getByRole("link", {
      name: "View Source Only Fixture on GitHub",
    }),
  ).toHaveAttribute(
    "href",
    "https://github.com/erritum-poc-ai/pucca-source-only",
  );
});

for (const launchCase of launchCases)
  test(launchCase.name, async ({ page, context }) => {
    await page.goto("/launch-fixture.html");
    const link = page.locator(launchCase.mode.selector);
    await expect(link).toHaveAttribute("href", launchCase.mode.destination);
    const openedPage = context.waitForEvent("page");
    await link.click(launchCase.options);
    const appPage = await openedPage;
    try {
      await expect(
        appPage.getByText(launchCase.mode.marker, { exact: true }),
      ).toBeVisible();
      await expect(appPage).toHaveURL(launchCase.mode.destination);
      expect(await appPage.evaluate(() => window.opener === null)).toBe(true);
    } finally {
      await appPage.close();
    }
  });

for (const width of [320, 1280])
  test("accessible catalog " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: "test-results/" + width + ".png",
      fullPage: true,
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    const scan = async () => {
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(result.violations).toEqual([]);
    };
    await scan();
    await page.keyboard.press("Tab");
    await expect(page.getByText("Skip to apps")).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    const input = page.getByRole("searchbox");
    await expect(input).toBeFocused();
    const cards = page.getByRole("article");
    const total = await cards.count();
    if (total) {
      await input.fill(await cards.first().locator("h3").innerText());
      await expect(cards.first()).toBeVisible();
    }
    await input.fill("zzzzzzz-no-such-app");
    await expect(cards).toHaveCount(0);
    await scan();
    await page.getByRole("button").click();
    await expect(input).toBeFocused();
    await expect(cards).toHaveCount(total);
    await page.getByRole("combobox").selectOption("date");
    const dates = await cards.evaluateAll((nodes) =>
      nodes.map((n) => n.dataset.updated),
    );
    expect(dates).toEqual([...dates].sort().reverse());
    expect(errors).toEqual([]);
  });

const portalOrigin = "http://127.0.0.1:4372";
const appOrigin = "http://127.0.0.1:4373";
const fixtureUrl = portalOrigin + "/toolbar-fixture/";
const fixtures = [
  {
    name: "same-origin",
    title: "Same-origin fixture",
    href: portalOrigin + "/toolbar-fixture/apps/same-origin",
    marker: "same-origin app",
    downloadName: "same-origin-fixture.txt",
    downloadContents: "same-origin download\n",
    width: 320,
  },
  {
    name: "cross-origin",
    title: "Cross-origin fixture",
    href: appOrigin + "/cross-origin",
    marker: "cross-origin app",
    downloadName: "cross-origin-fixture.txt",
    downloadContents: "cross-origin download\n",
    width: 1280,
  },
];

async function openFixture(page, fixture) {
  await page.goto(fixtureUrl);
  const input = page.getByRole("searchbox");
  await input.fill(fixture.title);
  await page.getByRole("combobox").selectOption("date");
  const app = page.getByRole("link", {
    name: "Open app — " + fixture.title,
    exact: true,
  });
  await app.click();
  return { app, input };
}

async function expectIsolatedApp(page, fixture) {
  const iframe = page.locator("iframe");
  await expect(iframe).toHaveAttribute("sandbox", "allow-scripts");
  await expect(iframe).toHaveAttribute("src", fixture.href);
  const frame = page.frameLocator("iframe");
  await expect(frame.getByTestId("destination-marker")).toHaveText(
    fixture.marker,
  );
  await expect(frame.locator("#script-status")).toHaveText("executed");
  await expect(frame.locator("#parent-read")).toHaveText("SecurityError");
  const parentWrite = await page
    .locator("html")
    .getAttribute("data-iframe-write");
  expect(parentWrite).toBeNull();
  return frame;
}

async function downloadContents(download) {
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

for (const fixture of fixtures) {
  test(
    fixture.name + " toolbar launch is isolated and closes",
    async ({ page }) => {
      await page.setViewportSize({ width: fixture.width, height: 760 });
      const { app, input } = await openFixture(page, fixture);
      const exit = page.getByRole("button", { name: "Back to portal" });
      await expect(exit).toBeInViewport();
      await expectIsolatedApp(page, fixture);

      const popupPromise = page.waitForEvent("popup");
      await page.getByRole("link", { name: "New tab for this app" }).click();
      const popup = await popupPromise;
      await expect(popup).toHaveURL(fixture.href);
      await expect(popup.getByTestId("destination-marker")).toHaveText(
        fixture.marker,
      );
      expect(await popup.evaluate(() => window.opener === null)).toBe(true);
      const downloadPromise = popup.waitForEvent("download");
      await popup.getByRole("link", { name: "Download fixture" }).click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe(fixture.downloadName);
      expect(await downloadContents(download)).toBe(fixture.downloadContents);

      await popup.close();

      const scan = await new AxeBuilder({ page })
        .include("#viewer")
        .exclude("iframe")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(scan.violations).toEqual([]);
      await exit.click();
      await expect(page.locator("iframe")).toHaveCount(0);
      await expect(page.locator("dialog")).not.toBeVisible();
      await expect(input).toHaveValue(fixture.title);
      await expect(page.getByRole("combobox")).toHaveValue("date");
      await expect(app).toBeFocused();
      await expect(page).toHaveURL(fixtureUrl);
    },
  );

  test(fixture.name + " browser Back restores catalog", async ({ page }) => {
    const { app, input } = await openFixture(page, fixture);
    await expectIsolatedApp(page, fixture);
    await page.goBack();
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page.locator("dialog")).not.toBeVisible();
    await expect(input).toHaveValue(fixture.title);
    await expect(page.getByRole("combobox")).toHaveValue("date");
    await expect(app).toBeFocused();
    await expect(page).toHaveURL(fixtureUrl);
  });
}

test("cross-origin navigation stays isolated in the same iframe", async ({
  page,
}) => {
  const fixture = fixtures[1];
  await openFixture(page, fixture);
  await expectIsolatedApp(page, fixture);
  const iframe = page.locator("iframe");
  await iframe.evaluate((element) => {
    element.dataset.navigationIdentity = "original-frame";
  });

  await page
    .frameLocator("iframe")
    .getByRole("link", { name: "Navigate to portal origin" })
    .click();

  const destination = page.frameLocator("iframe");
  await expect(destination.getByTestId("destination-marker")).toHaveText(
    "portal-origin destination",
  );
  await expect(destination.locator("#script-status")).toHaveText("executed");
  await expect(destination.locator("#parent-read")).toHaveText("SecurityError");
  await expect(iframe).toHaveAttribute(
    "data-navigation-identity",
    "original-frame",
  );
  await expect(iframe).toHaveAttribute("sandbox", "allow-scripts");
  await expect(iframe).toHaveAttribute("src", fixture.href);
  const embeddedFrame = page
    .frames()
    .find((frame) => frame.parentFrame() === page.mainFrame());
  expect(embeddedFrame?.url()).toBe(
    portalOrigin + "/toolbar-fixture/apps/portal-destination",
  );
  const parentWrite = await page
    .locator("html")
    .getAttribute("data-iframe-write");
  expect(parentWrite).toBeNull();
});
