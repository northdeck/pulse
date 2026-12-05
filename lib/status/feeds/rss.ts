import type { StatusChangeEvent } from "../monitoring/probes";
import { statusLabel } from "../shared/helpers";

function escapeXml(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildStatusRssFeed(events: StatusChangeEvent[], origin: string) {
  const pageUrl = new URL("/", origin).toString();
  const feedUrl = new URL("/api/status/rss", origin).toString();
  const latestEvent = events[0];
  const items = events
    .map((event) => {
      const status = statusLabel(event.status);
      const guid = `northdeck:status:${event.id}:${event.changedAt}`;

      return `    <item>
      <title>${escapeXml(`${event.name}: ${status}`)}</title>
      <description>${escapeXml(`${event.name} (${event.category}) is ${status}.`)}</description>
      <link>${escapeXml(pageUrl)}</link>
      <guid isPermaLink="false">${escapeXml(guid)}</guid>
      <pubDate>${new Date(event.changedAt).toUTCString()}</pubDate>
      <category>${escapeXml(event.category)}</category>
    </item>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Northdeck Status Updates</title>
    <link>${escapeXml(pageUrl)}</link>
    <description>Updates when a monitored Northdeck service changes status.</description>
    <language>en-us</language>
    ${latestEvent ? `<lastBuildDate>${new Date(latestEvent.changedAt).toUTCString()}</lastBuildDate>` : ""}
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>`;
}
