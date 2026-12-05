"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import type { StatusData } from "@/types/index";

function timeAgo(iso: string) {
  const diff = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (diff < 1) return "just now";
  if (diff < 60) return `${diff} min ago`;
  return `${Math.round(diff / 60)}h ago`;
}

export function StatusHeader({
  data,
}: {
  data: Pick<StatusData, "updatedAt" | "description">;
}) {
  const [updatedLabel, setUpdatedLabel] = useState("just now");

  useEffect(() => {
    const updateLabel = () => setUpdatedLabel(timeAgo(data.updatedAt));
    updateLabel();
    const intervalId = window.setInterval(updateLabel, 60_000);
    return () => window.clearInterval(intervalId);
  }, [data.updatedAt]);

  return (
    <>
      <header className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-3 sm:flex-nowrap">
        <div className="flex min-w-0 items-center">
          <h1 className="flex items-center">
            <Image
              src="/nd-wordmark.png"
              alt="northdeck status"
              width={126}
              height={28}
              priority
            />
          </h1>
        </div>
        <p className="hidden items-center gap-1 text-[10px] text-(--sp-muted) sm:inline-flex">
          Updated{" "}
          <time className="text-(--sp-strong)" dateTime={data.updatedAt}>
            {updatedLabel}
          </time>
        </p>
      </header>
      <p className="mt-1.5 text-[12px] leading-5 text-(--sp-muted)">
        {data.description}
      </p>
    </>
  );
}
