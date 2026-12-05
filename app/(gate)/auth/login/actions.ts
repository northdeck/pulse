"use server";

import { redirect } from "next/navigation";
import { signIn } from "@/auth";

const requiredEntraSettings = [
  "AUTH_SECRET",
  "AUTH_MICROSOFT_ENTRA_ID_ID",
  "AUTH_MICROSOFT_ENTRA_ID_SECRET",
  "AUTH_MICROSOFT_ENTRA_ID_ISSUER",
] as const;

export async function signInWithMicrosoftEntra() {
  const missing = requiredEntraSettings.filter(
    (setting) => !process.env[setting]?.trim()
  );
  if (missing.length > 0) {
    console.error(
      "Microsoft Entra sign-in is missing required environment settings.",
      missing
    );
    redirect("/auth/error?error=Configuration");
  }

  await signIn("microsoft-entra-id", { redirectTo: "/portal" });
}
