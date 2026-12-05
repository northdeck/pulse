import type { ComponentGroup } from "./component";

export type Status = "operational" | "degraded" | "down" | "unknown";

export interface StatusData {
  overall: Status;
  description: string;
  updatedAt: string;
  uptimePercent: number | null;
  uptimeDays: number;
  uptimeWindowDays: number;
  groups: ComponentGroup[];
}
