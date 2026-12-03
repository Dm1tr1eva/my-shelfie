"use client";

import { createContext, useContext, useEffect, useRef, useState, type RefObject } from "react";

export type ExitDone = () => void | boolean;

export const OverlayClose = createContext<(() => void) | null>(null);

export function useOverlayClose(fallback: () => void) {
  return useContext(OverlayClose) ?? fallback;
}

function animates(node: HTMLElement) {
  const name = getComputedStyle(node).animationName;
  return Boolean(name) && name !== "none";
}

export function useExit<T extends HTMLElement>(node: RefObject<T | null>, onDone: ExitDone) {
  const done = useRef(onDone);
  const then = useRef<ExitDone | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  function finish() {
    const next = then.current ?? done.current;
    if (next() !== true) setLeaving(false);
  }

  function leaveThen(next?: ExitDone) {
    if (leaving) return;
    then.current = next ?? null;
    if (node.current && animates(node.current)) setLeaving(true);
    else (next ?? done.current)();
  }

  function leave() {
    leaveThen();
  }

  function onAnimationEnd(event: React.AnimationEvent<T>) {
    if (leaving && event.target === event.currentTarget) finish();
  }

  return { leaving, leave, leaveThen, onAnimationEnd };
}
