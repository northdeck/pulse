import type { StatusData } from "@/types/index";
import { ComponentGroup } from "./ComponentGroup";

export function SystemStatus({
  data,
}: {
  data: Pick<
    StatusData,
    "availabilityTargetPercent" | "groups"
  >;
}) {
  return (
    <section
      aria-labelledby="system-status"
      className="mt-6 overflow-hidden rounded-[6px] border border-(--sp-line) bg-(--sp-card)"
    >
      <div className="border-b border-(--sp-line) px-4 py-3.5">
        <h2
          id="system-status"
          className="text-[13px] font-medium tracking-[-0.0125em]"
        >
          System status
        </h2>
      </div>
      <ul>
        {data.groups.length > 0 ? (
          data.groups.map((g) => (
            <ComponentGroup
              key={g.name}
              group={g}
              targetPercent={data.availabilityTargetPercent}
            />
          ))
        ) : (
          <li className="px-4 py-5 text-[11px] text-(--sp-muted)">
            Add services in lib/status/config/checks.ts to see their uptime.
          </li>
        )}
      </ul>
    </section>
  );
}
