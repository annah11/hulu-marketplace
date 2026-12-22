import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { LoginForm, RegisterForm } from "@/components/forms/auth-forms";
import { mockFetch, renderWithProviders } from "./render";
import { routerMock } from "./setup";

const signedOut = [
  { method: "POST", path: "/auth/refresh", status: 401, body: { code: "UNAUTHORIZED", message: "No session" } },
  { path: "/settings/public", body: { deliveryFeeCents: 15000, freeDeliveryThresholdCents: 200000 } },
];

describe("LoginForm", () => {
  it("validates on the client before calling the API", async () => {
    const { calls } = mockFetch(signedOut);
    renderWithProviders(<LoginForm />);
    await userEvent.type(screen.getByLabelText("Email"), "not-an-email");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith("/auth/login"))).toBe(false);
  });

  it("shows the API's error for wrong credentials", async () => {
    mockFetch([...signedOut, { method: "POST", path: "/auth/login", status: 401, body: { code: "UNAUTHORIZED", message: "Incorrect email or password" } }]);
    renderWithProviders(<LoginForm />);
    await userEvent.type(screen.getByLabelText("Email"), "sara@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "wrong-pass1");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    // A credential error is not tied to one field: the user stays on the form (a toast shows the message).
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).not.toBeDisabled());
    expect(routerMock.replace).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Password")).toHaveValue("wrong-pass1");
  });

  it("signs in through the cookie flow and redirects", async () => {
    const { calls } = mockFetch([
      ...signedOut,
      { method: "POST", path: "/auth/login", body: { user: { id: "u1", name: "Sara", email: "sara@example.com", role: "BUYER", preferredLanguage: "EN" }, accessToken: "tok" } },
    ]);
    renderWithProviders(<LoginForm />);
    await userEvent.type(screen.getByLabelText("Email"), "sara@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "Secret123");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/"));
    const login = calls.find((c) => c.url.endsWith("/auth/login"))!;
    expect(login.headers["X-Mnalesh-Client"]).toBe("web");
    expect(login.body).toEqual({ email: "sara@example.com", password: "Secret123" });
  });
});

describe("RegisterForm", () => {
  it("enforces the shared password and phone rules", async () => {
    mockFetch(signedOut);
    renderWithProviders(<RegisterForm />);
    await userEvent.type(screen.getByLabelText("Full name"), "Sara Mohammed");
    await userEvent.type(screen.getByLabelText("Email"), "sara@example.com");
    await userEvent.type(screen.getByLabelText("Phone (optional)"), "12345");
    await userEvent.type(screen.getByLabelText("Password"), "short");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    const alerts = await screen.findAllByRole("alert");
    expect(alerts.length).toBeGreaterThanOrEqual(2);
  });

  it("places server-side field errors on the right input", async () => {
    mockFetch([...signedOut, { method: "POST", path: "/auth/register", status: 409, body: { code: "CONFLICT", message: "Email taken", details: [{ path: "email", message: "An account with this email already exists" }] } }]);
    renderWithProviders(<RegisterForm />);
    await userEvent.type(screen.getByLabelText("Full name"), "Sara Mohammed");
    await userEvent.type(screen.getByLabelText("Email"), "sara@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "Secret1234");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("An account with this email already exists")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
  });
});
