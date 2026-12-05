import NextAuth from "next-auth";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import {
  getRoleNames,
  pulseAdminSignInResult,
} from "@/lib/auth/roles";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    MicrosoftEntraID({
      clientId: process.env.AUTH_MICROSOFT_ENTRA_ID_ID,
      clientSecret: process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET,
      issuer: process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER,
    }),
  ],
  pages: {
    error: "/auth/error",
  },
  session: { maxAge: 8 * 60 * 60 },
  callbacks: {
    signIn({ profile }) {
      return pulseAdminSignInResult(profile?.roles);
    },
    jwt({ token, profile }) {
      if (profile) token.roles = getRoleNames(profile.roles);
      return token;
    },
    session({ session, token }) {
      if (session.user) session.user.roles = getRoleNames(token.roles);
      return session;
    },
  },
});
