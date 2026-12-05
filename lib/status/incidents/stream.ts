import type { Incident } from "@/types/incident";
import type { IncidentEvent } from "./store";

const encoder = new TextEncoder();
const heartbeatIntervalMs = 25_000;

interface IncidentStreamDependencies {
  getIncidents(): Promise<Incident[]>;
  subscribeToIncidents(listener: (event: IncidentEvent) => void): () => void;
}

function encodeEvent(name: string, value: unknown) {
  return encoder.encode(`event: ${name}\ndata: ${JSON.stringify(value)}\n\n`);
}

export function createIncidentStreamHandler(
  dependencies: IncidentStreamDependencies
) {
  return async function incidentStream(request: Request) {
    let dispose = () => {};
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let closed = false;
        let ready = false;
        const bufferedEvents: IncidentEvent[] = [];
        const unsubscribe = dependencies.subscribeToIncidents((event) => {
          if (closed) return;
          if (!ready) {
            bufferedEvents.push(event);
            return;
          }
          controller.enqueue(encodeEvent("incident", event));
        });
        const heartbeatId = setInterval(() => {
          if (!closed && ready) {
            controller.enqueue(encoder.encode(": heartbeat\n\n"));
          }
        }, heartbeatIntervalMs);

        const cleanup = (closeStream: boolean) => {
          if (closed) return;
          closed = true;
          clearInterval(heartbeatId);
          unsubscribe();
          request.signal.removeEventListener("abort", onAbort);
          if (closeStream) controller.close();
        };
        const onAbort = () => cleanup(true);
        dispose = () => cleanup(false);

        if (request.signal.aborted) {
          cleanup(true);
          return;
        }
        request.signal.addEventListener("abort", onAbort, { once: true });

        void dependencies
          .getIncidents()
          .then((incidents) => {
            if (closed) return;
            controller.enqueue(encodeEvent("snapshot", { incidents }));
            ready = true;
            for (const event of bufferedEvents) {
              controller.enqueue(encodeEvent("incident", event));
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
    });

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
