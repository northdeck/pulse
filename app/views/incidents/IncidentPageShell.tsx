import { ArrowLeft } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Eclipse } from "../misc/Eclipse";
import { StatusPageActions } from "../public-status/StatusPageActions";

export function IncidentPageShell({
  title,
  description,
  backHref,
  backLabel,
  children,
}: {
  title: string;
  description: string;
  backHref: string;
  backLabel: string;
  children: ReactNode;
}) {
  return (
    <Eclipse>
      <main className="mx-auto w-full max-w-[680px] px-4 pt-6 pb-20 sm:px-6">
        <header className="flex min-h-8 flex-wrap items-center justify-between gap-4">
          <Link href="/" aria-label="Northdeck status overview">
            <Image
              src="/nd-wordmark.png"
              alt="northdeck status"
              width={126}
              height={28}
              priority
            />
          </Link>
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 rounded-md text-xs text-(--sp-muted) transition-colors hover:text-(--sp-strong) focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5eead4]"
          >
            <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
            {backLabel}
          </Link>
        </header>
        <div className="mt-7">
          <h1 className="text-[23px] font-semibold leading-tight tracking-[-0.03em] text-(--sp-strong) sm:text-[26px]">
            {title}
          </h1>
          <p className="mt-2 text-sm leading-6 text-(--sp-muted)">
            {description}
          </p>
        </div>
        {children}
        <StatusPageActions />
      </main>
    </Eclipse>
  );
}
