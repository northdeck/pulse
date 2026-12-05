import { createIncident, getIncidentPage } from "@/lib/status/incidents/store";
import {
  parseIncidentCursor,
  parseIncidentPageSize,
} from "@/lib/status/incidents/pagination";
import { checkIncidentWriteRateLimit } from "@/lib/status/incidents/rate-limit";
import { validateCreateIncidentBody } from "@/lib/status/incidents/validation";
import { requirePulseAdmin } from "@/lib/auth/require-pulse-admin";
import { notifyDiscordIncidentCreated } from "@/lib/status/notifications/discord";

async function readBody(request: Request) {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams;
  const pageSize = parseIncidentPageSize(searchParams.get("limit"));
  const cursorValue = searchParams.get("cursor");
  const cursor =
    cursorValue === null ? undefined : parseIncidentCursor(cursorValue);

  if (pageSize === undefined || (cursorValue !== null && !cursor)) {
    return Response.json(
      { error: "Provide a valid cursor and a limit between 1 and 100." },
      { status: 400 }
    );
  }

  const page = await getIncidentPage(pageSize, cursor);
  return Response.json(
    { ...page, limit: pageSize },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const unauthorized = await requirePulseAdmin();
  if (unauthorized) return unauthorized;

  const rateLimitResponse = checkIncidentWriteRateLimit(request);
  if (rateLimitResponse) return rateLimitResponse;

  const validation = validateCreateIncidentBody(await readBody(request));
  if (!validation.ok) {
    return Response.json(
      { error: validation.error },
      { status: validation.status }
    );
  }

  const incident = await createIncident({
    serviceId: validation.service.id,
    serviceName: validation.service.name,
    category: validation.service.category,
    title: validation.title,
    message: validation.message,
  });
  const notificationDelivered = await notifyDiscordIncidentCreated(incident);
  if (!notificationDelivered) {
    console.warn(
      JSON.stringify({
        event: "discord_manual_incident_notification_unavailable",
        incidentId: incident.id,
        action: "create",
      })
    );
  }
  return Response.json(incident, {
    status: 201,
    headers: {
      "Cache-Control": "no-store",
      "X-Discord-Notification": notificationDelivered ? "delivered" : "failed",
    },
  });
}
