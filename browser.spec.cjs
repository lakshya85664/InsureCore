const { test, expect } = require("@playwright/test");
const { createHmac } = require("node:crypto");
test.use({
  launchOptions: process.env.CHROME
    ? { executablePath: process.env.CHROME }
    : {},
});
test("sign in, quote, filter and sign out", async ({ page }) => {
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:18112");
  await page.getByLabel("Account", { exact: true }).fill("maya");
  await page
    .getByLabel("Password", { exact: true })
    .fill(
      createHmac("sha256", process.env.MASTER)
        .update("maya")
        .digest("hex")
        .slice(0, 20),
    );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByTestId("quote-0").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm", exact: true })
    .click();
  await expect(page.getByTestId("feedback")).toContainText("Saved");
  await page.getByLabel("Search records").fill("quoted");
  await expect(page.locator('[data-testid^="policy-"]').first()).toContainText(
    "12,500",
  );
  for (const width of [1360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: "evidence/batch02/portal-" + width + ".png",
      fullPage: true,
    });
  }
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByLabel("Account", { exact: true })).toBeVisible();
});
test("administrator sees delivery pipeline and risk data", async ({ page }) => {
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:18112");
  await page.getByLabel("Account", { exact: true }).fill("admin");
  await page
    .getByLabel("Password", { exact: true })
    .fill(
      createHmac("sha256", process.env.MASTER)
        .update("admin")
        .digest("hex")
        .slice(0, 20),
    );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("button", { name: /Reports$/ }).click();
  await expect(page.getByTestId("operations")).toContainText(
    "Confirmed payments",
  );
  await expect(page.getByTestId("operations")).toContainText("Claim #");
  await page.screenshot({
    path: "evidence/batch02/operations.png",
    fullPage: true,
  });
});
