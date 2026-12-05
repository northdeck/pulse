import type { Status } from "./status";

export type DayStatus = "up" | "degraded" | "down" | "empty";

export interface UptimeDay {
  date: string;
  percent: number | null;
  checks?: number;
  operationalChecks?: number;
  status?: DayStatus;
}

export interface UptimeObservation {
  date: string;
  checks: number;
  operationalChecks: number;
}

export interface Component {
  key: string;
  label: string;
  status: Status;
  responseMs?: number;
  uptime: UptimeDay[];
}

export interface ComponentGroup {
  name: string;
  components: Component[];
}
