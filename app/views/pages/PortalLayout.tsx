import { io } from "next/cache";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { auth } from "@/auth";
import { hasPulseAdminRole } from "@/lib/auth/roles";
import { Eclipse } from "../misc/Eclipse";
import { PortalNavigation } from "./PortalNavigation";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

async function AuthenticatedPortal({ children }: { children: ReactNode }) {
  await io();
  const session = await auth();
  if (!session?.user) redirect("/auth/login");
  if (!hasPulseAdminRole(session.user.roles)) {
    redirect("/auth/error?error=AccessDenied");
  }

  const displayName =
    session.user.name?.trim() || session.user.email || "Pulse.Admin";
  const profileImage = session.user.image;

  return (
    <>
      <header className="border-b border-white/[0.08] bg-[#080a0e]/70 backdrop-blur-xl">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-4 px-5">
          <Link
            href="/portal"
            aria-label="Northdeck portal"
            className="shrink-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white"
          >
            <Image
              src="/nd-wordmark.png"
              alt="Northdeck"
              width={126}
              height={28}
              priority
              className="h-[21px] w-auto"
            />
          </Link>

          <div className="flex min-w-0 items-center gap-2">
            <span className="max-w-32 truncate text-[11px] font-medium text-white/70 sm:max-w-48">
              {displayName}
            </span>
            {profileImage ? (
              <Image
                src={profileImage}
                alt=""
                width={26}
                height={26}
                unoptimized
                className="size-[26px] shrink-0 rounded-full border border-white/15 object-cover"
              />
            ) : (
              <span
                aria-label={`Profile for ${displayName}`}
                className="grid size-[26px] shrink-0 place-items-center rounded-full border border-white/15 bg-white/[0.08] text-[9px] font-semibold text-white/75"
              >
                {initials(displayName)}
              </span>
            )}
          </div>
        </div>
        <div className="border-t border-white/[0.06]">
          <div className="mx-auto max-w-6xl px-5">
            <PortalNavigation />
          </div>
        </div>
      </header>
      {children}
    </>
  );
}

export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <Eclipse>
      <Suspense fallback={null}>
        <AuthenticatedPortal>{children}</AuthenticatedPortal>
      </Suspense>
    </Eclipse>
  );
}
