import { expect, test } from "@playwright/test";
import { buyViaSearch, registerBuyer } from "./helpers";

test("a cancelled Chapa payment never marks the order paid, and the buyer can retry", async ({ page }) => {
  await registerBuyer(page, "Abebe Kebede");
  await page.goto("/");
  await buyViaSearch(page, "buna", "Yirgacheffe");
  await page.locator("#cancel").click();

  await page.waitForURL(/\/checkout\/result/);
  await expect(page.getByRole("heading", { name: "Payment not completed" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try payment again" })).toBeVisible();

  await page.getByRole("link", { name: "View order" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Awaiting payment");
  await expect(page.getByRole("button", { name: "Pay now" })).toBeVisible();

  // Retry succeeds with a fresh tx_ref.
  await page.getByRole("button", { name: "Pay now" }).click();
  await page.waitForURL(/localhost:4400\/checkout\//);
  await page.locator("#pay").click();
  await expect(page.getByRole("heading", { name: "Payment confirmed" })).toBeVisible();
});

test("visiting the result page with a forged reference does not confirm anything", async ({ page }) => {
  await registerBuyer(page, "Forged Ref");
  await page.goto("/checkout/result?tx_ref=MNL-FAKE-00000000");
  await expect(page.getByRole("heading", { name: "Payment confirmed" })).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: "Something went wrong" })).toContainText(/not found/i);
});
