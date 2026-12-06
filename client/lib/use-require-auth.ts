"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "./auth-context";
import { withNext } from "./return-to";

export function useRequireAuth() {
  const router = useRouter();
  const auth = useAuth();

  useEffect(() => {
    if (auth.status !== "anonymous" || auth.expired) return;
    const here = `${window.location.pathname}${window.location.search}`;
    router.replace(auth.signedOut ? "/login" : withNext("/login", here));
  }, [auth.status, auth.expired, auth.signedOut, router]);

  return auth;
}
