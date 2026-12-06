"use client";

import { usePathname } from "next/navigation";
import { AppNav } from "@/components/app-nav";
import { AuthLoading } from "@/components/auth-loading";
import { MobileHeader } from "@/components/mobile-header";
import { PublicHeader } from "@/components/public-header";
import { SessionExpiredDialog } from "@/components/session-expired-dialog";
import { SessionShell } from "@/components/session-shell";
import { SiteFooter } from "@/components/site-footer";
import { TabBar } from "@/components/tab-bar";
import { useAuth } from "@/lib/auth-context";

const PUBLIC_PATHS = ["/", "/login", "/register", "/privacy"];

export function AppFrame({ children }: { children: React.ReactNode }) {
  const { status, expired, interrupted, interruption } = useAuth();
  const pathname = usePathname();
  const signedIn = status === "authenticated";
  const isPublic = PUBLIC_PATHS.includes(pathname);
  const waiting = status === "loading" && !isPublic;

  if (status === "anonymous" && expired && !isPublic) {
    return (
      <>
        <SessionShell />
        <SessionExpiredDialog />
      </>
    );
  }

  return (
    <>
      {signedIn ? (
        <>
          <AppNav />
          <MobileHeader />
        </>
      ) : (
        <PublicHeader showSignIn={status === "anonymous"} />
      )}
      <div
        className={`flex flex-1 flex-col ${signedIn ? "pb-[calc(100px+env(safe-area-inset-bottom))] md:pb-0" : ""}`}
      >
        {waiting ? <AuthLoading /> : children}
        <SiteFooter />
      </div>
      {signedIn && <TabBar />}
      {interrupted && <SessionExpiredDialog key={interruption} />}
    </>
  );
}
