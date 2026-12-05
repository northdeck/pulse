"use client";

import { useEffect, useState } from "react";
import type { Incident } from "@/types/incident";
import { isIncident } from "@/types/incident";
import { statusIncidentUpdateEvent } from "@/lib/status/shared/events";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readMessage(event: Event): unknown {
  try {
    return JSON.parse((event as MessageEvent<string>).data);
  } catch (error) {
    console.error("Could not parse an incident stream message.", error);
    return undefined;
  }
}

export function useIncidentStream(initialIncidents: Incident[]) {
  const [incidents, setIncidents] = useState(initialIncidents);

  useEffect(() => {
    const stream = new EventSource("/api/incidents/stream");
    stream.addEventListener("snapshot", (event) => {
      const payload = readMessage(event);
      if (
        !isRecord(payload) ||
        !Array.isArray(payload.incidents) ||
        !payload.incidents.every(isIncident)
      ) {
        console.error("The incident stream sent an invalid snapshot.");
        return;
      }
      setIncidents(payload.incidents);
    });
    stream.addEventListener("incident", (event) => {
      const payload = readMessage(event);
      if (isRecord(payload) && payload.type === "deleted") {
        if (typeof payload.incidentId !== "string") {
          console.error("The incident stream sent an invalid deletion event.");
          return;
        }
        setIncidents((current) =>
          current.filter((incident) => incident.id !== payload.incidentId)
        );
        window.dispatchEvent(new Event(statusIncidentUpdateEvent));
        return;
      }
      if (!isRecord(payload) || !isIncident(payload.incident)) {
        console.error("The incident stream sent an invalid incident update.");
        return;
      }
      const incident = payload.incident;
      setIncidents((current) =>
        [incident, ...current.filter((item) => item.id !== incident.id)].sort(
          (a, b) => b.startedAt.localeCompare(a.startedAt)
        )
      );
      window.dispatchEvent(new Event(statusIncidentUpdateEvent));
    });
    return () => stream.close();
  }, []);

  return incidents;
}
