import { describe, it, expect, vi, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TOAST_DURATION_MS, Toast, UNDO_TOAST_DURATION_MS, type ToastMessage } from "./toast";
import { finishAnimation, pretendAnimations } from "@/test/helpers";

function renderToast(toast: ToastMessage) {
  const onDismiss = vi.fn();
  render(<Toast toast={toast} onDismiss={onDismiss} />);
  return onDismiss;
}

describe("Toast", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("goes away by itself after a few seconds", () => {
    vi.useFakeTimers();
    const onDismiss = renderToast({ id: 1, tone: "done", text: "Saved" });

    expect(screen.getByRole("status")).toHaveTextContent("Saved");
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS - 1));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("stays for its own duration when it asks for a longer one", () => {
    vi.useFakeTimers();
    const onDismiss = renderToast({
      id: 1,
      tone: "done",
      text: "Added",
      durationMs: UNDO_TOAST_DURATION_MS,
      onUndo: vi.fn(),
    });

    act(() => vi.advanceTimersByTime(UNDO_TOAST_DURATION_MS - 1));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("waits while the pointer is on it and goes on with the time that was left", () => {
    vi.useFakeTimers();
    const onDismiss = renderToast({ id: 1, tone: "done", text: "Saved", onUndo: vi.fn() });
    const card = screen.getByText("Saved").parentElement!;

    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS - 1000));
    fireEvent.pointerEnter(card);
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS * 4));
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.pointerLeave(card);
    act(() => vi.advanceTimersByTime(999));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("waits while the keyboard focus is on its button", () => {
    vi.useFakeTimers();
    const onDismiss = renderToast({ id: 1, tone: "done", text: "Saved", onUndo: vi.fn() });
    const undo = screen.getByRole("button", { name: "Undo" });

    act(() => undo.focus());
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS * 4));
    expect(onDismiss).not.toHaveBeenCalled();

    act(() => undo.blur());
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("runs Undo and goes away when Undo is pressed", () => {
    const onUndo = vi.fn();
    const onDismiss = renderToast({ id: 1, tone: "done", text: "Saved", onUndo });

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));

    expect(onUndo).toHaveBeenCalledOnce();
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("keeps an error on screen with Retry until it is dismissed", () => {
    vi.useFakeTimers();
    const onRetry = vi.fn();
    const onDismiss = renderToast({ id: 1, tone: "error", text: "Could not save", onRetry });

    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS * 3));

    expect(onDismiss).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Could not save");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("slides away before it is dismissed when its time is up", () => {
    vi.useFakeTimers();
    const animations = pretendAnimations();
    const onDismiss = renderToast({ id: 1, tone: "done", text: "Saved" });
    const card = screen.getByText("Saved").parentElement as HTMLElement;

    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS));

    expect(card.className).toContain("animate-rise-out");
    expect(onDismiss).not.toHaveBeenCalled();
    finishAnimation(card);
    expect(onDismiss).toHaveBeenCalledOnce();
    animations.mockRestore();
  });

  it("runs Undo at once, once, and slides away before it is dismissed", () => {
    const animations = pretendAnimations();
    const onUndo = vi.fn();
    const onDismiss = renderToast({ id: 1, tone: "done", text: "Saved", onUndo });
    const card = screen.getByText("Saved").parentElement as HTMLElement;
    const undo = screen.getByRole("button", { name: "Undo" });

    fireEvent.click(undo);
    fireEvent.click(undo);

    expect(onUndo).toHaveBeenCalledOnce();
    expect(undo).toBeDisabled();
    expect(card.className).toContain("animate-rise-out");
    expect(onDismiss).not.toHaveBeenCalled();
    finishAnimation(card);
    expect(onDismiss).toHaveBeenCalledOnce();
    animations.mockRestore();
  });
});
