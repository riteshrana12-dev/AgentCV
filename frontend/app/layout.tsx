import type { Metadata } from "next";
import Link from "next/link";
import { Geist } from "next/font/google";
import { ExternalLink, FileUser } from "lucide-react";
import { cn } from "@/lib/utils";
import { SiteNav } from "@/components/navigation/SiteNav";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: "AgentCV | Career tools",
  description: "Tailor your resume and practice interviews with AgentCV.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={cn("font-sans", geist.variable)}>
      <body className="min-h-screen bg-background text-foreground antialiased">
        <TooltipProvider>
          <div className="flex min-h-screen flex-col">
            <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-xl">
              <nav className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
                <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                    <FileUser className="size-5" />
                  </span>
                  <span>AgentCV</span>
                </Link>
                <SiteNav />
              </nav>
            </header>

            <main className="flex-1 px-4 py-8 sm:px-6 sm:py-10">{children}</main>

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
      </body>
    </html>
  );
}
