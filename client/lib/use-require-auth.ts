"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "./auth-context";
import { withNext } from "./return-to";

export function useRequireAuth() {
  const router = useRouter();
  const auth = useAuth();

  useEffect(() => {
    if (auth.status === "anonymous") {
      router.replace(withNext("/login", `${window.location.pathname}${window.location.search}`));
    }
  }, [auth.status, router]);

  return auth;
}
