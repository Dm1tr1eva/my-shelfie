import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { resetLocale, setLocale } from "@/lib/i18n";
import { browser } from "@/lib/return-to";
import { mockApi, renderApp, type Call } from "@/test/helpers";
import { AppFrame } from "./app-frame";

const route = vi.hoisted(() => ({ pathname: "/books/b1" }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(),
}));

const opened = vi.spyOn(browser, "open").mockImplementation(() => {});

const ALICE = { id: "1", email: "alice@example.com", name: "Alice" };
const BOB = { id: "2", email: "bob@example.com", name: "Bob" };
const FLAG = "my-shelfie:signed-in";
const NOTE = "/api/books/b1";

function NotePage() {
  const { status } = useAuth();
  const { data } = useSWR<{ note: string }>(
    status === "authenticated" ? NOTE : null,
    (path: string) => apiFetch<{ note: string }>(path),
  );
  const [draft, setDraft] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setClosed(true);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  async function save() {
    try {
      const book = await apiFetch<{ note: string }>(NOTE, {
        method: "PATCH",
        body: JSON.stringify({ note: draft }),
      });
      setSaved(book.note);
    } catch {
      setFailed(true);
    }
  }

  return (
    <main>
      <p>Loaded: {data?.note ?? "nothing"}</p>
      <label>
        My note
        <textarea value={draft} onChange={(event) => setDraft(event.target.value)} />
      </label>
      <button type="button" onClick={() => void save()}>
        Save
      </button>
      {saved !== null && <p>Saved: {saved}</p>}
      {failed && <p>Save failed</p>}
      {closed && <p>Panel closed</p>}
    </main>
  );
}

type Reader = typeof ALICE;
type Session = {
  valid: boolean;
  who: Reader | null;
  signInAs?: Reader;
  dropNextSave?: boolean;
  answerLogin?: Promise<unknown>;
};

function backend(session: Session, password = "secret123") {
  return (call: Call) => {
    if (call.path === "/api/auth/login") {
      const body = call.body as { email: string; password: string };
      if (body.password !== password) {
        return { status: 401, body: { error: "Invalid email or password" } };
      }
      session.valid = true;
      session.who = session.signInAs ?? ALICE;
      return { body: session.who, wait: session.answerLogin };
    }
    if (call.path === "/api/auth/logout") return { status: 204 };
    if (!session.valid) return { status: 401, body: { error: "Invalid token" } };
    if (call.method === "PATCH" && session.dropNextSave) {
      session.dropNextSave = false;
      session.valid = false;
      return { status: 401, body: { error: "Invalid token" } };
    }
    if (call.method === "PATCH") return { body: call.body };
    return { body: { note: `from ${session.who?.name}` } };
  };
}

function renderPage() {
  return renderApp(
    <AppFrame>
      <NotePage />
    </AppFrame>,
  );
}

async function expireMidUse(session: Session) {
  renderPage();
  expect(await screen.findByText("Loaded: from Alice")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("My note"), { target: { value: "A quiet ending" } });
  session.valid = false;
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  return screen.findByRole("dialog", { name: "Your session has ended" });
}

function passwordField() {
  return screen.getByLabelText("Password", { selector: "input" });
}

function pageUnderTheDialog() {
  const note = screen.getByLabelText("My note", { selector: "textarea" });
  const holder = [...document.body.children].find((child) => child.contains(note));
  return holder as HTMLElement & { inert?: boolean };
}

