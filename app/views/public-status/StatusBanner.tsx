import type { StatusData } from "@/types/index";
import { StatusDot } from "./StatusDot";

export function StatusBanner({
  status,
}: {
  status: StatusData["overall"];
}) {
  const content = {
    operational: {
      title: "We're fully operational",
      message: "All monitored services responded to their latest checks.",
      border: "border-[#0e9f8e]/50",
      header: "bg-[#0e9f8e]/20",
    },
    degraded: {
      title: "Partial Loss of Status",
      message: "Some monitored services are currently unavailable.",
      border: "border-amber-500/30",
      header: "bg-amber-500/10",
    },
    down: {
      title: "Down",
      message: "None of the configured services responded to their latest checks.",
      border: "border-red-500/30",
      header: "bg-red-500/10",
    },
    unknown: {
      title: "No services are configured",
      message: "Add checks in lib/status/config/checks.ts to begin monitoring.",
      border: "border-(--sp-line)",
      header: "bg-(--sp-sunken)",
    },
  }[status];

  return (
    <section
      aria-live="polite"
      className={`mt-6 overflow-hidden rounded-[6px] border ${content.border} bg-(--sp-card)`}
    >
      <div
        className={`flex h-12 items-center gap-2 px-4 ${content.header}`}
      >
        {status === "operational" ? (
          <svg
            viewBox="2 2 16 16"
            className="size-4 shrink-0 fill-(--sp-accent)"
            aria-hidden
          >
            <path d="M10 2C5.589 2 2 5.589 2 10s3.589 8 8 8 8-3.589 8-8-3.589-8-8-8Zm3.843 5.708-4.25 5.5a.75.75 0 0 1-1.151.043l-2.25-2.5a.75.75 0 1 1 1.116-1.004l1.648 1.832 3.701-4.789a.75.75 0 1 1 1.187.918Z" />
          </svg>
        ) : (
          <StatusDot status={status} />
        )}
        <h2 className="text-xs font-semibold tracking-[-0.0125em]">
          {content.title}
        </h2>
      </div>
      <p className="px-4 py-2.5 text-[11px] leading-5 whitespace-pre-line text-(--sp-strong)">
        {content.message}
      </p>
    </section>
  );
}
