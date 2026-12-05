"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowUpRight, FileUser, LogOut, Mic2 } from "lucide-react";
import api from "@/config/api";
import { Button } from "@/components/ui/button";

export function SiteNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    setSignedIn(Boolean(sessionStorage.getItem("token")));
  }, [pathname]);

  async function signOut() {
    try {
      await api.post("/auth/signout");
    } catch {
      // Clear the local session even if the server is unavailable.
    }
    sessionStorage.removeItem("token");
    setSignedIn(false);
    router.push("/");
  }

  return (
    <div className="flex items-center gap-1 sm:gap-2">
      {signedIn ? (
        <>
          <Button aria-label="Resume optimizer" variant="ghost" size="sm" render={<Link href="/resume" />}><FileUser /><span className="hidden lg:inline">Resume optimizer</span></Button>
          <Button aria-label="Mock interview" variant="ghost" size="sm" render={<Link href="/mock-interview/session-context-creation" />}><Mic2 /><span className="hidden lg:inline">Mock interview</span></Button>
          <Button aria-label="Resume history" variant="ghost" size="sm" render={<Link href="/resume/history" />}><FileUser /><span className="hidden lg:inline">History</span></Button>
          <Button type="button" variant="outline" size="sm" onClick={signOut}>Sign out <LogOut /></Button>
        </>
      ) : (
        <Button variant="outline" size="sm" render={<Link href="/signin" />}>Sign in <ArrowUpRight /></Button>
      )}
    </div>
  );
}
