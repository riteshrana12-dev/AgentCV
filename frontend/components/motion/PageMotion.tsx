"use client";

import { useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { gsap } from "gsap";

export function PageMotion({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const page = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!page.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.fromTo(page.current, { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.42, ease: "power2.out", clearProps: "all" });
  }, [pathname]);

  return <div ref={page} className="page-motion-root">{children}</div>;
}
