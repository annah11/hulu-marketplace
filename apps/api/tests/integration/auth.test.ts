import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@mnalesh/database";
import { api, auth, createAdmin, login, PASSWORD, registerUser, resetDb } from "../helpers";

beforeEach(resetDb);

describe("authentication", () => {
  it("registers a buyer and returns tokens without the password hash", async () => {
    const res = await api().post("/api/v1/auth/register").send({ name: "Abebe", email: "Abebe@Example.com", password: PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toMatchObject({ email: "abebe@example.com", role: "BUYER" });
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.accessToken).toBeTypeOf("string");
    expect(res.body.data.refreshToken).toBeTypeOf("string");
    const stored = await db.user.findUniqueOrThrow({ where: { email: "abebe@example.com" } });
    expect(stored.passwordHash).not.toContain(PASSWORD);
  });

  it("ignores attempts to self-assign a privileged role", async () => {
    const res = await api().post("/api/v1/auth/register").send({ name: "Eve", email: "eve@example.com", password: PASSWORD, role: "ADMIN" });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe("BUYER");
  });

  it("rejects duplicate emails with 409", async () => {
    await api().post("/api/v1/auth/register").send({ name: "Abel", email: "dup@example.com", password: PASSWORD });
    const res = await api().post("/api/v1/auth/register").send({ name: "Ab", email: "dup@example.com", password: PASSWORD });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("EMAIL_TAKEN");
  });

  it("validates input with field-level errors", async () => {
    const res = await api().post("/api/v1/auth/register").send({ name: "A", email: "not-an-email", password: "short", phone: "123" });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["name", "email", "password", "phone"]));
  });

  it("rejects a wrong password with a generic message", async () => {
    const user = await registerUser();
    const wrong = await api().post("/api/v1/auth/login").send({ email: user.email, password: "Wrong1234" });
    const unknown = await api().post("/api/v1/auth/login").send({ email: "nobody@example.com", password: "Wrong1234" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it("returns the current user and requires a token", async () => {
    const user = await registerUser();
    expect((await api().get("/api/v1/users/me").set(auth(user))).body.data.email).toBe(user.email);
    const anon = await api().get("/api/v1/users/me");
    expect(anon.status).toBe(401);
    const bad = await api().get("/api/v1/users/me").set({ Authorization: "Bearer not.a.jwt" });
    expect(bad.status).toBe(401);
  });

  it("rotates refresh tokens and detects reuse", async () => {
    const user = await registerUser();
    const first = await api().post("/api/v1/auth/refresh").send({ refreshToken: user.refreshToken });
    expect(first.status).toBe(200);
    const rotated = first.body.data.refreshToken;
    expect(rotated).not.toBe(user.refreshToken);

    // Replaying the old token revokes the whole family — including the rotated one.
    const replay = await api().post("/api/v1/auth/refresh").send({ refreshToken: user.refreshToken });
    expect(replay.status).toBe(401);
    const afterTheft = await api().post("/api/v1/auth/refresh").send({ refreshToken: rotated });
    expect(afterTheft.status).toBe(401);
  });

  it("logout revokes the session", async () => {
    const user = await registerUser();
    await api().post("/api/v1/auth/logout").send({ refreshToken: user.refreshToken }).expect(200);
    expect((await api().post("/api/v1/auth/refresh").send({ refreshToken: user.refreshToken })).status).toBe(401);
  });

  it("keeps the refresh token out of the body for browser clients and requires the client header for cookies", async () => {
    await registerUser();
    const res = await api()
      .post("/api/v1/auth/register")
      .set("X-Mnalesh-Client", "web")
      .send({ name: "Browser", email: "browser@example.com", password: PASSWORD });
    expect(res.body.data.refreshToken).toBeUndefined();
    const cookie = res.headers["set-cookie"]?.[0] ?? "";
    expect(cookie).toMatch(/mnalesh_rt=.+HttpOnly/i);
    const withoutHeader = await api().post("/api/v1/auth/refresh").set("Cookie", cookie.split(";")[0]!);
    expect(withoutHeader.status).toBe(400);
    const withHeader = await api().post("/api/v1/auth/refresh").set("Cookie", cookie.split(";")[0]!).set("X-Mnalesh-Client", "web");
    expect(withHeader.status).toBe(200);
  });

  it("changing the password signs out other sessions", async () => {
    const user = await registerUser();
    const res = await api()
      .post("/api/v1/auth/change-password")
      .set(auth(user))
      .send({ currentPassword: PASSWORD, newPassword: "N3wPassword!" });
    expect(res.status).toBe(200);
    expect((await api().post("/api/v1/auth/refresh").send({ refreshToken: user.refreshToken })).status).toBe(401);
    expect((await login(user.email, "N3wPassword!")).accessToken).toBeTypeOf("string");
  });

  it("blocks suspended users immediately, even with a valid token", async () => {
    const admin = await createAdmin();
    const user = await registerUser();
    await api().patch(`/api/v1/admin/users/${user.id}`).set(auth(admin)).send({ status: "SUSPENDED" }).expect(200);
    expect((await api().get("/api/v1/users/me").set(auth(user))).status).toBe(403);
    expect((await api().post("/api/v1/auth/login").send({ email: user.email, password: PASSWORD })).status).toBe(403);
  });
});

describe("profile & addresses", () => {
  it("updates the profile and manages addresses with a single default", async () => {
    const user = await registerUser();
    const patch = await api().patch("/api/v1/users/me").set(auth(user)).send({ phone: "+251911223344", telegramUsername: "@abebe_k", preferredLanguage: "AM" });
    expect(patch.body.data).toMatchObject({ phone: "+251911223344", telegramUsername: "abebe_k", preferredLanguage: "AM" });

    const a1 = await api().post("/api/v1/users/me/addresses").set(auth(user)).send({ fullName: "Abebe", phone: "0911223344", city: "Addis Ababa", line1: "Bole" });
    const a2 = await api().post("/api/v1/users/me/addresses").set(auth(user)).send({ fullName: "Abebe", phone: "0911223344", city: "Adama", line1: "Main St", isDefault: true });
    expect(a1.body.data.isDefault).toBe(true);
    expect(a2.body.data.isDefault).toBe(true);
    const list = await api().get("/api/v1/users/me/addresses").set(auth(user));
    expect(list.body.data.filter((a: { isDefault: boolean }) => a.isDefault)).toHaveLength(1);
  });

  it("cannot touch another user's address", async () => {
    const owner = await registerUser();
    const other = await registerUser();
    const a = await api().post("/api/v1/users/me/addresses").set(auth(owner)).send({ fullName: "Abebe", phone: "0911223344", city: "Addis", line1: "Bole" });
    expect((await api().delete(`/api/v1/users/me/addresses/${a.body.data.id}`).set(auth(other))).status).toBe(404);
  });

  it("deletes (anonymises) an account after password confirmation", async () => {
    const user = await registerUser();
    expect((await api().delete("/api/v1/users/me").set(auth(user)).send({ password: "wrong" })).status).toBe(401);
    expect((await api().delete("/api/v1/users/me").set(auth(user)).send({ password: PASSWORD })).status).toBe(200);
    expect((await api().post("/api/v1/auth/login").send({ email: user.email, password: PASSWORD })).status).toBe(401);
  });
});
