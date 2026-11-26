"use client";

import { useSyncExternalStore } from "react";
import type { ToastMessage } from "@/components/toast";

type Listener = () => void;

let current: ToastMessage | null = null;
let nextId = 1;
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) listener();
}

export function showFlashToast(toast: Omit<ToastMessage, "id">) {
  current = { ...toast, id: nextId++ };
  emit();
}

export function dismissFlashToast() {
  current = null;
  emit();
}

function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useFlashToast() {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}
