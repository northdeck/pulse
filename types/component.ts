import type { Status } from "./status";

export type DayStatus = "up" | "degraded" | "down" | "empty";

export interface UptimeDay {
  date: string;
  percent: number | null;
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
