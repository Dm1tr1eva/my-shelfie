import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { ConfirmDialog } from "./confirm-dialog";
import { finishAnimation, pretendAnimations } from "@/test/helpers";

function held() {
  let settle: (done: boolean) => void = () => {};
  const promise = new Promise<boolean>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

function Harness({
  onConfirm = async () => true,
  onCancel = () => {},
  onConfirmed,
}: {
  onConfirm?: () => Promise<boolean>;
  onCancel?: () => void;
  onConfirmed?: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Delete book
      </button>
      {open && (
        <ConfirmDialog
          title="Delete “Ash”?"
          text="This cannot be undone."
          cancelLabel="Cancel"
          confirmLabel="Delete"
          onCancel={() => {
            onCancel();
            setOpen(false);
          }}
          onConfirm={onConfirm}
          onConfirmed={
            onConfirmed &&
            (() => {
              onConfirmed();
              setOpen(false);
            })
          }
        />
      )}
    </>
  );
}

function open() {
  const opener = screen.getByRole("button", { name: "Delete book" });
  opener.focus();
  fireEvent.click(opener);
  return opener;
}

describe("ConfirmDialog", () => {
  it("puts the focus on Cancel, the safe choice", () => {
    render(<Harness />);
    open();

    const dialog = screen.getByRole("alertdialog", { name: "Delete “Ash”?" });
    expect(dialog).toHaveAccessibleDescription("This cannot be undone.");
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });

  it("closes on Escape and gives the focus back to what opened it", () => {
    render(<Harness />);
    const opener = open();

    fireEvent.keyDown(screen.getByRole("button", { name: "Cancel" }), { key: "Escape" });

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("keeps Escape from the listeners under it, wherever the focus is, so a panel under it stays", () => {
    render(<Harness />);
    open();
    const heard: string[] = [];
    const listen = (event: KeyboardEvent) => heard.push(event.key);
    document.addEventListener("keydown", listen);

    act(() => (document.activeElement as HTMLElement).blur());
    fireEvent.keyDown(document.body, { key: "Escape" });
    document.removeEventListener("keydown", listen);

    expect(heard).toEqual([]);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("keeps Tab between its two buttons", () => {
    render(<Harness />);
    open();
    const cancel = screen.getByRole("button", { name: "Cancel" });
    const remove = screen.getByRole("button", { name: "Delete" });

    remove.focus();
    fireEvent.keyDown(remove, { key: "Tab" });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(cancel, { key: "Tab", shiftKey: true });
    expect(remove).toHaveFocus();
  });

  it("confirms only with the destructive button", async () => {
    const onConfirm = vi.fn(async () => true);
    render(<Harness onConfirm={onConfirm} />);
    open();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onConfirm).not.toHaveBeenCalled();

    open();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    });
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("plays its closing animation before it goes when Cancel is pressed", () => {
    const animations = pretendAnimations();
    render(<Harness />);
    open();
    const dialog = screen.getByRole("alertdialog");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(dialog.className).toContain("animate-pop-out");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    finishAnimation(dialog);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    animations.mockRestore();
  });

  it("waits for its action with Cancel, Escape and the backdrop unavailable, then slides away and hands over", async () => {
    const animations = pretendAnimations();
    const action = held();
    const onCancel = vi.fn();
    const onConfirmed = vi.fn();
    render(
      <Harness onConfirm={() => action.promise} onCancel={onCancel} onConfirmed={onConfirmed} />,
    );
    open();
    const dialog = screen.getByRole("alertdialog");
    const cancel = screen.getByRole("button", { name: "Cancel" });
    const remove = screen.getByRole("button", { name: "Delete" });

    fireEvent.click(remove);
    expect(cancel).toBeDisabled();
    expect(remove).toBeDisabled();
    fireEvent.click(cancel);
    fireEvent.keyDown(dialog, { key: "Escape" });
    fireEvent.click(dialog.previousElementSibling as HTMLElement);
    expect(dialog.className).not.toContain("-out");

    await act(async () => action.settle(true));
    expect(dialog.className).toContain("animate-pop-out");
    expect(remove).toBeDisabled();
    expect(onConfirmed).not.toHaveBeenCalled();
    finishAnimation(dialog);
    expect(onConfirmed).toHaveBeenCalledOnce();
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    animations.mockRestore();
  });

  it("slides away as if cancelled when its action fails", async () => {
    const animations = pretendAnimations();
    const action = held();
    const onCancel = vi.fn();
    const onConfirmed = vi.fn();
    render(
      <Harness onConfirm={() => action.promise} onCancel={onCancel} onConfirmed={onConfirmed} />,
    );
    open();
    const dialog = screen.getByRole("alertdialog");

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await act(async () => action.settle(false));
    expect(dialog.className).toContain("animate-pop-out");
    finishAnimation(dialog);

    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirmed).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    animations.mockRestore();
  });

  it("keeps handing over when Escape is pressed while it slides away after its action", async () => {
    const animations = pretendAnimations();
    const onCancel = vi.fn();
    const onConfirmed = vi.fn();
    render(<Harness onCancel={onCancel} onConfirmed={onConfirmed} />);
    open();
    const dialog = screen.getByRole("alertdialog");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    });
    expect(dialog.className).toContain("animate-pop-out");
    fireEvent.keyDown(dialog, { key: "Escape" });
    finishAnimation(dialog);

    expect(onConfirmed).toHaveBeenCalledOnce();
    expect(onCancel).not.toHaveBeenCalled();
    animations.mockRestore();
  });
});
