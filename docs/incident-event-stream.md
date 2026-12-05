# Incident event stream

`GET /api/incidents/stream` sends a `snapshot` on a new connection and assigns
an SSE `id` to the snapshot and every `incident` event. Browsers automatically
send the last received ID in `Last-Event-ID` when `EventSource` reconnects;
other clients can send the same header or pass the cursor as `?since=<id>`.
When the cursor is available, the server replays subsequent create, update,
and delete events without another snapshot.

The replay window is process-local and bounded to the most recent 500 events
or 15 minutes, whichever limit is reached first. A cursor from a restarted
process, another app instance, or outside this window receives a `reset` event
followed by a fresh snapshot. Clients should replace their local incident
state with that snapshot. Slow consumers are disconnected when their bounded
stream buffer fills; EventSource can reconnect and resume from its last
received event.

The event history is not durable or shared across Node.js instances. A client
that reconnects to an instance without its cursor recovers from a fresh
snapshot; applications requiring cross-instance replay need shared event
storage.
