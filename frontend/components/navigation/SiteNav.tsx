"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowUpRight, FileUser, LogOut, Mic2 } from "lucide-react";
import api from "@/config/api";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/stores/authStore";

export function SiteNav() {
  const pathname = usePathname();
  const router = useRouter();
  const signedIn = useAuthStore((state) => state.isAuthenticated);
  const setAuthenticated = useAuthStore((state) => state.setAuthenticated);
  const clearAuthentication = useAuthStore((state) => state.clearAuthentication);

  useEffect(() => {
    window.sessionStorage.removeItem("token");
    let active = true;
    api.get("/auth/me")
      .then((response) => {
        if (active) setAuthenticated(response.data?.user?.email ?? null);
      })
      .catch(() => {
        if (active) clearAuthentication();
      });
    return () => { active = false; };
  }, [pathname, setAuthenticated, clearAuthentication]);

  async function signOut() {
    try {
      await api.post("/auth/signout");
    } catch {
      // Clear the local session even if the server is unavailable.
    }
    clearAuthentication();
    router.push("/");
  }

  return (
    <div className="flex items-center gap-1 sm:gap-2">
      {signedIn ? (
        <>
          <Button aria-label="Resume optimizer" variant="ghost" size="sm" render={<Link href="/resume" />}><FileUser /><span className="hidden lg:inline">Resume optimizer</span></Button>
          <Button aria-label="Mock interview" variant="ghost" size="sm" render={<Link href="/mock-interview/session-context-creation" />}><Mic2 /><span className="hidden lg:inline">Mock interview</span></Button>
          <Button aria-label="History" variant="ghost" size="sm" render={<Link href="/history" />}><FileUser /><span className="hidden lg:inline">History</span></Button>
          <Button type="button" variant="outline" size="sm" onClick={signOut}>Sign out <LogOut /></Button>
        </>
      ) : (
        <Button variant="outline" size="sm" render={<Link href="/signin" />}>Sign in <ArrowUpRight /></Button>
      )}
    </div>
  );
}
