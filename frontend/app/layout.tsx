import type { Metadata } from "next";
import Link from "next/link";
import { Geist } from "next/font/google";
import { FileUser } from "lucide-react";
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
              <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <p>AgentCV · Tools for your next career move</p>
                <p>Review AI-generated content before you use it.</p>
              </div>
            </footer>
          </div>
          <Toaster position="top-right" />
        </TooltipProvider>
      </body>
    </html>
  );
}
