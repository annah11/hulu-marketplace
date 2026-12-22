import { expect, test } from "@playwright/test";
import { API, registerBuyer } from "./helpers";

test("signed-out visitors are sent to sign in for account pages", async ({ page }) => {
  for (const path of ["/orders", "/profile", "/checkout", "/seller", "/admin"]) {
    await page.goto(path);
    await page.waitForURL(/\/login\?next=/);
    expect(new URL(page.url()).searchParams.get("next")).toBe(path);
  }
});

test("a buyer cannot use the admin or seller consoles (UI and API)", async ({ page, request }) => {
  const { email, password } = await registerBuyer(page, "Curious Buyer");
  await page.goto("/admin");
  await expect(page.getByText("You don’t have access to this page.")).toBeVisible();
  await page.goto("/seller");
  await expect(page.getByText("You don’t have access to this page.")).toBeVisible();

  // The API enforces the same rules regardless of the UI.
  const login = await request.post(`${API}/auth/login`, { data: { email, password } });
  const { data } = await login.json();
  const auth = { Authorization: `Bearer ${data.accessToken}` };
  expect((await request.get(`${API}/admin/stats`, { headers: auth })).status()).toBe(403);
  expect((await request.get(`${API}/seller/dashboard`, { headers: auth })).status()).toBe(403);
  expect((await request.get(`${API}/admin/stats`)).status()).toBe(401);
});

test("login rejects a wrong password with a visible error", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("nobody@e2e.mnalesh.local");
  await page.getByLabel("Password").fill("WrongPass123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(/incorrect email or password/i)).toBeVisible();
});
