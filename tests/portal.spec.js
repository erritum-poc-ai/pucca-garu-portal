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

for (const width of [320, 1280])
  test("exit restores catalog " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.goto("/");
    const link = page.locator('[data-return="toolbar"]').first();
    test.skip(!(await link.count()), "No embeddable app in this build");
    const title = await link
      .locator("xpath=ancestor::article")
      .locator("h3")
      .innerText();
    const input = page.getByRole("searchbox");
    await input.fill(title);
    await page.getByRole("combobox").selectOption("date");
    const app = page.getByRole("link", {
      name: "Open app — " + title,
      exact: true,
    });
    await page.route(await app.getAttribute("href"), (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><html lang="en"><title>Example</title><main>Test app</main></html>',
      }),
    );
    await app.click();
    const exit = page.getByRole("button", { name: "Back to portal" });
    await expect(exit).toBeInViewport();
    await expect(
      page.frameLocator("iframe").getByText("Test app"),
    ).toBeVisible();
    const scan = await new AxeBuilder({ page })
      .include("#viewer")
      .exclude("iframe")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(scan.violations).toEqual([]);
    await exit.click();
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(input).toHaveValue(title);
    await expect(page.getByRole("combobox")).toHaveValue("date");
    await expect(app).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
    await app.click();
    await page.goBack();
    await expect(page.locator("dialog")).not.toBeVisible();
    await expect(app).toBeFocused();
  });