function signIn(password = "secret123") {
  fireEvent.change(passwordField(), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in and continue" }));
}

describe("the session-expired dialog", () => {
  beforeEach(() => {
    route.pathname = "/books/b1";
    opened.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    act(() => resetLocale());
  });

  describe("when a request answers 401 in the middle of using the app", () => {
    it("asks only for the password of the reader who was signed in, over the page", async () => {
      const session = { valid: true, who: ALICE };
      mockApi(backend(session), true);

      const dialog = await expireMidUse(session);

      expect(within(dialog).getByText("Alice")).toBeVisible();
      expect(within(dialog).getByText("alice@example.com")).toBeVisible();
      expect(within(dialog).queryByLabelText("Email")).not.toBeInTheDocument();
      await waitFor(() => expect(passwordField()).toHaveFocus());
      expect(passwordField()).toHaveAttribute("autocomplete", "current-password");
      expect(
        within(dialog).getByText(
          "You haven't been here for a while, so please sign in again. You'll return to this same page.",
        ),
      ).toBeVisible();
      expect(screen.getByLabelText("My note", { selector: "textarea" })).toHaveValue(
        "A quiet ending",
      );
      expect(screen.queryByText("Save failed")).not.toBeInTheDocument();
    });

    it("tells a password manager whose password to fill", async () => {
      const session = { valid: true, who: ALICE };
      mockApi(backend(session), true);

      const dialog = await expireMidUse(session);
      const username = dialog.querySelector('input[autocomplete="username"]');

      expect(username).toHaveValue("alice@example.com");
      expect(username).not.toBeVisible();
    });

    it("cannot be closed with Escape, and Escape does not reach the page under it", async () => {
      const session = { valid: true, who: ALICE };
      mockApi(backend(session), true);

      await expireMidUse(session);
      fireEvent.keyDown(passwordField(), { key: "Escape" });
      fireEvent.keyDown(document.body, { key: "Escape" });

      expect(screen.getByRole("dialog", { name: "Your session has ended" })).toBeVisible();
      expect(screen.queryByText("Panel closed")).not.toBeInTheDocument();
    });

    it("keeps the page, its typed text and the save once the same reader signs in", async () => {
      const session = { valid: true, who: ALICE };
      const calls = mockApi(backend(session), true);

      await expireMidUse(session);
      fireEvent.change(passwordField(), { target: { value: "secret123" } });
      fireEvent.click(screen.getByRole("button", { name: "Sign in and continue" }));

      expect(await screen.findByText("Saved: A quiet ending")).toBeInTheDocument();
      await waitFor(() =>
        expect(
          screen.queryByRole("dialog", { name: "Your session has ended" }),
        ).not.toBeInTheDocument(),
      );
      expect(screen.getByLabelText("My note", { selector: "textarea" })).toHaveValue(
        "A quiet ending",
      );
      expect(screen.queryByText("Save failed")).not.toBeInTheDocument();
      expect(calls.filter((call) => call.method === "PATCH")).toHaveLength(2);
      expect(opened).not.toHaveBeenCalled();
    });

    it("holds parallel requests behind one sign-in and sends each again once", async () => {
      const session: Session = { valid: true, who: ALICE };
      const calls = mockApi(backend(session), true);

      renderPage();
      expect(await screen.findByText("Loaded: from Alice")).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("My note"), { target: { value: "Twice" } });
      session.valid = false;
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(await screen.findAllByRole("dialog", { name: "Your session has ended" })).toHaveLength(
        1,
      );
      await waitFor(() => expect(calls.filter((call) => call.method === "PATCH")).toHaveLength(2));
      fireEvent.change(passwordField(), { target: { value: "secret123" } });
      fireEvent.click(screen.getByRole("button", { name: "Sign in and continue" }));

      expect(await screen.findByText("Saved: Twice")).toBeInTheDocument();
      await waitFor(() => expect(calls.filter((call) => call.method === "PATCH")).toHaveLength(4));
      expect(calls.filter((call) => call.path === "/api/auth/login")).toHaveLength(1);
      expect(screen.queryByText("Save failed")).not.toBeInTheDocument();
    });

    it("asks again instead of looping when the repeated request meets another 401", async () => {
      const session: Session = { valid: true, who: ALICE, dropNextSave: true };
      const calls = mockApi(backend(session), true);
      const saves = () => calls.filter((call) => call.method === "PATCH");

      renderPage();
      expect(await screen.findByText("Loaded: from Alice")).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("My note"), { target: { value: "Again" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await screen.findByRole("dialog", { name: "Your session has ended" });
      session.dropNextSave = true;

      fireEvent.change(passwordField(), { target: { value: "secret123" } });
      fireEvent.click(screen.getByRole("button", { name: "Sign in and continue" }));
      await waitFor(() => expect(saves()).toHaveLength(2));
      expect(
        await screen.findByRole("dialog", { name: "Your session has ended" }),
      ).toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(saves()).toHaveLength(2);
      expect(screen.queryByText(/Saved:/)).not.toBeInTheDocument();

      fireEvent.change(passwordField(), { target: { value: "secret123" } });
      fireEvent.click(screen.getByRole("button", { name: "Sign in and continue" }));
      expect(await screen.findByText("Saved: Again")).toBeInTheDocument();
      expect(saves()).toHaveLength(3);
    });

    it("holds the page still while open and lets it go after signing in", async () => {
      const session = { valid: true, who: ALICE };
      mockApi(backend(session), true);

      await expireMidUse(session);
      expect(pageUnderTheDialog().inert).toBe(true);
      signIn();

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(pageUnderTheDialog().inert).toBe(false);
    });

    it("shows that it is signing in and accepts nothing else meanwhile", async () => {
      let answer: () => void = () => {};
      const session: Session = {
        valid: true,
        who: ALICE,
        answerLogin: new Promise<void>((resolve) => {
          answer = resolve;
        }),
      };
      mockApi(backend(session), true);

      const dialog = await expireMidUse(session);
      signIn();

      const button = await within(dialog).findByRole("button", { name: "Signing in…" });
      expect(button).toBeDisabled();
      expect(button).toHaveAttribute("aria-busy", "true");
      expect(passwordField()).toBeDisabled();
      expect(within(dialog).getByRole("button", { name: "Show password" })).toBeDisabled();
      expect(within(dialog).getByRole("button", { name: "Use another account" })).toBeDisabled();

      await act(async () => answer());
      expect(await screen.findByText("Saved: A quiet ending")).toBeInTheDocument();
    });

    it("keeps Tab and Shift+Tab inside the dialog", async () => {
      const session = { valid: true, who: ALICE };
      mockApi(backend(session), true);

      const dialog = await expireMidUse(session);
      const another = within(dialog).getByRole("button", { name: "Use another account" });
      another.focus();
      fireEvent.keyDown(another, { key: "Tab" });
      expect(passwordField()).toHaveFocus();

      fireEvent.keyDown(passwordField(), { key: "Tab", shiftKey: true });
      expect(another).toHaveFocus();
    });

    it("gives focus back to where it was and reloads the page's data in place", async () => {
      const session = { valid: true, who: ALICE };
      const calls = mockApi(backend(session), true);
      const reads = () => calls.filter((call) => call.method === "GET" && call.path === NOTE);

      renderPage();
      expect(await screen.findByText("Loaded: from Alice")).toBeInTheDocument();
      const note = screen.getByLabelText("My note", { selector: "textarea" });
      note.focus();
      fireEvent.change(note, { target: { value: "Back here" } });
      session.valid = false;
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await screen.findByRole("dialog", { name: "Your session has ended" });
      expect(reads()).toHaveLength(1);

      signIn();

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      await waitFor(() => expect(note).toHaveFocus());
      await waitFor(() => expect(reads()).toHaveLength(2));
    });

    it("keeps the field focused and says so when the password is wrong", async () => {
      const session = { valid: true, who: ALICE };
      mockApi(backend(session), true);

      await expireMidUse(session);
      fireEvent.change(passwordField(), { target: { value: "nope" } });
      fireEvent.click(screen.getByRole("button", { name: "Sign in and continue" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("Wrong password");
      await waitFor(() => expect(passwordField()).toHaveFocus());
      expect(passwordField()).toHaveValue("");
      expect(passwordField()).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByRole("dialog", { name: "Your session has ended" })).toBeVisible();

      fireEvent.change(passwordField(), { target: { value: "s" } });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("forgets the reader and opens the sign-in page for another account", async () => {
      const session = { valid: true, who: ALICE };
      mockApi(backend(session), true);

      await expireMidUse(session);
      expect(localStorage.getItem(FLAG)).not.toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Use another account" }));

      await waitFor(() => expect(opened).toHaveBeenCalledWith("/login"));
      expect(localStorage.getItem(FLAG)).toBeNull();
      expect(await screen.findByText("Save failed")).toBeInTheDocument();
    });
  });

  describe("when a page is opened after the session ran out", () => {
    it("shows the remembered reader over a placeholder instead of sending them away", async () => {
      localStorage.setItem(FLAG, JSON.stringify(ALICE));
      const session = { valid: false, who: null };
      mockApi(backend(session), false);
      renderPage();

      const dialog = await screen.findByRole("dialog", { name: "Your session has ended" });
      expect(within(dialog).getByText("Alice")).toBeVisible();
      expect(within(dialog).getByText("alice@example.com")).toBeVisible();
      expect(screen.queryByText(/Loaded:/)).not.toBeInTheDocument();
      expect(opened).not.toHaveBeenCalled();
    });

    it("opens the page the reader asked for once they sign in", async () => {
      localStorage.setItem(FLAG, JSON.stringify(ALICE));
      const session = { valid: false, who: null };
      mockApi(backend(session), false);
      renderPage();

      await screen.findByRole("dialog", { name: "Your session has ended" });
      fireEvent.change(passwordField(), { target: { value: "secret123" } });
      fireEvent.click(screen.getByRole("button", { name: "Sign in and continue" }));

      expect(await screen.findByText("Loaded: from Alice")).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(opened).not.toHaveBeenCalled();
    });

    it("asks for the email too when nobody is remembered on this device", async () => {
      localStorage.setItem(FLAG, "1");
      const session = { valid: false, who: null };
      mockApi(backend(session), false);
      renderPage();

      const dialog = await screen.findByRole("dialog", { name: "Your session has ended" });
      const email = within(dialog).getByLabelText("Email");
      await waitFor(() => expect(email).toHaveFocus());
      expect(email).toHaveAttribute("autocomplete", "username");

      fireEvent.change(email, { target: { value: "alice@example.com" } });
      fireEvent.change(passwordField(), { target: { value: "wrong" } });
      fireEvent.click(screen.getByRole("button", { name: "Sign in and continue" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "That email and password do not match an account.",
      );

      fireEvent.change(email, { target: { value: "alice@example.co" } });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it.each([
      ["text that is not JSON", "{not json"],
      ["an object of another shape", '{"id":1}'],
    ])("asks for the email when the device holds %s", async (_, stored) => {
      localStorage.setItem(FLAG, stored);
      mockApi(backend({ valid: false, who: null }), false);
      renderPage();

      const dialog = await screen.findByRole("dialog", { name: "Your session has ended" });
      expect(within(dialog).getByLabelText("Email")).toHaveValue("");
    });

    it("opens Home afresh when the account signing in is not the remembered one", async () => {
      localStorage.setItem(FLAG, JSON.stringify(ALICE));
      mockApi(backend({ valid: false, who: null, signInAs: BOB }), false);
      renderPage();

      await screen.findByRole("dialog", { name: "Your session has ended" });
      signIn();

      await waitFor(() => expect(opened).toHaveBeenCalledWith("/dashboard"));
      expect(screen.queryByText(/Loaded:/)).not.toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem(FLAG) ?? "null")).toEqual(BOB);
    });

    it("forgets the reader and opens the sign-in page for another account", async () => {
      localStorage.setItem(FLAG, JSON.stringify(ALICE));
      const session = { valid: false, who: null };
      mockApi(backend(session), false);
      renderPage();

      await screen.findByRole("dialog", { name: "Your session has ended" });
      fireEvent.click(screen.getByRole("button", { name: "Use another account" }));
      await waitFor(() => expect(opened).toHaveBeenCalledWith("/login"));
      expect(localStorage.getItem(FLAG)).toBeNull();
    });

    it("leaves the public pages alone", async () => {
      route.pathname = "/login";
      localStorage.setItem(FLAG, JSON.stringify(ALICE));
      mockApi(backend({ valid: false, who: null }), false);
      renderPage();

      expect(await screen.findByRole("link", { name: "Sign in" })).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("speaks Russian with the decided wording", async () => {
      act(() => setLocale("ru"));
      localStorage.setItem(FLAG, JSON.stringify(ALICE));
      mockApi(backend({ valid: false, who: null }), false);
      renderPage();

      const dialog = await screen.findByRole("dialog", { name: "Сессия закончилась" });
      expect(
        within(dialog).getByText(
          "Вы давно не заходили, поэтому нужно войти снова. После входа откроется эта же страница.",
        ),
      ).toBeVisible();
      expect(within(dialog).getByRole("button", { name: "Войти и продолжить" })).toBeVisible();
      expect(within(dialog).getByRole("button", { name: "Войти в другой аккаунт" })).toBeVisible();
    });
  });

  describe("when the sign-in answers with another account", () => {
    it("clears the previous reader's data and opens Home afresh", async () => {
      const session: Session = { valid: true, who: ALICE, signInAs: BOB };
      mockApi(backend(session), true);

      await expireMidUse(session);
      fireEvent.change(passwordField(), { target: { value: "secret123" } });
      fireEvent.click(screen.getByRole("button", { name: "Sign in and continue" }));

      await waitFor(() => expect(opened).toHaveBeenCalledWith("/dashboard"));
      expect(screen.getByText("Loaded: nothing")).toBeInTheDocument();
      expect(screen.queryByText(/Saved:/)).not.toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem(FLAG) ?? "null")).toEqual(BOB);
    });
  });
});
