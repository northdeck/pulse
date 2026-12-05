import {
  deleteIncident,
  getIncident,
  updateIncident,
} from "@/lib/status/incidents/store";
import { checkIncidentWriteRateLimit } from "@/lib/status/incidents/rate-limit";
import { validateUpdateIncidentBody } from "@/lib/status/incidents/validation";
import { requirePulseAdmin } from "@/lib/auth/require-pulse-admin";
import { notifyDiscordIncidentUpdated } from "@/lib/status/notifications/discord";

async function readBody(request: Request) {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const incident = await getIncident(id);
  if (!incident) {
    return Response.json({ error: "Incident not found." }, { status: 404 });
  }
  return Response.json(incident, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const unauthorized = await requirePulseAdmin();
  if (unauthorized) return unauthorized;

  const rateLimitResponse = checkIncidentWriteRateLimit(request);
  if (rateLimitResponse) return rateLimitResponse;

  const { id } = await context.params;
  const validation = validateUpdateIncidentBody(await readBody(request));
  if (!validation.ok) {
    return Response.json(
      { error: validation.error },
      { status: 400 }
    );
  }

  const previousIncident = await getIncident(id);
  if (!previousIncident) {
    return Response.json({ error: "Incident not found." }, { status: 404 });
  }
  const incident = await updateIncident(id, {
    status: validation.status,
    message: validation.message,
  });
  if (!incident) {
    return Response.json({ error: "Incident not found." }, { status: 404 });
  }
  let notificationStatus: "delivered" | "failed" | "not-needed" = "not-needed";
  if (incident.updates.length > previousIncident.updates.length) {
    const update = incident.updates.at(-1);
    if (!update) {
      throw new Error("Updated incident is missing its timeline entry.");
    }
    const notificationDelivered = await notifyDiscordIncidentUpdated(
      incident,
      update
    );
    notificationStatus = notificationDelivered ? "delivered" : "failed";
    if (!notificationDelivered) {
      console.warn(
        JSON.stringify({
          event: "discord_manual_incident_notification_unavailable",
          incidentId: incident.id,
          action: "update",
        })
      );
    }
  }
  return Response.json(incident, {
    headers: {
      "Cache-Control": "no-store",
      "X-Discord-Notification": notificationStatus,
    },
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const unauthorized = await requirePulseAdmin();
  if (unauthorized) return unauthorized;

  const rateLimitResponse = checkIncidentWriteRateLimit(request);
  if (rateLimitResponse) return rateLimitResponse;

  const { id } = await context.params;
  const deleted = await deleteIncident(id);
  if (!deleted) {
    return Response.json({ error: "Incident not found." }, { status: 404 });
  }
  return Response.json(
    { id, deleted: true },
    { headers: { "Cache-Control": "no-store" } }
  );
}
