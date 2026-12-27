import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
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
