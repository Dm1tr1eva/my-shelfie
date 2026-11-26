"use client";

import { Toast } from "@/components/toast";
import { dismissFlashToast, useFlashToast } from "@/lib/flash-toast";

export function FlashToast() {
  const toast = useFlashToast();
  return <Toast toast={toast} onDismiss={dismissFlashToast} />;
}
