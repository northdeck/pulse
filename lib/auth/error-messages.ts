export interface AuthErrorMessage {
  title: string;
  description: string;
}

const errorMessages: Record<string, AuthErrorMessage> = {
  AccessDenied: {
    title: "You don’t have access",
    description:
      "Sign-in is limited to members assigned the Pulse.Admin app role. Ask your administrator to check the group-to-role assignment in Microsoft Entra.",
  },
  OAuthCallbackError: {
    title: "Sign-in wasn’t completed",
    description:
      "Microsoft sign-in was canceled or consent was declined. Try again, or ask your administrator to check the app registration and consent settings.",
  },
  Configuration: {
    title: "Sign-in isn’t configured",
    description:
      "Microsoft Entra sign-in is missing required server settings. Ask an administrator to check the application configuration.",
  },
};

export function getAuthErrorMessage(errorCode: unknown): AuthErrorMessage {
  if (
    typeof errorCode === "string" &&
    Object.prototype.hasOwnProperty.call(errorMessages, errorCode)
  ) {
    return errorMessages[errorCode];
  }

  return {
    title: "We couldn’t sign you in",
    description:
      "Something went wrong while signing in. Please try again, and contact SecOps if the problem continues.",
  };
}
