export function StatusPageSkeleton() {
  return (
    <div role="status" aria-label="Loading status page">
      <div className="sr-only">Loading status page</div>
      <div className="animate-pulse space-y-6 motion-reduce:animate-none">
        <header className="flex h-8 items-center justify-between">
          <div className="h-5 w-32 rounded bg-white/10" />
          <div className="h-3 w-24 rounded bg-white/10" />
        </header>
        <div className="h-4 w-56 max-w-full rounded bg-white/10" />

        <section className="overflow-hidden rounded-[6px] border border-(--sp-line) bg-(--sp-card)">
          <div className="h-12 bg-white/5" />
          <div className="m-4 h-3 w-3/4 rounded bg-white/10" />
          <div className="mx-4 mb-4 h-3 w-1/2 rounded bg-white/10" />
        </section>

        <section className="overflow-hidden rounded-[6px] border border-(--sp-line) bg-(--sp-card)">
          <div className="flex h-12 items-center justify-between border-b border-(--sp-line) px-4">
            <div className="h-3 w-28 rounded bg-white/10" />
            <div className="h-3 w-24 rounded bg-white/10" />
          </div>
          <div className="space-y-4 p-4">
            <div className="h-3 w-40 rounded bg-white/10" />
            <div className="flex gap-[3px]">
              {Array.from({ length: 30 }, (_, index) => (
                <span
                  key={index}
                  className="h-[13px] flex-1 rounded-[1px] bg-neutral-700"
                />
              ))}
            </div>
            <div className="h-3 w-32 rounded bg-white/10" />
            <div className="flex gap-[3px]">
              {Array.from({ length: 30 }, (_, index) => (
                <span
                  key={index}
                  className="h-[13px] flex-1 rounded-[1px] bg-neutral-700"
                />
              ))}
            </div>
          </div>
        </section>

      </div>
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center"
        aria-hidden="true"
      >
        <div className="h-10 w-[min(350px,calc(100vw-16px))] rounded-t-[14px] bg-[#17191f]" />
      </div>
    </div>
  );
}
