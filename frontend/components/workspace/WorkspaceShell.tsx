"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  FileChartColumn,
  FileText,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Mic2,
  X,
} from "lucide-react";
import api from "@/config/api";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthStore } from "@/stores/authStore";

const navigation = [
  {
    href: "/dashboard",
    label: "Overview",
    section: "Workspace",
    icon: LayoutDashboard,
  },
  {
    href: "/resume",
    label: "Resume workspace",
    section: "Preparation",
    icon: FileText,
  },
  {
    href: "/history",
    label: "Resume history",
    section: "Preparation",
    icon: FileChartColumn,
  },
  {
    href: "/mock-interview/session-context-creation",
    label: "AI interview",
    section: "Practice",
    icon: Mic2,
  },
  {
    href: "/history?tab=interview",
    label: "Interview history",
    section: "Practice",
    icon: Activity,
  },
  {
    href: "/roadmaps",
    label: "Learning roadmaps",
    section: "Growth",
    icon: Map,
  },
];

function isActive(pathname: string, href: string) {
  const route = href.split("?")[0];
  if (route === "/history") return pathname === "/history";
  if (route === "/mock-interview/session-context-creation")
    return pathname.startsWith("/mock-interview");
  return pathname === route || pathname.startsWith(`${route}/`);
}

function WorkspaceNavigation({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const sections = [...new Set(navigation.map((item) => item.section))];
  return (
    <nav className="workspace-nav" aria-label="Workspace navigation">
      {sections.map((section) => (
        <div className="workspace-nav-section" key={section}>
          {!collapsed && <p className="workspace-nav-label">{section}</p>}
          {navigation
            .filter((item) => item.section === section)
            .map(({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  aria-label={collapsed ? label : undefined}
                  title={collapsed ? label : undefined}
                  onClick={onNavigate}
                  className={`workspace-nav-link ${active ? "is-active" : ""} ${collapsed ? "is-collapsed" : ""}`}
                >
                  {active && (
                    <motion.i
                      className="workspace-active-rail"
                      layoutId="workspace-active-rail"
                      aria-hidden="true"
                    />
                  )}
                  <Icon aria-hidden="true" />
                  {!collapsed && <span>{label}</span>}
                </Link>
              );
            })}
        </div>
      ))}
    </nav>
  );
}

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const setAuthenticated = useAuthStore((state) => state.setAuthenticated);
  const clearAuthentication = useAuthStore(
    (state) => state.clearAuthentication,
  );
  const [email, setEmail] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api
      .get("/auth/me", { signal: controller.signal })
      .then((response) => {
        const userEmail = response.data?.user?.email;
        if (typeof userEmail !== "string")
          throw new Error("Authentication is required.");
        const userName =
          typeof response.data?.user?.name === "string"
            ? response.data.user.name
            : null;
        setEmail(userEmail);
        setAuthenticated(userEmail, userName);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        clearAuthentication();
        const returnTo = `${window.location.pathname}${window.location.search}`;
        router.replace(`/signin?next=${encodeURIComponent(returnTo)}`);
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, [clearAuthentication, router, setAuthenticated]);

  async function signOut() {
    try {
      await api.post("/auth/signout");
    } catch {
      // The backend clears cookies on sign-out; local navigation still exits the protected workspace.
    }
    clearAuthentication();
    router.replace("/");
  }

  if (checking) {
    return (
      <div
        className="workspace-shell workspace-shell--checking"
        aria-label="Loading your workspace"
      >
        <aside className="workspace-sidebar">
          <Skeleton className="h-10 w-36" />
          <Skeleton className="mt-12 h-9 w-full" />
          <Skeleton className="mt-3 h-9 w-full" />
          <Skeleton className="mt-3 h-9 w-full" />
        </aside>
        <div className="workspace-loading-main">
          <Skeleton className="h-9 w-52" />
          <Skeleton className="mt-8 h-48 w-full" />
        </div>
      </div>
    );
  }

  if (!email) return null;

  return (
    <div className={`workspace-shell ${collapsed ? "is-collapsed" : ""}`}>
      <motion.aside
        className="workspace-sidebar"
        initial={reduceMotion ? false : { opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.28 }}
      >
        <Link
          className="workspace-wordmark"
          href="/dashboard"
          aria-label="AgentCV dashboard"
        >
          <span className="workspace-logo-mark">
            <LayoutDashboard aria-hidden="true" />
          </span>
          {!collapsed && (
            <span>
              AgentCV <small>CAREER WORKSPACE</small>
            </span>
          )}
        </Link>
        <WorkspaceNavigation collapsed={collapsed} />
        <div className="workspace-sidebar-bottom">
          <div className="workspace-sidebar-theme">
            <ThemeToggle className="theme-toggle--sidebar" />
          </div>
          {!collapsed && (
            <p className="workspace-tip">
              <span>YOUR NEXT MOVE</span>
              <b>Build on the evidence you already have.</b>
            </p>
          )}
          <button
            className="workspace-collapse"
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight /> : <ChevronLeft />}{" "}
            {!collapsed && <span>Collapse sidebar</span>}
          </button>
        </div>
      </motion.aside>

      <div className="workspace-main-column">
        <header className="workspace-topbar">
          <Button
            className="workspace-mobile-menu-button"
            type="button"
            variant="outline"
            size="icon"
            aria-label="Open workspace menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
          >
            <Menu />
          </Button>
          <div className="workspace-breadcrumb">
            <span>AgentCV</span>
            <i>/</i>
            <b>
              {pathname === "/dashboard"
                ? "Overview"
                : pathname.startsWith("/history")
                  ? "History"
                  : pathname.startsWith("/roadmaps")
                    ? "Learning roadmaps"
                    : pathname.startsWith("/mock-interview")
                      ? "AI interview"
                      : "Resume workspace"}
            </b>
          </div>
          <div className="workspace-topbar-actions">
            <details className="workspace-profile">
              <summary aria-label={`Account menu for ${email}`}>
                <span>{email.slice(0, 1).toUpperCase()}</span>
                <b>{email}</b>
              </summary>
              <div className="workspace-profile-menu">
                <p>{email}</p>
                <button type="button" onClick={signOut}>
                  <LogOut /> Sign out
                </button>
              </div>
            </details>
          </div>
        </header>
        <main className="workspace-page-content">{children}</main>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            className="workspace-mobile-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setMobileOpen(false);
            }}
          >
            <motion.aside
              className="workspace-mobile-drawer"
              aria-label="Workspace navigation menu"
              initial={reduceMotion ? false : { x: -300 }}
              animate={{ x: 0 }}
              exit={reduceMotion ? undefined : { x: -300 }}
              transition={{ duration: reduceMotion ? 0 : 0.22 }}
            >
              <div className="workspace-mobile-drawer-head">
                <Link className="workspace-wordmark" href="/dashboard">
                  <span className="workspace-logo-mark">
                    <LayoutDashboard />
                  </span>
                  <span>
                    AgentCV <small>CAREER WORKSPACE</small>
                  </span>
                </Link>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Close workspace menu"
                  onClick={() => setMobileOpen(false)}
                >
                  <X />
                </Button>
              </div>
              <WorkspaceNavigation
                collapsed={false}
                onNavigate={() => setMobileOpen(false)}
              />
              <div className="workspace-mobile-theme">
                <ThemeToggle className="theme-toggle--sidebar" />
              </div>
              <button
                className="workspace-mobile-signout"
                type="button"
                onClick={signOut}
              >
                <LogOut /> Sign out
              </button>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
