import type { ComponentGroup, StatusData } from "@/types/index";
import {
  averageAvailability,
  aggregateStatus,
  uptimeAvailability,
  UPTIME_WINDOW_DAYS,
} from "../shared/helpers";
import { getAvailabilityTargetPercent } from "./availability";
import { getServiceStatusSnapshot } from "./probes";
import { statusPageDescription } from "../content/page-content";

export async function getStatusData(): Promise<StatusData> {
  const snapshot = await getServiceStatusSnapshot();
  const groups = new Map<string, ComponentGroup>();

  for (const service of snapshot.services) {
    let group = groups.get(service.category);
    if (!group) {
      group = { name: service.category, components: [] };
      groups.set(service.category, group);
    }

    group.components.push({
      key: service.id,
      label: service.name,
      status: service.status,
      responseMs: service.responseMs,
      uptime: service.uptime,
    });
  }

  const groupedServices = [...groups.values()];
  const observedDates = new Set(
    snapshot.services.flatMap((service) =>
      service.uptime.filter((day) => day.percent !== null).map((day) => day.date)
    )
  );

  return {
    overall: aggregateStatus(snapshot.services.map((service) => service.status)),
    description: statusPageDescription,
    updatedAt: snapshot.checkedAt,
    availabilityPercent: averageAvailability(
      snapshot.services.map((service) => uptimeAvailability(service.uptime))
    ),
    uptimeDays: observedDates.size,
    uptimeWindowDays: UPTIME_WINDOW_DAYS,
    availabilityTargetPercent: getAvailabilityTargetPercent(),
    groups: groupedServices,
  };
}
