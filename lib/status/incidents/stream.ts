import type { Incident } from "@/types/incident";
import type { SequencedIncidentEvent } from "./store";

const encoder = new TextEncoder();
const heartbeatIntervalMs = 25_000;
const maxBufferedEvents = 500;
const maxQueuedBytes = 256 * 1024;

interface IncidentStreamDependencies {
  getIncidents(): Promise<Incident[]>;
  subscribeToIncidentEvents(
    listener: (event: SequencedIncidentEvent) => void
  ): () => void;
  getIncidentEventCursor(): string;
  getIncidentEventsAfter(eventId: string): {
    canReplay: boolean;
    events: SequencedIncidentEvent[];
  };
}

function encodeEvent(name: string, value: unknown, id?: string) {
  return encoder.encode(
    `${id ? `id: ${id}\n` : ""}event: ${name}\ndata: ${JSON.stringify(value)}\n\n`
  );
}

function isIncidentEventInSnapshot(
  event: SequencedIncidentEvent,
  incidents: Incident[]
) {
  const incidentEvent = event.event;
  if (incidentEvent.type === "deleted") {
    return !incidents.some(
      (incident) => incident.id === incidentEvent.incidentId
    );
  }
  const current = incidents.find(
    (incident) => incident.id === incidentEvent.incident.id
  );
  return (
    current !== undefined &&
    current.updatedAt >= incidentEvent.incident.updatedAt &&
    current.updates.length >= incidentEvent.incident.updates.length
  );
}

export function createIncidentStreamHandler(
  dependencies: IncidentStreamDependencies
) {
  return async function incidentStream(request: Request) {
    let dispose = () => {};
    const stream = new ReadableStream<Uint8Array>(
      {
        start(controller) {
          let closed = false;
          let ready = false;
          const bufferedEvents: SequencedIncidentEvent[] = [];

          const cleanup = (closeStream: boolean) => {
            if (closed) return;
            closed = true;
            clearInterval(heartbeatId);
            unsubscribe();
            request.signal.removeEventListener("abort", onAbort);
            if (closeStream) {
              try {
                controller.close();
              } catch {
                // The consumer may already have canceled the stream.
              }
            }
          };

          const enqueue = (chunk: Uint8Array) => {
            if (closed) return false;
            if (
              controller.desiredSize !== null &&
              controller.desiredSize < chunk.byteLength
            ) {
              cleanup(true);
              return false;
            }
            try {
              controller.enqueue(chunk);
              return true;
            } catch {
              cleanup(false);
              return false;
            }
          };

          const deliver = (event: SequencedIncidentEvent) =>
            enqueue(encodeEvent("incident", event.event, event.id));

          const unsubscribe = dependencies.subscribeToIncidentEvents(
            (event) => {
              if (closed) return;
              if (!ready) {
                if (bufferedEvents.length >= maxBufferedEvents) {
                  cleanup(true);
                  return;
                }
                bufferedEvents.push(event);
                return;
              }
              deliver(event);
            }
          );
          const heartbeatId = setInterval(() => {
            if (ready) enqueue(encoder.encode(": heartbeat\n\n"));
          }, heartbeatIntervalMs);

          const onAbort = () => cleanup(true);
          dispose = () => cleanup(false);

          if (request.signal.aborted) {
            cleanup(true);
            return;
          }
          request.signal.addEventListener("abort", onAbort, { once: true });

          const lastEventId =
            request.headers.get("Last-Event-ID") ??
            new URL(request.url).searchParams.get("since");
          const replay = lastEventId
            ? dependencies.getIncidentEventsAfter(lastEventId)
            : undefined;

          if (replay?.canReplay) {
            for (const event of replay.events) {
              if (!deliver(event)) return;
            }
            ready = true;
            for (const event of bufferedEvents) {
              if (!deliver(event)) return;
            }
            bufferedEvents.length = 0;
            return;
          }

          if (lastEventId) {
            enqueue(
              encodeEvent("reset", {
                reason: "The requested event cursor is unavailable.",
              })
            );
          }

          const snapshotCursor = dependencies.getIncidentEventCursor();
          void dependencies
            .getIncidents()
            .then((incidents) => {
              if (closed) return;
              let representedEventCount = 0;
              while (
                representedEventCount < bufferedEvents.length &&
                isIncidentEventInSnapshot(
                  bufferedEvents[representedEventCount],
                  incidents
                )
              ) {
                representedEventCount += 1;
              }
              const snapshotEventCursor =
                representedEventCount > 0
                  ? bufferedEvents[representedEventCount - 1].id
                  : snapshotCursor;
              if (
                !enqueue(
                  encodeEvent("snapshot", { incidents }, snapshotEventCursor)
                )
              ) {
                return;
              }
              ready = true;
              for (const event of bufferedEvents.slice(representedEventCount)) {
                if (!deliver(event)) return;
              }
              bufferedEvents.length = 0;
            })
            .catch((error: unknown) => {
              if (closed) return;
              cleanup(false);
              controller.error(error);
            });
        },
        cancel() {
          dispose();
        },
      },
      new ByteLengthQueuingStrategy({ highWaterMark: maxQueuedBytes })
    );

    return new Response(stream, {
      headers: {
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "Content-Type": "text/event-stream; charset=utf-8",
        "X-Accel-Buffering": "no",
      },
    });
  };
}
