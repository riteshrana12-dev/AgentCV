"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, FileUser, History, LayoutDashboard, LogOut, Menu, Mic2, X } from "lucide-react";
import api from "@/config/api";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { useAuthStore } from "@/stores/authStore";

const publicLinks = [
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#resume-workflow", label: "Resume" },
  { href: "/#interview-workflow", label: "Interview" },
];

export function SiteNav() {
  const pathname = usePathname();
  const router = useRouter();
  const shouldReduceMotion = useReducedMotion();
  const [menuOpen, setMenuOpen] = useState(false);
  const signedIn = useAuthStore((state) => state.isAuthenticated);
  const setAuthenticated = useAuthStore((state) => state.setAuthenticated);
  const clearAuthentication = useAuthStore((state) => state.clearAuthentication);

  useEffect(() => {
    if (["/dashboard", "/resume", "/history", "/mock-interview"].some((route) => pathname === route || pathname.startsWith(`${route}/`))) return;
    window.sessionStorage.removeItem("token");
    let active = true;
    api.get("/auth/me")
      .then((response) => {
        if (active) setAuthenticated(response.data?.user?.email ?? null, response.data?.user?.name ?? null);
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

  const appLinks = [
    { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
    { href: "/resume", label: "Resume optimizer", icon: FileUser },
    { href: "/mock-interview/session-context-creation", label: "Mock interview", icon: Mic2 },
    { href: "/history", label: "History", icon: History },
  ];

  return (
    <div className="site-nav-content">
      <nav aria-label="Main navigation" className="site-nav-desktop">
        {signedIn ? appLinks.map(({ href, label, icon: Icon }) => (
          <Button key={href} aria-label={label} variant="ghost" size="sm" render={<Link href={href} />}>
            <Icon aria-hidden="true" /><span className="hidden xl:inline">{label}</span>
          </Button>
        )) : publicLinks.map((item) => (
          <Link className="site-nav-link" href={item.href} key={item.href}>{item.label}</Link>
        ))}
      </nav>

      <div className="site-nav-actions">
        <ThemeToggle />
        {signedIn ? (
          <Button type="button" variant="outline" size="sm" onClick={signOut}>
            Sign out <LogOut aria-hidden="true" />
          </Button>
        ) : (
          <Button variant="default" size="sm" className="site-get-started" render={<Link href="/signup" />}>
            Get started <ArrowRight aria-hidden="true" />
          </Button>
        )}
      </div>

      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="site-mobile-toggle"
        aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={menuOpen}
        aria-controls="site-mobile-menu"
        onClick={() => setMenuOpen((open) => !open)}
      >
        {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
      </Button>

      <AnimatePresence>
        {menuOpen && (
          <motion.nav
            id="site-mobile-menu"
            aria-label="Mobile navigation"
            className="site-mobile-menu"
            initial={shouldReduceMotion ? false : { opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.18 }}
          >
            {signedIn
              ? appLinks.map(({ href, label, icon: Icon }) => (
                  <Link key={href} href={href} className="site-mobile-link" onClick={() => setMenuOpen(false)}>
                    <Icon aria-hidden="true" />{label}
                  </Link>
                ))
              : publicLinks.map(({ href, label }) => (
                  <Link key={href} href={href} className="site-mobile-link" onClick={() => setMenuOpen(false)}>{label}</Link>
                ))}
            {signedIn ? (
              <button className="site-mobile-link" type="button" onClick={signOut}><LogOut aria-hidden="true" />Sign out</button>
            ) : (
              <div className="site-mobile-auth">
                <Link href="/signup">Get started <ArrowRight aria-hidden="true" /></Link>
              </div>
            )}
          </motion.nav>
        )}
      </AnimatePresence>
    </div>
  );
}
