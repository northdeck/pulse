import type { ComponentGroup } from "./component";
import type { Incident } from "./incident";

export type Status = "operational" | "degraded" | "down";

export interface StatusData {
  overall: Status;
  overallLabel: string;
  description: string;
  updatedAt: string;
  uptimePercent: number;
  uptimeDays: number;
  groups: ComponentGroup[];
  incidents: Incident[];
}
