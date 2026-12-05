import { io } from "next/cache";
import { getDiscordDeliveryHealth } from "@/lib/status/notifications/discord";

export async function GET() {
  await io();
  return Response.json(getDiscordDeliveryHealth(), {
    headers: { "Cache-Control": "no-store" },
  });
}
