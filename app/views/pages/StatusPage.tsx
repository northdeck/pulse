import { io } from "next/cache";
import { Suspense } from "react";
import { getStatusData } from "@/lib/status/monitoring/service";
import { StatusHeader } from "../public-status/StatusHeader";
import { StatusBanner } from "../public-status/StatusBanner";
import { SystemStatus } from "../public-status/SystemStatus";
import { IncidentHistory } from "../public-status/IncidentHistory";
import { StatusPageActions } from "../public-status/StatusPageActions";
import { StatusAutoRefresh } from "../public-status/StatusAutoRefresh";
import { StatusPageSkeleton } from "../public-status/StatusPageSkeleton";
import { Eclipse } from "../misc/Eclipse";

export default function Page() {
  return (
    <Eclipse>
      <main className="mx-auto flex w-full max-w-[526px] flex-col px-4 pt-8 pb-16 text-left sm:px-0 sm:pt-8">
        <Suspense
          fallback={<StatusPageSkeleton />}
        >
          <CurrentStatus />
        </Suspense>
        <StatusPageActions />
      </main>
    </Eclipse>
  );
}

async function CurrentStatus() {
  await io();
  const statusData = await getStatusData();
  const now = new Date().toISOString();

  return (
    <>
      <StatusAutoRefresh />
      <StatusHeader data={statusData} />
      <StatusBanner status={statusData.overall} />
      <SystemStatus data={statusData} />
      <IncidentHistory now={now} />
    </>
  );
}
