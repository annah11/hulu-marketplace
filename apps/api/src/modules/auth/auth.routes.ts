import { Router, type CookieOptions, type Request, type Response } from "express";
import { changePasswordSchema, loginSchema, refreshSchema, registerSchema } from "@mnalesh/validators";
import { env } from "../../config/env";
import { badRequest } from "../../common/errors";
import { ok, parseBody } from "../../common/http";
import { authenticate, currentUser } from "../../middleware/auth";
import { authLimiter } from "../../middleware/rate-limit";
import * as auth from "./auth.service";

export const REFRESH_COOKIE = "mnalesh_rt";
/** Browsers must send this header to use the cookie; it forces a CORS preflight (CSRF defence). */
const CLIENT_HEADER = "x-mnalesh-client";

const cookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  // The web app and API usually live on different sites in production (Vercel + Render).
  sameSite: env.NODE_ENV === "production" ? "none" : "lax",
  path: "/api/v1/auth",
});

const meta = (req: Request): auth.ClientMeta => ({ userAgent: req.get("user-agent"), ipAddress: req.ip });

/**
 * Browsers (identified by the client header) receive the refresh token only as an httpOnly cookie,
 * never in the JSON body, so page scripts cannot read it. Other clients (Postman, the bot, mobile)
 * receive it in the body and send it back in the body.
 */
function sendSession(req: Request, res: Response, result: { user: unknown; session: auth.IssuedSession }, status = 200) {
  const { refreshTokenId: _id, refreshToken, ...session } = result.session;
  res.cookie(REFRESH_COOKIE, refreshToken, { ...cookieOptions(), expires: session.refreshTokenExpiresAt });
  const isBrowser = Boolean(req.get(CLIENT_HEADER));
  ok(res, { user: result.user, ...session, ...(isBrowser ? {} : { refreshToken }) }, { status });
}

/** Refresh token from the JSON body (API clients) or the httpOnly cookie (browsers). */
function readRefreshToken(req: Request): string | undefined {
  const body = parseBody(refreshSchema, req);
  if (body.refreshToken) return body.refreshToken;
  const cookie = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
  if (cookie && !req.get(CLIENT_HEADER)) throw badRequest(`Missing ${CLIENT_HEADER} header`);
  return cookie;
}

export const authRouter = Router();

authRouter.post("/register", authLimiter, async (req, res) => {
  sendSession(req, res, await auth.register(parseBody(registerSchema, req), meta(req)), 201);
});

authRouter.post("/login", authLimiter, async (req, res) => {
  sendSession(req, res, await auth.login(parseBody(loginSchema, req), meta(req)));
});

authRouter.post("/refresh", authLimiter, async (req, res) => {
  const token = readRefreshToken(req);
  if (!token) throw badRequest("No refresh token provided");
  sendSession(req, res, await auth.refresh(token, meta(req)));
});

authRouter.post("/logout", async (req, res) => {
  await auth.logout(readRefreshToken(req));
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
  ok(res, { loggedOut: true });
});

authRouter.post("/change-password", authenticate, async (req, res) => {
  const result = await auth.changePassword(currentUser(req).id, parseBody(changePasswordSchema, req), meta(req));
  sendSession(req, res, result);
});

