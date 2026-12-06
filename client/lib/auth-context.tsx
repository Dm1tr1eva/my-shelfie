"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { apiFetch, ApiError, setSignInGate } from "./api";
import { AFTER_SIGN_IN, browser } from "./return-to";
import {
  forgetSignedIn,
  rememberedReader,
  rememberSignedIn,
  wasSignedIn,
  type RememberedReader,
} from "./signed-in-flag";

export type User = { id: string; email: string; name: string };

type Status = "loading" | "authenticated" | "anonymous";

type AuthContextValue = {
  user: User | null;
  status: Status;
  expired: boolean;
  interrupted: boolean;
  interruption: number;
  returning: RememberedReader | null;
  signedOut: boolean;
  login: (email: string, password: string) => Promise<void>;
  signInAgain: (email: string, password: string) => Promise<() => boolean>;
  switchAccount: () => boolean;
  register: (email: string, password: string, name: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [expired, setExpired] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [interruption, setInterruption] = useState(0);
  const [remembered, setRemembered] = useState<RememberedReader | null>(null);
  const waiting = useRef<{ promise: Promise<boolean>; release: (retry: boolean) => void } | null>(
    null,
  );
  const { mutate } = useSWRConfig();
  const forgetCachedData = useCallback(
    () => mutate(() => true, undefined, { revalidate: false }),
    [mutate],
  );

  const release = useCallback((retry: boolean) => {
    waiting.current?.release(retry);
    waiting.current = null;
  }, []);

  useEffect(() => {
    if (status !== "authenticated") return;
    setSignInGate(() => {
      if (!waiting.current) {
        let release: (retry: boolean) => void = () => {};
        const promise = new Promise<boolean>((resolve) => {
          release = resolve;
        });
        waiting.current = { promise, release };
        setInterrupted(true);
        setInterruption((count) => count + 1);
      }
      return waiting.current.promise;
    });
    return () => setSignInGate(null);
  }, [status]);

  useEffect(() => {
    let cancelled = false;

    apiFetch<User | null>("/api/auth/me")
      .then((me) => {
        if (cancelled) return;
        if (me) rememberSignedIn(me);
        setExpired(!me && wasSignedIn());
        setRemembered(me ? null : rememberedReader());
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
      rememberSignedIn(me);
      setExpired(false);
      setUser(me);
      setStatus("authenticated");
    },
    [forgetCachedData],
  );

  const signInAgain = useCallback(
    async (email: string, password: string) => {
      const me = await apiFetch<User>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      rememberSignedIn(me);
      const known = user ?? remembered;

      if (known && known.id !== me.id) {
        return () => {
          void forgetCachedData().then(() => {
            release(false);
            browser.open(AFTER_SIGN_IN);
          });
          return true;
        };
      }

      return () => {
        setUser(me);
        setStatus("authenticated");
        setExpired(false);
        setInterrupted(false);
        setRemembered(null);
        release(true);
        void mutate(() => true);
        return false;
      };
    },
    [user, remembered, forgetCachedData, release, mutate],
  );

  const switchAccount = useCallback(() => {
    forgetSignedIn();
    void forgetCachedData().then(() => {
      release(false);
      browser.open("/login");
    });
    return true;
  }, [forgetCachedData, release]);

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
    setRemembered(null);
    setSignedOut(true);
    await forgetCachedData();
    setUser(null);
    setStatus("anonymous");
  }, [forgetCachedData]);

  return (
    <AuthContext.Provider
      value={{
        user,
        status,
        expired,
        interrupted,
        interruption,
        returning: user ?? remembered,
        signedOut,
        login,
        signInAgain,
        switchAccount,
        register,
        logout,
      }}
    >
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
