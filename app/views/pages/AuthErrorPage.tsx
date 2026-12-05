import { Suspense } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Eclipse } from "../misc/Eclipse";
import { getAuthErrorMessage } from "@/lib/auth/error-messages";

interface AuthErrorPageProps {
  searchParams: Promise<{ error?: string | string[] }>;
}

export default function AuthErrorPage({
  searchParams,
}: AuthErrorPageProps) {
  return (
    <Eclipse>
      <main className="flex min-h-screen items-center justify-center px-6 py-12">
        <Suspense fallback={<AuthErrorFallback />}>
          <AuthErrorContent searchParams={searchParams} />
        </Suspense>
      </main>
    </Eclipse>
  );
}

async function AuthErrorContent({ searchParams }: AuthErrorPageProps) {
  const { error } = await searchParams;
  const message = getAuthErrorMessage(error);

  return (
    <section
      className="w-full max-w-xl rounded-3xl border border-white/[0.12] bg-[#090b10]/95 p-8 shadow-2xl shadow-black/30 sm:p-11"
      role="alert"
    >
      <div className="mb-7 grid size-14 place-items-center rounded-2xl border border-white/[0.12] bg-white/[0.045] text-white/80">
        <ShieldAlert size={27} strokeWidth={1.7} aria-hidden="true" />
      </div>
      <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-[34px]">
        {message.title}
      </h1>
      <p className="mt-4 max-w-lg text-base leading-7 text-white/60">
        {message.description}
      </p>
      <Link
        href="/auth/login"
        className="mt-9 inline-flex h-11 items-center justify-center rounded-full border border-white/[0.16] px-6 text-sm font-medium text-white/80 transition-colors hover:border-white/25 hover:bg-white/[0.06] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#aab2bd]"
      >
        Back to sign in
      </Link>
    </section>
  );
}

function AuthErrorFallback() {
  return (
    <section
      className="w-full max-w-xl animate-pulse rounded-3xl border border-white/[0.12] bg-[#090b10]/95 p-8 shadow-2xl shadow-black/30 sm:p-11"
      aria-hidden="true"
    >
      <div className="size-14 rounded-2xl bg-white/[0.07]" />
      <div className="mt-7 h-9 w-3/5 rounded-lg bg-white/[0.07]" />
      <div className="mt-5 h-4 w-full rounded bg-white/[0.06]" />
      <div className="mt-3 h-4 w-4/5 rounded bg-white/[0.06]" />
      <div className="mt-9 h-11 w-36 rounded-full bg-white/[0.07]" />
    </section>
  );
}
