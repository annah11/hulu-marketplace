import { expect, type Page } from "@playwright/test";

export const API = "http://localhost:4100/api/v1";
export const DEMO_PASSWORD = "Mnalesh2026!";
export const SELLER_EMAIL = "alem.fashion@mnalesh.local";

export const uniqueEmail = (tag: string) => `${tag}.${Date.now()}.${Math.floor(Math.random() * 1e4)}@e2e.mnalesh.local`;

export async function registerBuyer(page: Page, name = "Selam Bekele") {
  const email = uniqueEmail("buyer");
  await page.goto("/register");
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Phone (optional)").fill("0911000111");
  await page.getByLabel("Password").fill("Buyer2026pass");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("button", { name: new RegExp(`Account: ${name}`) })).toBeVisible();
  return { email, password: "Buyer2026pass" };
}

export async function login(page: Page, email: string, password: string, next = "/") {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

/** Search → product → add to cart → checkout with a new address → land on the (stub) Chapa page. */
export async function buyViaSearch(page: Page, query: string, productName: string) {
  await page.getByRole("combobox", { name: "Search products" }).first().fill(query);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/products\\?q=${query}`));
  await page.getByRole("link", { name: productName }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: productName })).toBeVisible();
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await expect(page.getByText("Added to cart").first()).toBeVisible();
  await page.goto("/cart");
  await page.getByRole("link", { name: "Proceed to checkout" }).click();
  await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();
  await page.getByLabel("Full name", { exact: true }).fill("Selam Bekele");
  await page.getByLabel("Phone", { exact: true }).fill("0911000111");
  await page.getByLabel("City", { exact: true }).fill("Addis Ababa");
  await page.getByLabel("Street, house number or landmark").fill("Bole, near Edna Mall");
  await page.getByRole("button", { name: /Place order/ }).click();
  await page.waitForURL(/localhost:4400\/checkout\//);
  await expect(page.getByRole("heading", { name: "Chapa test checkout" })).toBeVisible();
}
