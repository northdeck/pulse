import Image from "next/image";
import { signInWithMicrosoftEntra } from "@/app/(gate)/auth/login/actions";

export function SignInForm({ entraConfigured }: { entraConfigured: boolean }) {
  return (
    <div className="space-y-4">
      <form action={signInWithMicrosoftEntra}>
        <button
          type="submit"
          disabled={!entraConfigured}
          className="inline-flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-white/[0.16] bg-white/[0.035] text-sm font-medium text-white/85 transition-colors hover:border-white/25 hover:bg-white/[0.07] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--sp-accent) disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Image
            src="/microsoft-symbol.svg"
            alt=""
            aria-hidden="true"
            width={17}
            height={17}
          />
          Continue with Microsoft Entra
        </button>
      </form>
      {!entraConfigured && (
        <p className="text-center text-xs leading-5 text-white/45" role="status">
          Entra sign-in is not configured. Contact your administrator.
        </p>
      )}
    </div>
  );
}
