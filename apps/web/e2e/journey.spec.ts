import { expect, test } from "@playwright/test";
import { buyViaSearch, DEMO_PASSWORD, login, registerBuyer, SELLER_EMAIL } from "./helpers";

/**
 * The full marketplace journey on real services:
 *  1 register → 2 search (Latin-typed Amharic) → 3 product page → 4 add to cart → 5 checkout →
 *  6 pay on Chapa → 7 server-verified success → 8 order history → 9 seller sees the paid order →
 *  10 seller ships → 11 buyer confirms delivery → 12 buyer reviews.
 */
test("buyer and seller complete an order end to end", async ({ page, browser }) => {
  // 1. Register
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Shop Ethiopia");
  await registerBuyer(page);

  // 2–6. "chama" (ጫማ, shoes) finds the leather sandals; buy them through Chapa.
  await page.goto("/");
  await buyViaSearch(page, "chama", "Leather Sandals");
  await page.locator("#pay").click();

  // 7. The result page asks the API to verify with Chapa before showing success.
  await page.waitForURL(/\/checkout\/result\?tx_ref=MNL-/);
  await expect(page.getByRole("heading", { name: "Payment confirmed" })).toBeVisible();

  // 8. Order history
  await page.getByRole("link", { name: "View order" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Paid");
  const orderNumber = (await page.getByRole("heading", { level: 1 }).textContent())!.match(/#(MN[\w-]+)/)![1]!;
  await page.goto("/orders");
  await expect(page.getByText(`#${orderNumber}`)).toBeVisible();

  // 9–10. Seller sees the paid order and ships it.
  const sellerContext = await browser.newContext();
  const seller = await sellerContext.newPage();
  await login(seller, SELLER_EMAIL, DEMO_PASSWORD, "/seller/orders");
  await expect(seller.getByText(`#${orderNumber}`)).toBeVisible();
  const card = seller.locator("li", { hasText: `#${orderNumber}` }).first();
  await card.getByRole("button", { name: "Mark shipped" }).click();
  await seller.getByLabel(/Tracking/).fill("Zemen courier ref 42");
  await seller.getByRole("button", { name: "Confirm" }).click();
  await expect(seller.getByText(/Leather Sandals: shipped/)).toBeVisible();
  await sellerContext.close();

  // 11. Buyer confirms delivery.
  await page.goto("/orders");
  await page.getByText(`#${orderNumber}`).click();
  await expect(page.getByText("Zemen courier ref 42")).toBeVisible();
  await page.getByRole("button", { name: "I received my order" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Delivered");

  // 12. Review the delivered item.
  await page.getByRole("button", { name: "Write a review" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Great quality, fast delivery.");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Reviewed").first()).toBeVisible();
});
