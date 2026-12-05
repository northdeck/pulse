import type { ComponentGroup } from "./component";

export type Status = "operational" | "degraded" | "down" | "unknown";

export interface StatusData {
  overall: Status;
  description: string;
  updatedAt: string;
  availabilityPercent: number | null;
  uptimeDays: number;
  uptimeWindowDays: number;
  availabilityTargetPercent: number;
  groups: ComponentGroup[];
}
