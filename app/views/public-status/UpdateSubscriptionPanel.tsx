import { StatusActionButton } from "./StatusActionButton";

export function UpdateSubscriptionPanel() {
  return (
    <section className="rounded-lg border border-(--sp-line) bg-(--sp-card) p-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="email"
          aria-label="Email address"
          placeholder="you@example.com"
          className="min-w-0 flex-1 rounded-md border border-(--sp-line) bg-(--sp-bg) px-2.5 py-1.5 text-xs text-(--sp-strong) placeholder:text-(--sp-muted) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sp-accent)"
        />
        <StatusActionButton>Email me updates</StatusActionButton>
      </div>
      <p className="mt-2 text-[10px] leading-4 text-(--sp-muted)">
        We&apos;ll email you when something goes wrong and when it&apos;s fixed.
        Every email has a link to stop them.
      </p>
    </section>
  );
}
