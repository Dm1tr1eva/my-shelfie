import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { SWRConfig } from "swr";
import { AuthProvider, useAuth } from "./auth-context";
import { BOOK_LIST_KEY } from "./books";

const ME_URL = "/api/auth/me";
const LOGIN_URL = "/api/auth/login";
const REGISTER_URL = "/api/auth/register";
const LOGOUT_URL = "/api/auth/logout";

const ALICE = { id: "1", email: "alice@example.com", name: "Alice" };

function jsonResponse(status: number, body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

function renderAuth() {
  return renderHook(() => useAuth(), { wrapper: AuthProvider });
}

describe("AuthProvider / useAuth", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("throws when used outside an AuthProvider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useAuth())).toThrow(
      "useAuth must be used inside an AuthProvider",
    );
    spy.mockRestore();
  });

  it("starts loading, then settles on anonymous when /me answers null", async () => {
    vi.mocked(fetch).mockImplementation((url) => {
      if (url === ME_URL) return jsonResponse(200, null);
      throw new Error(`unexpected fetch: ${url}`);
    });

    const { result } = renderAuth();

    expect(result.current.status).toBe("loading");

    await waitFor(() => expect(result.current.status).toBe("anonymous"));
    expect(result.current.user).toBeNull();
  });

  it("settles on anonymous when the session check fails outright", async () => {
    vi.mocked(fetch).mockImplementation((url) => {
      if (url === ME_URL) return jsonResponse(500, { error: "Failed to fetch the current user" });
      throw new Error(`unexpected fetch: ${url}`);
    });

    const { result } = renderAuth();

    await waitFor(() => expect(result.current.status).toBe("anonymous"));
    expect(result.current.user).toBeNull();
  });

  it("settles on authenticated with the user when /me succeeds", async () => {
    vi.mocked(fetch).mockImplementation((url) => {
      if (url === ME_URL) return jsonResponse(200, ALICE);
      throw new Error(`unexpected fetch: ${url}`);
    });

    const { result } = renderAuth();

    await waitFor(() => expect(result.current.status).toBe("authenticated"));
    expect(result.current.user).toEqual(ALICE);
  });

  it("login() updates user and status on success", async () => {
    vi.mocked(fetch).mockImplementation((url) => {
      if (url === ME_URL) return jsonResponse(200, null);
      if (url === LOGIN_URL) return jsonResponse(200, ALICE);
      throw new Error(`unexpected fetch: ${url}`);
    });

    const { result } = renderAuth();
    await waitFor(() => expect(result.current.status).toBe("anonymous"));

    await act(async () => {
      await result.current.login("alice@example.com", "secret123");
    });

    expect(result.current.status).toBe("authenticated");
    expect(result.current.user).toEqual(ALICE);
  });

  it("login() throws and leaves the caller anonymous on invalid credentials", async () => {
    vi.mocked(fetch).mockImplementation((url) => {
      if (url === ME_URL) return jsonResponse(200, null);
      if (url === LOGIN_URL) return jsonResponse(401, { error: "Invalid email or password" });
      throw new Error(`unexpected fetch: ${url}`);
    });

    const { result } = renderAuth();
    await waitFor(() => expect(result.current.status).toBe("anonymous"));

    await expect(
      act(async () => {
        await result.current.login("alice@example.com", "wrong");
      }),
    ).rejects.toThrow("Invalid email or password");

    expect(result.current.status).toBe("anonymous");
    expect(result.current.user).toBeNull();
  });

  it("register() calls register then login, so the caller ends up signed in", async () => {
    const calledUrls: string[] = [];
    vi.mocked(fetch).mockImplementation((url) => {
      calledUrls.push(String(url));
      if (url === ME_URL) return jsonResponse(200, null);
      if (url === REGISTER_URL) return jsonResponse(201, ALICE);
      if (url === LOGIN_URL) return jsonResponse(200, ALICE);
      throw new Error(`unexpected fetch: ${url}`);
    });

    const { result } = renderAuth();
    await waitFor(() => expect(result.current.status).toBe("anonymous"));

    await act(async () => {
      await result.current.register("alice@example.com", "secret123", "Alice");
    });

    expect(result.current.status).toBe("authenticated");
    expect(calledUrls).toContain(REGISTER_URL);
    expect(calledUrls).toContain(LOGIN_URL);
  });

  it("forgets the previous reader's cached books on logout and on the next login", async () => {
    vi.mocked(fetch).mockImplementation((url) => {
      if (url === ME_URL) return jsonResponse(200, ALICE);
      if (url === LOGOUT_URL) return Promise.resolve(new Response(null, { status: 204 }));
      if (url === LOGIN_URL)
        return jsonResponse(200, { ...ALICE, id: "2", email: "bob@example.com" });
      throw new Error(`unexpected fetch: ${url}`);
    });
    const cache = new Map<string, unknown>([[BOOK_LIST_KEY, { data: { books: [{ id: "a1" }] } }]]);
    const { result } = renderHook(() => useAuth(), {
      wrapper: ({ children }) => (
        <SWRConfig value={{ provider: () => cache as never }}>
          <AuthProvider>{children}</AuthProvider>
        </SWRConfig>
      ),
    });
    await waitFor(() => expect(result.current.status).toBe("authenticated"));

    await act(async () => {
      await result.current.logout();
    });
    expect((cache.get(BOOK_LIST_KEY) as { data?: unknown } | undefined)?.data).toBeUndefined();

    cache.set(BOOK_LIST_KEY, { data: { books: [{ id: "a1" }] } });
    await act(async () => {
      await result.current.login("bob@example.com", "secret123");
    });
    expect((cache.get(BOOK_LIST_KEY) as { data?: unknown } | undefined)?.data).toBeUndefined();
  });

  it("remembers who signed in on this device until they log out", async () => {
    vi.mocked(fetch).mockImplementation((url) => {
      if (url === ME_URL) return jsonResponse(200, ALICE);
      if (url === LOGOUT_URL) return Promise.resolve(new Response(null, { status: 204 }));
      throw new Error(`unexpected fetch: ${url}`);
    });

    const { result } = renderAuth();
    await waitFor(() => expect(result.current.status).toBe("authenticated"));
    expect(JSON.parse(localStorage.getItem("my-shelfie:signed-in") ?? "null")).toEqual(ALICE);

    await act(async () => {
      await result.current.logout();
    });

    expect(localStorage.getItem("my-shelfie:signed-in")).toBeNull();
    expect(result.current.returning).toBeNull();
  });

  it("logout() clears the user and sets status to anonymous", async () => {
    vi.mocked(fetch).mockImplementation((url) => {
      if (url === ME_URL) return jsonResponse(200, ALICE);
      if (url === LOGOUT_URL) return Promise.resolve(new Response(null, { status: 204 }));
      throw new Error(`unexpected fetch: ${url}`);
    });

    const { result } = renderAuth();
    await waitFor(() => expect(result.current.status).toBe("authenticated"));

    await act(async () => {
      await result.current.logout();
    });

    expect(result.current.status).toBe("anonymous");
    expect(result.current.user).toBeNull();
  });
});
