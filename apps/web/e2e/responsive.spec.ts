import { expect, test } from "@playwright/test";

test("mobile layout: bottom navigation, search overlay and Amharic search", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Mobile" });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link", { name: "Cart" })).toBeVisible();

  await page.getByRole("button", { name: "Search products" }).click();
  const search = page.getByRole("combobox", { name: "Search products" }).first();
  await search.fill("ጫማ");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/products\?q=/);
  await expect(page.getByRole("link", { name: "Leather Sandals" }).first()).toBeVisible();

  // No horizontal overflow on a phone-width viewport.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("language toggle switches the interface to Amharic", async ({ page }) => {
  await page.goto("/products");
  await page.locator("button:visible", { hasText: "አማ" }).first().click();
  await expect(page.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "ጋሪ" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "am");
});
