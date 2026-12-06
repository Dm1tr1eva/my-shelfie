const authService = require("../services/authService");
const { SESSION_LIFETIME_SECONDS } = require("../constants/session");

const SESSION_COOKIE = "token";

function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  };
}

function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE, token, {
    ...sessionCookieOptions(),
    maxAge: SESSION_LIFETIME_SECONDS * 1000,
  });
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, sessionCookieOptions());
}

async function authenticate(req, res) {
  const token = req.cookies[SESSION_COOKIE];
  if (!token) return null;

  const session = await authService.readSession(token);
  if (!session) return null;

  if (session.renewedToken) {
    setSessionCookie(res, session.renewedToken);
  }
  return session.userId;
}

async function requireAuth(req, res, next) {
  if (!req.cookies[SESSION_COOKIE]) {
    return res.status(401).json({ error: "Not authenticated" });
  }

  const userId = await authenticate(req, res);
  if (!userId) {
    return res.status(401).json({ error: "Invalid token" });
  }

  req.userId = userId;
  next();
}

async function optionalAuth(req, res, next) {
  req.userId = (await authenticate(req, res)) ?? undefined;
  next();
}

module.exports = { requireAuth, optionalAuth, setSessionCookie, clearSessionCookie };
