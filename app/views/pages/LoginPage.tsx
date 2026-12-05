import { Eclipse } from "../misc/Eclipse";
import { SignInForm } from "./SignInForm";

export default function LoginPage() {
  const entraConfigured = [
    process.env.AUTH_SECRET,
    process.env.AUTH_MICROSOFT_ENTRA_ID_ID,
    process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET,
    process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER,
  ].every((value) => Boolean(value?.trim()));

  return (
    <Eclipse>
      <main className="grid min-h-screen w-full grid-cols-1 md:grid-cols-2">
        <section className="order-2 flex min-h-[64vh] items-center justify-center border-t border-white/[0.08] bg-[#07090d] px-6 py-12 md:order-1 md:min-h-screen md:border-r md:border-t-0 md:px-10 lg:px-16">
          <div className="w-full max-w-[410px]">
            <h1 className="text-[34px] font-semibold leading-[1.08] tracking-[-0.045em] text-white sm:text-[40px]">
              Sign in to
              <span className="block bg-linear-to-r from-[#f3f5f8] via-[#d5dae0] to-[#858e99] bg-clip-text text-transparent">
                your account.
              </span>
            </h1>
            <p className="mt-3 max-w-sm text-sm leading-6 text-white/55">
              Continue with your organization account to access Northdeck.
            </p>

            <div className="mt-9">
              <SignInForm entraConfigured={entraConfigured} />
            </div>

            <p className="mt-7 text-xs leading-5 text-white/45">
              Access is limited to authorized administrators. Contact SecOps
              at{" "}
              <a
                href="mailto:security@northdeck.net"
                className="text-white/70 underline decoration-white/25 underline-offset-2 transition-colors hover:text-white"
              >
                security@northdeck.net
              </a>
            </p>
          </div>
        </section>

        <aside
          className="order-1 min-h-[36vh] bg-transparent md:order-2 md:min-h-screen"
          aria-hidden="true"
        />
      </main>
    </Eclipse>
  );
}
