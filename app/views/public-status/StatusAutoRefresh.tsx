"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { statusIncidentUpdateEvent } from "@/lib/status/shared/events";

const refreshIntervalMs = 90_000;

export function StatusAutoRefresh() {
  const router = useRouter();

  useEffect(() => {
    const intervalId = window.setInterval(
      () => router.refresh(),
      refreshIntervalMs
    );
    const refreshOnIncident = () => router.refresh();
    window.addEventListener(statusIncidentUpdateEvent, refreshOnIncident);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener(statusIncidentUpdateEvent, refreshOnIncident);
    };
  }, [router]);

  return null;
}
