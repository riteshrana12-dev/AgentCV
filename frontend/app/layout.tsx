import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, FileUser } from "lucide-react";
import { SiteNav } from "@/components/navigation/SiteNav";
import { PageMotion } from "@/components/motion/PageMotion";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

export const metadata: Metadata = {
  title: "AgentCV | Your career. Supercharged.",
  description: "Tailor your resume to a role, understand your skill gaps, and practice with an adaptive voice interviewer.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className="font-sans">
      <body className="min-h-screen bg-background text-foreground antialiased">
        <ThemeProvider>
          <TooltipProvider>
            <div className="flex min-h-screen flex-col">
            <header className="site-header sticky top-0 z-40">
              <nav className="site-nav-frame mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
                <div className="group relative">
                  <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
                    <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                      <FileUser className="size-5" />
                    </span>
                    <span>AgentCV</span>
                  </Link>
                  <div className="absolute left-1/2 top-full z-50 hidden -translate-x-1/2 pt-2 group-hover:block group-focus-within:block">
                    <div className="animate-in fade-in-0 zoom-in-95 flex items-center gap-2 rounded-full border bg-background p-1.5 shadow-lg duration-200">
                      <a
                        href="https://www.linkedin.com/in/ritesh-rana12"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Open Ritesh Rana's LinkedIn profile"
                        title="LinkedIn"
                        className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors hover:bg-[#0A66C2] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="currentColor">
                          <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.35V9h3.414v1.561h.049c.476-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286ZM5.337 7.433a2.062 2.062 0 1 1 0-4.124 2.062 2.062 0 0 1 0 4.124ZM7.119 20.452H3.555V9h3.564v11.452ZM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003Z" />
                        </svg>
                      </a>
                      <a
                        href="https://github.com/riteshrana12-dev"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Open Ritesh Rana's GitHub profile"
                        title="GitHub"
                        className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors hover:bg-foreground hover:text-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="currentColor">
                          <path d="M12 .297a12 12 0 0 0-3.794 23.385c.6.111.82-.261.82-.577v-2.234c-3.338.726-4.043-1.416-4.043-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.09-.745.082-.729.082-.729 1.205.085 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.108-.775.418-1.305.762-1.604-2.665-.303-5.466-1.333-5.466-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.536-1.524.117-3.176 0 0 1.008-.322 3.301 1.23a11.5 11.5 0 0 1 6.01 0c2.291-1.552 3.297-1.23 3.297-1.23.655 1.652.243 2.873.12 3.176.77.84 1.235 1.91 1.235 3.221 0 4.61-2.805 5.625-5.476 5.921.43.372.814 1.102.814 2.222v3.293c0 .319.216.694.825.576A12.001 12.001 0 0 0 12 .297Z" />
                        </svg>
                      </a>
                    </div>
                  </div>
                </div>
                <SiteNav />
              </nav>
            </header>

            <main className="app-canvas flex-1 px-4 py-8 sm:px-6 sm:py-10"><PageMotion>{children}</PageMotion></main>

            <footer className="border-t bg-muted/20">
              <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <p>AgentCV · Tools for your next career move</p>
                <p>Review AI-generated content before you use it.</p>
                <nav aria-label="Creator profiles" className="flex items-center gap-4">
                  <a
                    href="https://www.linkedin.com/in/ritesh-rana12"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
                  >
                    LinkedIn <ExternalLink aria-hidden="true" className="size-3.5" />
                  </a>
                  <a
                    href="https://github.com/riteshrana12-dev"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
                  >
                    GitHub <ExternalLink aria-hidden="true" className="size-3.5" />
                  </a>
                </nav>
              </div>
            </footer>
            </div>
            <Toaster position="top-right" />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
