require("dotenv").config({ quiet: true });

const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");

const app = require("../app");
const User = require("../models/user");
const { connectTestDb, clearTestDb, disconnectTestDb } = require("./helpers/db");

const PASSWORD = "secret123";
const HOUR = 60 * 60;
const DAY = 24 * HOUR;
const THIRTY_DAYS = 30 * DAY;

let server;
let baseUrl;

before(async () => {
  await connectTestDb();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

async function api(path, { method = "GET", body, cookie } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (cookie) headers.Cookie = cookie;

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();
  return {
    status: response.status,
    body: text ? JSON.parse(text) : null,
    setCookie: response.headers.getSetCookie(),
  };
}

async function loginCookies(email) {
  await api("/api/auth/register", {
    method: "POST",
    body: { email, password: PASSWORD, name: "Alice" },
  });

  const login = await api("/api/auth/login", {
    method: "POST",
    body: { email, password: PASSWORD },
  });

  assert.equal(login.status, 200, `login failed for ${email}`);
  return login.setCookie;
}

async function signIn(email) {
  const setCookie = await loginCookies(email);
  return setCookie.map((cookie) => cookie.split(";")[0]).join("; ");
}

describe("auth API", () => {
  it("rejects a registration with a password shorter than eight characters, without creating the user", async () => {
    const response = await api("/api/auth/register", {
      method: "POST",
      body: { email: "short@example.com", password: "1234567", name: "Short" },
    });

    assert.equal(response.status, 400);
    assert.match(response.body.error, /password: must be at least 8 characters/);
    assert.equal(await User.countDocuments({ email: "short@example.com" }), 0);
  });

  it("rejects a malformed email, an empty name, an unknown field and a password that is too long", async () => {
    const valid = { email: "ok@example.com", password: PASSWORD, name: "Ok" };
    const cases = [
      { ...valid, email: "not-an-email" },
      { ...valid, name: "   " },
      { ...valid, role: "admin" },
      { ...valid, password: "x".repeat(73) },
      { ...valid, password: undefined },
    ];

    for (const body of cases) {
      const response = await api("/api/auth/register", { method: "POST", body });
      assert.equal(response.status, 400, JSON.stringify(Object.keys(body)));
    }
    assert.equal(await User.countDocuments({}), 0);
  });

  it("accepts a password of exactly eight characters and still answers 409 for a taken email", async () => {
    const body = { email: "eight@example.com", password: "12345678", name: "Eight" };

    const first = await api("/api/auth/register", { method: "POST", body });
    const second = await api("/api/auth/register", { method: "POST", body });

    assert.equal(first.status, 201);
    assert.equal(second.status, 409);
  });

  it("answers 400, not a session or a 500, to a sign-in that sends an object as the email", async () => {
    await api("/api/auth/register", {
      method: "POST",
      body: { email: "victim@example.com", password: PASSWORD, name: "Victim" },
    });

    const response = await api("/api/auth/login", {
      method: "POST",
      body: { email: { $ne: null }, password: PASSWORD },
    });

    assert.equal(response.status, 400);
    assert.deepEqual(response.setCookie, []);
  });

  it("answers 400 to a sign-in with no password", async () => {
    const response = await api("/api/auth/login", {
      method: "POST",
      body: { email: "someone@example.com" },
    });

    assert.equal(response.status, 400);
  });

  it("lets an account saved with a short password keep signing in", async () => {
    const bcrypt = require("bcrypt");
    await User.create({
      email: "old@example.com",
      passwordHash: await bcrypt.hash("short", 10),
      name: "Old",
    });

    const response = await api("/api/auth/login", {
      method: "POST",
      body: { email: "old@example.com", password: "short" },
    });

    assert.equal(response.status, 200);
  });

  it("answers null on /me with no session cookie, without an error status", async () => {
    const response = await api("/api/auth/me");

    assert.equal(response.status, 200);
    assert.equal(response.body, null);
  });

  it("answers null on /me for a tampered session cookie", async () => {
    const response = await api("/api/auth/me", { cookie: "token=not-a-real-jwt" });

    assert.equal(response.status, 200);
    assert.equal(response.body, null);
  });

  it("returns the signed-in user's id, email and name on /me", async () => {
    const cookie = await signIn("alice@example.com");

    const response = await api("/api/auth/me", { cookie });

    assert.equal(response.status, 200);
    assert.equal(response.body.email, "alice@example.com");
    assert.equal(response.body.name, "Alice");
    assert.equal(typeof response.body.id, "string");
  });

  it("answers null on /me when the token names a user that no longer exists", async () => {
    const cookie = await signIn("alice@example.com");
    await User.deleteOne({ email: "alice@example.com" });

    const response = await api("/api/auth/me", { cookie });

    assert.equal(response.status, 200);
    assert.equal(response.body, null);
  });

  it("signs each user in as themself and answers with exactly their id, email and name", async () => {
    const register = (email, name) =>
      api("/api/auth/register", { method: "POST", body: { email, password: PASSWORD, name } });
    const alice = await register("alice@example.com", "Alice");
    const bob = await register("bob@example.com", "Bob");

    const login = await api("/api/auth/login", {
      method: "POST",
      body: { email: "bob@example.com", password: PASSWORD },
    });
    const cookie = login.setCookie.map((value) => value.split(";")[0]).join("; ");
    const me = await api("/api/auth/me", { cookie });

    assert.deepEqual(alice.body, { id: alice.body.id, email: "alice@example.com", name: "Alice" });
    assert.deepEqual(bob.body, { id: bob.body.id, email: "bob@example.com", name: "Bob" });
    assert.notEqual(alice.body.id, bob.body.id);
    assert.deepEqual(login.body, bob.body);
    assert.deepEqual(me.body, bob.body);
  });

  it("answers a wrong password and an unknown email with the same 401 and no session", async () => {
    await api("/api/auth/register", {
      method: "POST",
      body: { email: "alice@example.com", password: PASSWORD, name: "Alice" },
    });

    for (const body of [
      { email: "alice@example.com", password: "not-the-password" },
      { email: "nobody@example.com", password: PASSWORD },
    ]) {
      const response = await api("/api/auth/login", { method: "POST", body });

      assert.equal(response.status, 401, body.email);
      assert.deepEqual(response.body, { error: "Invalid email or password" });
      assert.deepEqual(response.setCookie, []);
    }
  });

  it("names a taken email in the exact words the client translates", async () => {
    const body = { email: "alice@example.com", password: PASSWORD, name: "Alice" };
    await api("/api/auth/register", { method: "POST", body });

    const again = await api("/api/auth/register", { method: "POST", body });

    assert.equal(again.status, 409);
    assert.deepEqual(again.body, { error: "User already exists" });
  });

  it("keeps a session for thirty days, in the cookie and in the token", async () => {
    const cookie = (await loginCookies("alice@example.com"))[0];
    const token = cookie.split(";")[0].replace("token=", "");
    const { iat, exp } = jwt.decode(token);

    assert.match(cookie, /Max-Age=2592000/);
    assert.equal(exp - iat, THIRTY_DAYS);
  });

  it("sets the session cookie HttpOnly and SameSite=Lax, without Secure outside production", async () => {
    const cookie = (await loginCookies("alice@example.com"))[0];

    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.doesNotMatch(cookie, /Secure/i);
  });

  it("marks the session cookie and its removal Secure in production", async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";

    try {
      const loginSetCookie = (await loginCookies("alice@example.com"))[0];
      const logout = await api("/api/auth/logout", { method: "POST" });

      assert.match(loginSetCookie, /Secure/i);
      assert.match(logout.setCookie[0], /Secure/i);
      assert.match(logout.setCookie[0], /SameSite=Lax/i);
    } finally {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
    }
  });

  it("clears the session on logout, so /me answers null afterward", async () => {
    const cookie = await signIn("alice@example.com");

    const logout = await api("/api/auth/logout", { method: "POST", cookie });
    assert.equal(logout.status, 204);

    assert.ok(logout.setCookie.length > 0, "logout did not clear the cookie");
    const clearedCookie = logout.setCookie.map((c) => c.split(";")[0]).join("; ");
    const afterLogout = await api("/api/auth/me", { cookie: clearedCookie });

    assert.equal(afterLogout.status, 200);
    assert.equal(afterLogout.body, null);
  });
});

describe("sliding session", () => {
  async function registeredUserId(email) {
    const response = await api("/api/auth/register", {
      method: "POST",
      body: { email, password: PASSWORD, name: "Alice" },
    });
    return response.body.id;
  }

  function nowSeconds() {
    return Math.floor(Date.now() / 1000);
  }

  function tokenIssued(userId, secondsAgo, lifetime = THIRTY_DAYS) {
    const iat = nowSeconds() - secondsAgo;
    return jwt.sign({ userId, iat, exp: iat + lifetime }, process.env.JWT_SECRET);
  }

  function tokenCookies(setCookie) {
    return setCookie.filter((cookie) => cookie.startsWith("token="));
  }

  function tokenOf(cookie) {
    return cookie.split(";")[0].replace("token=", "");
  }

  function attributesOf(cookie) {
    return cookie
      .split(";")
      .slice(1)
      .map((part) => part.trim())
      .filter((part) => !/^Expires=/i.test(part))
      .sort();
  }

  it("renews a session signed in more than a day ago, on /me, for thirty more days", async () => {
    const userId = await registeredUserId("alice@example.com");
    const oldToken = tokenIssued(userId, 25 * HOUR);

    const response = await api("/api/auth/me", { cookie: `token=${oldToken}` });

    assert.equal(response.status, 200);
    assert.equal(response.body.id, userId);
    const renewed = tokenCookies(response.setCookie);
    assert.equal(renewed.length, 1);
    assert.match(renewed[0], /Max-Age=2592000/);
    const {
      userId: renewedUserId,
      iat,
      exp,
    } = jwt.verify(tokenOf(renewed[0]), process.env.JWT_SECRET);
    assert.equal(renewedUserId, userId);
    assert.ok(iat >= nowSeconds() - 5, "the renewed token was not issued now");
    assert.equal(exp - iat, THIRTY_DAYS);
    assert.ok(exp > jwt.decode(oldToken).exp, "the renewed token does not live longer");
  });

  it("puts nothing but the user id and the two times into a renewed token", async () => {
    const userId = await registeredUserId("alice@example.com");
    const oldToken = tokenIssued(userId, 2 * DAY);

    const response = await api("/api/auth/me", { cookie: `token=${oldToken}` });
    const payload = jwt.decode(tokenOf(tokenCookies(response.setCookie)[0]));

    assert.deepEqual(Object.keys(payload).sort(), ["exp", "iat", "userId"]);
  });

  it("does not renew the session of a user that no longer exists", async () => {
    const userId = await registeredUserId("alice@example.com");
    const oldToken = tokenIssued(userId, 2 * DAY);
    await User.deleteOne({ email: "alice@example.com" });

    const me = await api("/api/auth/me", { cookie: `token=${oldToken}` });
    const books = await api("/api/books", { cookie: `token=${oldToken}` });

    assert.equal(me.status, 200);
    assert.equal(me.body, null);
    assert.deepEqual(me.setCookie, []);
    assert.deepEqual(books.setCookie, []);
  });

  it("renews a session on any signed-in request, not only on /me", async () => {
    const userId = await registeredUserId("alice@example.com");
    const oldToken = tokenIssued(userId, 2 * DAY);

    const response = await api("/api/books", { cookie: `token=${oldToken}` });

    assert.equal(response.status, 200);
    assert.equal(tokenCookies(response.setCookie).length, 1);
  });

  it("does not renew a session signed in less than a day ago", async () => {
    const userId = await registeredUserId("alice@example.com");
    const youngToken = tokenIssued(userId, 23 * HOUR);

    const me = await api("/api/auth/me", { cookie: `token=${youngToken}` });
    const books = await api("/api/books", { cookie: `token=${youngToken}` });

    assert.equal(me.body.id, userId);
    assert.deepEqual(me.setCookie, []);
    assert.equal(books.status, 200);
    assert.deepEqual(books.setCookie, []);
  });

  it("treats an expired session as signed out and does not renew it", async () => {
    const userId = await registeredUserId("alice@example.com");
    const expiredToken = tokenIssued(userId, THIRTY_DAYS + HOUR);

    const me = await api("/api/auth/me", { cookie: `token=${expiredToken}` });
    const books = await api("/api/books", { cookie: `token=${expiredToken}` });

    assert.equal(me.status, 200);
    assert.equal(me.body, null);
    assert.deepEqual(me.setCookie, []);
    assert.equal(books.status, 401);
    assert.deepEqual(books.setCookie, []);
  });

  it("does not renew an old token signed with another secret", async () => {
    const userId = await registeredUserId("alice@example.com");
    const iat = nowSeconds() - 2 * DAY;
    const forged = jwt.sign({ userId, iat, exp: iat + THIRTY_DAYS }, "not-the-secret");

    const me = await api("/api/auth/me", { cookie: `token=${forged}` });

    assert.equal(me.body, null);
    assert.deepEqual(me.setCookie, []);
  });

  it("sets the renewed cookie with the same attributes as sign-in, in and out of production", async () => {
    const previous = process.env.NODE_ENV;

    try {
      for (const environment of [undefined, "production"]) {
        if (environment === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = environment;
        await clearTestDb();

        const loginCookie = tokenCookies(await loginCookies("alice@example.com"))[0];
        const userId = jwt.decode(tokenOf(loginCookie)).userId;
        const oldToken = tokenIssued(userId, 2 * DAY);
        const me = await api("/api/auth/me", { cookie: `token=${oldToken}` });
        const renewedCookie = tokenCookies(me.setCookie)[0];

        assert.ok(renewedCookie, `no renewed cookie with NODE_ENV=${environment}`);
        assert.deepEqual(attributesOf(renewedCookie), attributesOf(loginCookie));
      }
    } finally {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
    }
  });
});
