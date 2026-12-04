import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { mockApi, renderApp } from "@/test/helpers";
import { browser } from "@/lib/return-to";
import { AccountMenu } from "./account-menu";
import { LoginForm } from "./login-form";

const opened = vi.spyOn(browser, "open").mockImplementation(() => {});
const here = (path: string) => `${window.location.origin}${path}`;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("LoginForm", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    opened.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("welcomes you back and offers email sign-in and account creation only", async () => {
    mockApi(() => undefined, false);
    renderApp(<LoginForm />);

    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(screen.queryByText(/Google/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Forgot password/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute(
      "href",
      "/register",
    );
  });

  it("shows and hides the password on request", async () => {
    mockApi(() => undefined, false);
    renderApp(<LoginForm />);

    const input = await screen.findByLabelText("Password");
    expect(input).toHaveAttribute("type", "password");

    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(input).toHaveAttribute("type", "text");

    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(input).toHaveAttribute("type", "password");
  });

  it("asks for both fields without calling the server when one is empty", async () => {
    const calls = mockApi(() => undefined, false);
    renderApp(<LoginForm />);
    await screen.findByLabelText("Email");

    fill("Email", "alice@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Enter your email and password.");
    expect(calls).toEqual([]);
  });

  it("answers a wrong password with one banner that does not say which field was wrong", async () => {
    mockApi(({ path }) => {
      if (path === "/api/auth/login") return { status: 401, body: { error: "Invalid" } };
    }, false);
    renderApp(<LoginForm />);
    await screen.findByLabelText("Email");

    fill("Email", "alice@example.com");
    fill("Password", "wrong-password");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    const banner = await screen.findByRole("alert");
    expect(banner).toHaveTextContent("That email and password do not match an account.");
    expect(screen.getByLabelText("Email")).not.toHaveAttribute("aria-invalid");
    expect(screen.getByLabelText("Password")).not.toHaveAttribute("aria-invalid");
  });

  it("signs in and opens Home", async () => {
    const calls = mockApi(({ path }) => {
      if (path === "/api/auth/login") {
        return { body: { id: "1", email: "alice@example.com", name: "Alice" } };
      }
    }, false);
    renderApp(<LoginForm />);
    await screen.findByLabelText("Email");

    fill("Email", " alice@example.com ");
    fill("Password", "secret123");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(opened).toHaveBeenCalledWith(here("/dashboard")));
    expect(calls).toContainEqual({
      method: "POST",
      path: "/api/auth/login",
      body: { email: "alice@example.com", password: "secret123" },
    });
  });

  it("returns to the page the reader was sent from after signing in", async () => {
    window.history.replaceState(null, "", "/login?next=%2Fbooks%2Fb1%3Ffrom%3Dwishlist");
    mockApi(({ path }) => (path === "/api/auth/login" ? { body: ALICE } : undefined), false);
    renderApp(<LoginForm />);
    await screen.findByLabelText("Email");

    signIn();

    await waitFor(() => expect(opened).toHaveBeenCalledWith(here("/books/b1?from=wishlist")));
  });

  it("opens Home instead of another site named as the page to return to", async () => {
    window.history.replaceState(null, "", "/login?next=https%3A%2F%2Fevil.com%2Fbooks");
    mockApi(({ path }) => (path === "/api/auth/login" ? { body: ALICE } : undefined), false);
    renderApp(<LoginForm />);
    await screen.findByLabelText("Email");

    signIn();

    await waitFor(() => expect(opened).toHaveBeenCalledWith(here("/dashboard")));
  });

  it("opens Home after signing in when the page to return to cannot be read", async () => {
    window.history.replaceState(null, "", "/login?next=%2F%2F%5B");
    mockApi(({ path }) => (path === "/api/auth/login" ? { body: ALICE } : undefined), false);
    renderApp(<LoginForm />);
    await screen.findByLabelText("Email");

    signIn();

    await waitFor(() => expect(opened).toHaveBeenCalled());
    expect(new URL(opened.mock.calls[0][0], window.location.href).pathname).toBe("/dashboard");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the page to return to on the way to creating an account", async () => {
    window.history.replaceState(null, "", "/login?next=%2Fbooks%2Fb1");
    mockApi(() => undefined, false);
    renderApp(<LoginForm />);

    expect(await screen.findByRole("link", { name: "Create an account" })).toHaveAttribute(
      "href",
      "/register?next=%2Fbooks%2Fb1",
    );
  });

  it("asks to sign in again when this browser was signed in and the sign-in ran out", async () => {
    localStorage.setItem("my-shelfie:signed-in", "1");
    mockApi(() => undefined, false);
    renderApp(<LoginForm />);

    expect(
      await within(screen.getByRole("status")).findByText("Please sign in again"),
    ).toBeVisible();
  });

  it("says nothing more on a first visit", async () => {
    mockApi(() => undefined, false);
    renderApp(<LoginForm />);
    await settle();

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("says nothing more when the check of the sign-in itself failed", async () => {
    localStorage.setItem("my-shelfie:signed-in", "1");
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );
    renderApp(<LoginForm />);
    await settle();

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("says nothing on the next visit when the check failed on the first one", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );
    const first = renderApp(<LoginForm />);
    await settle();
    first.unmount();

    mockApi(() => undefined, false);
    renderApp(<LoginForm />);
    await settle();

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("asks to sign in again once a session that was already open has run out", async () => {
    mockApi(() => undefined, true);
    const first = renderApp(<AccountMenu />);
    await screen.findByRole("button", { name: "Log out" });
    first.unmount();

    mockApi(() => undefined, false);
    renderApp(<LoginForm />);

    expect(
      await within(screen.getByRole("status")).findByText("Please sign in again"),
    ).toBeVisible();
  });

  it("asks to sign in again once a sign-in made here has run out", async () => {
    mockApi(({ path }) => (path === "/api/auth/login" ? { body: ALICE } : undefined), false);
    const first = renderApp(<LoginForm />);
    await screen.findByLabelText("Email");
    signIn();
    await waitFor(() => expect(opened).toHaveBeenCalled());
    first.unmount();

    mockApi(() => undefined, false);
    renderApp(<LoginForm />);

    expect(
      await within(screen.getByRole("status")).findByText("Please sign in again"),
    ).toBeVisible();
  });

  it("says nothing more after the reader logged out, even on the next visit", async () => {
    mockApi(({ path }) => (path === "/api/auth/logout" ? { status: 204 } : undefined), true);
    const first = renderApp(<AccountMenu />);
    fireEvent.click(await screen.findByRole("button", { name: "Log out" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Log out" })).toBeNull());
    first.unmount();

    mockApi(() => undefined, false);
    renderApp(<LoginForm />);
    await settle();

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

const ALICE = { id: "1", email: "alice@example.com", name: "Alice" };

function signIn() {
  fill("Email", "alice@example.com");
  fill("Password", "secret123");
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
}
