import type { Status } from "@/types/index";
import { statusLabel } from "@/lib/status/shared/helpers";

const color: Record<Status, string> = {
  operational: "bg-(--sp-accent)",
  degraded: "bg-amber-400",
  down: "bg-red-500",
  unknown: "bg-(--sp-muted)",
};

export function StatusDot({ status }: { status: Status }) {
  const label = statusLabel(status);
  return (
    <span
      className={`inline-block size-2 shrink-0 rounded-full ${color[status]}`}
      title={label}
      aria-label={label}
    />
  );
}
