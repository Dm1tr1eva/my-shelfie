import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { mockApi, renderApp } from "@/test/helpers";
import { browser } from "@/lib/return-to";
import { RegisterForm } from "./register-form";

const opened = vi.spyOn(browser, "open").mockImplementation(() => {});
const here = (path: string) => `${window.location.origin}${path}`;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function fillValid() {
  fill("Name", "Alice");
  fill("Email", "alice@example.com");
  fill("Password", "secret123");
  fill("Confirm password", "secret123");
}

const submit = () => fireEvent.click(screen.getByRole("button", { name: "Create account" }));

async function open(handler: Parameters<typeof mockApi>[0] = () => undefined) {
  const calls = mockApi(handler, false);
  renderApp(<RegisterForm />);
  await screen.findByLabelText("Name");
  return calls;
}

describe("RegisterForm", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    opened.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the password rule before anything goes wrong, and links the privacy notice", async () => {
    await open();

    expect(screen.getByText("Use at least 8 characters.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "privacy notice" })).toHaveAttribute(
      "href",
      "/privacy",
    );
  });

  it("names every empty or wrong field and does not call the server", async () => {
    const calls = await open();

    fill("Email", "not-an-email");
    fill("Password", "short");
    submit();

    expect(await screen.findByText("Enter your name.")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    expect(screen.getByText("Passwords do not match.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
    expect(calls).toEqual([]);
  });

  it("says how short the password is, in words that differ from the hint", async () => {
    await open();

    fill("Name", "Alice");
    fill("Email", "alice@example.com");
    fill("Password", "123");
    fill("Confirm password", "123");
    submit();

    expect(await screen.findByText("Too short: 3 of the 8 characters needed.")).toBeInTheDocument();
    expect(screen.queryByText("Use at least 8 characters.")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
  });

  it("asks for a password when the field is empty", async () => {
    await open();

    submit();

    expect(await screen.findByText("Enter a password.")).toBeInTheDocument();
  });

  it("moves the focus to the first field that needs attention", async () => {
    await open();

    fill("Name", "Alice");
    fill("Email", "alice@example.com");
    fill("Password", "123");
    fill("Confirm password", "123");
    submit();

    await waitFor(() => expect(screen.getByLabelText("Password")).toHaveFocus());
  });

  it("clears a field's message as soon as you edit that field", async () => {
    await open();

    submit();
    expect(await screen.findByText("Enter your name.")).toBeInTheDocument();
    fill("Name", "Alice");

    expect(screen.queryByText("Enter your name.")).not.toBeInTheDocument();
    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
  });

  it("registers, signs in and opens Home", async () => {
    const calls = await open(({ path }) => {
      if (path === "/api/auth/register") {
        return { status: 201, body: { id: "1", email: "alice@example.com", name: "Alice" } };
      }
      if (path === "/api/auth/login") {
        return { body: { id: "1", email: "alice@example.com", name: "Alice" } };
      }
    });

    fillValid();
    submit();

    await waitFor(() => expect(opened).toHaveBeenCalledWith(here("/dashboard")));
    expect(calls[0]).toEqual({
      method: "POST",
      path: "/api/auth/register",
      body: { email: "alice@example.com", password: "secret123", name: "Alice" },
    });
  });

  it("puts a taken email under the email field with a way to sign in", async () => {
    await open(({ path }) => {
      if (path === "/api/auth/register") return { status: 409, body: { error: "exists" } };
    });

    fillValid();
    submit();

    expect(await screen.findByText(/This email already has an account/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in instead" })).toHaveAttribute("href", "/login");
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(opened).not.toHaveBeenCalled();
  });

  it("puts the server's complaint about the password under the password field", async () => {
    await open(({ path }) => {
      if (path === "/api/auth/register") {
        return { status: 400, body: { error: "password: must be at least 8 characters" } };
      }
    });

    fillValid();
    submit();

    expect(await screen.findByText("must be at least 8 characters")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
  });

  it("falls back to one banner for an error it cannot place", async () => {
    await open(({ path }) => {
      if (path === "/api/auth/register") return { status: 500, body: { error: "boom" } };
    });

    fillValid();
    submit();

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong. Try again.");
  });

  it("returns to the page the reader was sent from, and keeps it on the way back to sign in", async () => {
    window.history.replaceState(null, "", "/register?next=%2Fseries%2Fs1");
    await open(({ path }) => {
      if (path === "/api/auth/register") return { status: 201, body: ALICE };
      if (path === "/api/auth/login") return { body: ALICE };
    });

    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?next=%2Fseries%2Fs1",
    );

    fillValid();
    submit();

    await waitFor(() => expect(opened).toHaveBeenCalledWith(here("/series/s1")));
  });

  it("opens Home once the account exists, even when the page to return to cannot be read", async () => {
    window.history.replaceState(null, "", "/register?next=%2F%2Fa%20b");
    await open(({ path }) => {
      if (path === "/api/auth/register") return { status: 201, body: ALICE };
      if (path === "/api/auth/login") return { body: ALICE };
    });

    fillValid();
    submit();

    await waitFor(() => expect(opened).toHaveBeenCalled());
    expect(new URL(opened.mock.calls[0][0], window.location.href).pathname).toBe("/dashboard");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the page to return to in the link offered for a taken email", async () => {
    window.history.replaceState(null, "", "/register?next=%2Fseries%2Fs1");
    await open(({ path }) =>
      path === "/api/auth/register" ? { status: 409, body: { error: "exists" } } : undefined,
    );

    fillValid();
    submit();

    expect(await screen.findByRole("link", { name: "Sign in instead" })).toHaveAttribute(
      "href",
      "/login?next=%2Fseries%2Fs1",
    );
  });
});

const ALICE = { id: "1", email: "alice@example.com", name: "Alice" };
