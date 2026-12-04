"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useSWRConfig } from "swr";
import { apiFetch, ApiError } from "./api";
import { forgetSignedIn, rememberSignedIn, wasSignedIn } from "./signed-in-flag";

export type User = { id: string; email: string; name: string };

type Status = "loading" | "authenticated" | "anonymous";

type AuthContextValue = {
  user: User | null;
  status: Status;
  expired: boolean;
  signedOut: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [expired, setExpired] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const { mutate } = useSWRConfig();
  const forgetCachedData = useCallback(
    () => mutate(() => true, undefined, { revalidate: false }),
    [mutate],
  );

  useEffect(() => {
    let cancelled = false;

    apiFetch<User | null>("/api/auth/me")
      .then((me) => {
        if (cancelled) return;
        if (me) rememberSignedIn();
        setExpired(!me && wasSignedIn());
        setUser(me);
        setStatus(me ? "authenticated" : "anonymous");
      })
      .catch(() => {
        if (cancelled) return;
        setUser(null);
        setStatus("anonymous");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const me = await apiFetch<User>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      await forgetCachedData();
      rememberSignedIn();
      setExpired(false);
      setUser(me);
      setStatus("authenticated");
    },
    [forgetCachedData],
  );

  const register = useCallback(
    async (email: string, password: string, name: string) => {
      await apiFetch<User>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ email, password, name }),
      });
      await login(email, password);
    },
    [login],
  );

  const logout = useCallback(async () => {
    await apiFetch<void>("/api/auth/logout", { method: "POST" });
    forgetSignedIn();
    setExpired(false);
    setSignedOut(true);
    await forgetCachedData();
    setUser(null);
    setStatus("anonymous");
  }, [forgetCachedData]);

  return (
    <AuthContext.Provider value={{ user, status, expired, signedOut, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return context;
}

export { ApiError };
