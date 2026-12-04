import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { waitFor } from "@testing-library/react";
import { mockApi, renderApp } from "@/test/helpers";
import { useRequireAuth } from "./use-require-auth";

const router = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

function Protected() {
  useRequireAuth();
  return null;
}

describe("a page that needs a signed-in reader", () => {
  beforeEach(() => {
    router.replace.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, "", "/");
  });

  it("sends a signed-out reader to sign in with the page and its query to come back to", async () => {
    window.history.replaceState(null, "", "/library?q=ash&genre=Fantasy");
    mockApi(() => undefined, false);
    renderApp(<Protected />);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(
        "/login?next=%2Flibrary%3Fq%3Dash%26genre%3DFantasy",
      ),
    );
  });

  it("leaves a signed-in reader where they are", async () => {
    window.history.replaceState(null, "", "/books/b1");
    mockApi(() => undefined, true);
    renderApp(<Protected />);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(router.replace).not.toHaveBeenCalled();
  });
});
