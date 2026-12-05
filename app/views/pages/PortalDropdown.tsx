import Link from "next/link";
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

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={menuId}
        onClick={onToggle}
        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white ${
          isOpen
            ? "bg-white/[0.08] text-white"
            : "text-white/55 hover:bg-white/[0.06] hover:text-white"
        }`}
      >
        {menu.label}
        <span
          aria-hidden="true"
          className={`text-[9px] transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        >
          ▾
        </span>
      </button>
      <div
        id={menuId}
        aria-hidden={!isOpen}
        className={`absolute left-0 top-full z-20 w-56 pt-1.5 transition-[opacity,transform,visibility] duration-200 ease-out ${
          isOpen
            ? "visible translate-y-0 opacity-100"
            : "invisible -translate-y-2 opacity-0"
        }`}
      >
        <div className="rounded-lg border border-white/[0.12] bg-[#0b0d12]/95 p-1 shadow-2xl shadow-black/40 backdrop-blur-xl">
          {menu.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              tabIndex={isOpen ? 0 : -1}
              onClick={onClose}
              className="block rounded-md px-2.5 py-2 transition-colors hover:bg-white/[0.07] focus-visible:bg-white/[0.07] focus-visible:outline-none"
            >
              <span className="block text-[11px] font-medium text-white/85">
                {item.label}
              </span>
              <span className="mt-0.5 block text-[10px] text-white/40">
                {item.detail}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
