"use client";

import { Menu } from "lucide-react";
import { useRef } from "react";

export function MobileNavigation({ children }: { children: React.ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  return (
    <details ref={menu} className="group lg:hidden" onKeyDown={(event) => {
      if (event.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        trigger.current?.focus();
      }
    }}>
      <summary ref={trigger} className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md px-3 text-sm font-medium hover:bg-secondary [&::-webkit-details-marker]:hidden">
        <Menu aria-hidden="true" className="size-4" /> Menu
      </summary>
      <nav aria-label="Main navigation" className="absolute right-0 top-full z-10 mt-2 grid max-h-[calc(100dvh-5rem)] w-full grid-cols-2 gap-1 overflow-y-auto rounded-lg border bg-card p-2 shadow-lg sm:w-96"
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a") && menu.current) menu.current.open = false;
        }}>
        {children}
      </nav>
    </details>
  );
}
