export interface PortalNavLink {
  type: "link";
  label: string;
  href: string;
}

export interface PortalNavDropdown {
  type: "dropdown";
  label: string;
  items: {
    label: string;
    href: string;
    detail: string;
  }[];
}

export const portalNavigation: (PortalNavLink | PortalNavDropdown)[] = [
  { type: "link", label: "Overview", href: "/portal" },
  {
    type: "dropdown",
    label: "Incidents",
    items: [
      {
        label: "Incident tools",
        href: "/portal/incidents",
        detail: "Pulse.Admin test page",
      },
      { label: "Incident history", href: "/history", detail: "Recent events" },
      { label: "Live status", href: "/", detail: "Current service health" },
    ],
  },
  {
    type: "dropdown",
    label: "Resources",
    items: [
      {
        label: "RSS feed",
        href: "/api/status/rss",
        detail: "Subscribe to updates",
      },
      { label: "Incident API", href: "/api/incidents", detail: "Incident data" },
    ],
  },
];
