import { io } from "next/cache";
import { getDiscordDeliveryHealth } from "@/lib/status/notifications/discord";
import { getIncidentNotificationOutboxHealth } from "@/lib/status/notifications/incident-outbox-worker";

export async function GET() {
  await io();
  const [delivery, incidentNotifications] = await Promise.all([
    Promise.resolve(getDiscordDeliveryHealth()),
    getIncidentNotificationOutboxHealth(),
  ]);
  return Response.json(
    { ...delivery, incidentNotifications },
    {
      headers: { "Cache-Control": "no-store" },
    }
  );
}
