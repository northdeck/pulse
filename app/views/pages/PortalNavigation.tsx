"use client";

import Link from "next/link";
import { useState } from "react";
import { portalNavigation } from "@/lib/portal/navigation";
import { PortalDropdown } from "./PortalDropdown";

export function PortalNavigation() {
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  return (
    <nav
      aria-label="Main navigation"
      className="flex h-9 items-center gap-1 overflow-visible"
      onBlur={(event) => {
        const nextTarget = event.relatedTarget;
        if (nextTarget instanceof Node && !event.currentTarget.contains(nextTarget)) {
          setOpenMenu(null);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpenMenu(null);
      }}
    >
      {portalNavigation.map((item) =>
        item.type === "link" ? (
          <Link
            key={item.label}
            href={item.href}
            className="shrink-0 rounded-md px-2.5 py-1.5 text-[11px] font-medium text-white/55 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white"
          >
            {item.label}
          </Link>
        ) : (
          <PortalDropdown
            key={item.label}
            menu={item}
            isOpen={openMenu === item.label}
            onToggle={() =>
              setOpenMenu(openMenu === item.label ? null : item.label)
            }
            onClose={() => setOpenMenu(null)}
          />
        )
      )}
    </nav>
  );
}
