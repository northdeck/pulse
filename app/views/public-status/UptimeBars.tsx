import type { UptimeDay, DayStatus } from "@/types/index";
import { dayStatus } from "@/lib/status/shared/helpers";

const colorClass: Record<DayStatus, string> = {
  up: "bg-(--sp-accent) hover:bg-[#8af2e3]",
  degraded: "bg-[#d99b29] hover:bg-[#efb13d]",
  down: "bg-red-500/80 hover:bg-red-500",
  empty: "bg-neutral-700",
};

export function UptimeBars({
  days,
  label,
  targetPercent = 99.9,
}: {
  days: UptimeDay[];
  label: string;
  targetPercent?: number;
}) {
  return (
    <div className="mt-1 flex h-[13px] items-stretch gap-[3px]" role="img" aria-label={label}>
      {[...days].reverse().map((d) => {
        const s = d.status ?? dayStatus(d.percent, targetPercent);
        const checksLabel =
          d.checks && d.checks > 0
            ? ` · ${d.operationalChecks}/${d.checks} checks`
            : "";
        return (
          <span
            key={d.date}
            title={
              d.percent === null
                ? `${d.date}: no data`
                : `${d.date}: ${d.percent.toFixed(3)}% availability ${
                    s === "up" ? "met" : "below"
                  } ${targetPercent}% target${checksLabel}`
            }
            className={`h-full flex-1 rounded-[1px] transition-colors ${colorClass[s]}`}
          />
        );
      })}
    </div>
  );
}
