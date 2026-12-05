import {
  getRecentStatusChanges,
  getServiceStatusSnapshot,
} from "@/lib/status/monitoring/probes";
import { buildStatusRssFeed } from "@/lib/status/feeds/rss";

export async function GET(request: Request) {
  await getServiceStatusSnapshot();
  const feed = buildStatusRssFeed(
    await getRecentStatusChanges(),
    new URL(request.url).origin
  );

  return new Response(feed, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/rss+xml; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
