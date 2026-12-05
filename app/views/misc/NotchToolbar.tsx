"use client";

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Bell, CalendarDays, Rss, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  NotchAction,
  NotchToolbarItem,
  NotchToolbarProps,
} from "./NotchToolbar.types";

const items: NotchToolbarItem[] = [
  { name: "View incident history", kind: "Action", action: "history" },
  { name: "Get status updates", kind: "Action", action: "updates" },
  { name: "View RSS feed", kind: "Feed", action: "rss" },
];

export function NotchToolbar({
  onGetUpdates,
  updatesOpen,
}: NotchToolbarProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  const shown = items.filter((item) =>
    item.name.toLowerCase().includes(query.trim().toLowerCase())
  );

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    } else if (wasOpenRef.current) {
      searchButtonRef.current?.focus();
    }
    wasOpenRef.current = open;
  }, [open]);

  function startSearch() {
    setQuery("");
    setActive(0);
    setOpen(true);
  }

  function runAction(action: NotchAction) {
    setOpen(false);
    switch (action) {
      case "history":
        router.push("/history");
        break;
      case "updates":
        onGetUpdates();
        break;
      case "rss":
        window.open("/api/status/rss", "_blank", "noopener,noreferrer");
        break;
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "/" && event.target !== inputRef.current) {
      event.preventDefault();
      startSearch();
    }
    if (!open) return;
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((value) =>
        shown.length ? (value + step + shown.length) % shown.length : 0
      );
    }
    if (event.key === "Enter" && shown[active]) {
      event.preventDefault();
      runAction(shown[active].action);
    }
  }

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center"
      onKeyDown={handleKeyDown}
    >
      <div
        className={`pointer-events-auto relative transition-[width] duration-[440ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
          open
            ? "w-[min(380px,calc(100vw-16px))]"
            : "w-[min(350px,calc(100vw-16px))]"
        }`}
      >
        {open && (
          <div
            id="notch-results"
            role="listbox"
            aria-label="Status page actions"
            className="absolute bottom-[52px] left-1/2 grid max-h-[232px] w-full -translate-x-1/2 gap-0.5 overflow-y-auto rounded-xl border border-white/10 bg-[#17191f] p-1.5 text-xs leading-[18px] text-white shadow-[0_16px_32px_-12px_rgb(0_0_0_/_0.6)]"
          >
            {shown.map((item, index) => (
              <button
                id={`notch-result-${item.action}`}
                key={item.action}
                type="button"
                role="option"
                aria-selected={index === active}
                onPointerMove={() => setActive(index)}
                onClick={() => runAction(item.action)}
                className={`flex items-center justify-between gap-4 rounded-md px-2.5 py-1.5 text-left text-white ${
                  index === active ? "bg-white/10" : "hover:bg-white/5"
                }`}
              >
                {item.name}
                <span className="text-white/50">{item.kind}</span>
              </button>
            ))}
            {shown.length === 0 && (
              <p className="m-0 px-2.5 py-3 text-center text-white/60">
                Nothing matches that search.
              </p>
            )}
          </div>
        )}

        <div className="relative flex h-10 items-center gap-1 rounded-t-[14px] bg-[#17191f] px-2 text-[10px] leading-[18px] text-white shadow-[0_0_0_1px_rgb(255_255_255_/_0.1),0_16px_32px_-12px_rgb(0_0_0_/_0.6)]">
          {open ? (
            <div className="flex h-full min-w-0 flex-1 items-center gap-2 pl-1.5">
              <Search
                size={14}
                strokeWidth={1.7}
                className="shrink-0 text-white/60"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="text"
                placeholder="Search status actions"
                aria-label="Search status actions"
                aria-controls="notch-results"
                aria-activedescendant={
                  shown[active] ? `notch-result-${shown[active].action}` : undefined
                }
                autoComplete="off"
                spellCheck={false}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                }}
                className="h-7 min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/50"
              />
              <button
                type="button"
                aria-label="Close search"
                onClick={() => setOpen(false)}
                className="rounded px-1 text-white/70 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
              >
                <X size={15} strokeWidth={1.7} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="flex h-full w-full items-center gap-1">
              <button
                ref={searchButtonRef}
                type="button"
                aria-label="Search status actions"
                aria-expanded={open}
                aria-controls="notch-results"
                onClick={startSearch}
                className="flex h-7 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg px-2 text-white/85 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
              >
                <Search size={14} strokeWidth={1.7} aria-hidden="true" />
                Search
                <kbd className="rounded-md bg-white/15 px-1.5 py-0.5 font-medium text-[10px] text-white/80">
                  /
                </kbd>
              </button>
              <span className="h-4 w-px shrink-0 bg-white/15" aria-hidden />
              <Link
                href="/history"
                aria-label="View incident history"
                className="flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-white/85 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
              >
                <CalendarDays size={14} strokeWidth={1.7} aria-hidden="true" />
                History
              </Link>
              <button
                type="button"
                onClick={onGetUpdates}
                aria-label="Get status updates"
                aria-expanded={updatesOpen}
                aria-controls="update-signup"
                className="flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-white/85 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
              >
                <Bell size={14} strokeWidth={1.7} aria-hidden="true" />
                Updates
              </button>
              <button
                type="button"
                onClick={() => runAction("rss")}
                aria-label="View RSS feed"
                className="flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-white/85 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
              >
                <Rss size={14} strokeWidth={1.7} aria-hidden="true" />
                RSS
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
