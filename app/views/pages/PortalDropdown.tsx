import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useRef } from "react";
import type { PortalNavDropdown } from "@/lib/portal/navigation";

interface PortalDropdownProps {
  menu: PortalNavDropdown;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
}

export function PortalDropdown({
  menu,
  isOpen,
  onToggle,
  onClose,
}: PortalDropdownProps) {
  const menuId = `nav-menu-${menu.label.toLowerCase()}`;
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <div
      className="relative shrink-0"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !isOpen) return;
        event.preventDefault();
        onClose();
        triggerRef.current?.focus();
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls={menuId}
        onClick={onToggle}
        className={`group inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-[background-color,color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#5eead4] motion-reduce:transition-none ${
          isOpen
            ? "bg-[#5eead4]/[0.08] text-[#5eead4]"
            : "text-white/55 hover:bg-[#5eead4]/[0.07] hover:text-[#5eead4]"
        }`}
      >
        {menu.label}
        <ChevronDown
          aria-hidden="true"
          className={`size-3 text-white/40 transition-transform duration-200 ease-out group-hover:text-[#5eead4] motion-reduce:transition-none ${
            isOpen ? "rotate-180 text-[#5eead4]" : ""
          }`}
        />
      </button>
      <div
        id={menuId}
        aria-hidden={!isOpen}
        className={`pointer-events-none absolute left-0 top-full z-20 w-60 pt-2 ${
          isOpen ? "pointer-events-auto" : ""
        }`}
      >
        <div
          className={`origin-top-left rounded-xl border border-white/[0.12] bg-[#0b0d12]/95 p-1.5 shadow-[0_18px_48px_-18px_rgba(0,0,0,0.8)] backdrop-blur-xl transition-[opacity,transform,filter] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
            isOpen
              ? "translate-y-0 scale-100 opacity-100 blur-0"
              : "translate-y-1 scale-[0.98] opacity-0 blur-[2px]"
          }`}
        >
          {menu.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              tabIndex={isOpen ? 0 : -1}
              onClick={onClose}
              className="group flex items-center gap-3 rounded-lg border border-transparent px-2.5 py-2 transition-[background-color,border-color,transform] duration-150 ease-out hover:-translate-y-px hover:border-[#5eead4]/20 hover:bg-[#5eead4]/[0.07] focus-visible:border-[#5eead4]/20 focus-visible:bg-[#5eead4]/[0.07] focus-visible:outline-none motion-reduce:transition-none"
            >
              <span className="shrink-0 text-white/45 transition-colors duration-150 group-hover:text-white/70 group-focus-visible:text-white/70 motion-reduce:transition-none">
                <item.icon aria-hidden="true" className="size-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-[11px] font-semibold text-white/85 group-hover:text-white">
                  {item.label}
                </span>
                <span className="mt-0.5 block text-[10px] leading-4 text-white/40 group-hover:text-white/55">
                  {item.detail}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
