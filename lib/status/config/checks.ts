export type StatusCheckMethod = "HTTP" | "TCP" | "UDP" | "ICMP";

interface StatusCheckBase {
  id: string;
  name: string;
  category: string;
  url: string;
}

export type StatusCheckDefinition =
  | (StatusCheckBase & {
      method: "HTTP";
      httpMethod?: "GET" | "HEAD";
    })
  | (StatusCheckBase & { method: "TCP" })
  | (StatusCheckBase & {
      method: "UDP";
      udpPayload: string;
      expectedResponse?: string;
    })
  | (StatusCheckBase & { method: "ICMP" });

// Configure only services you own or are authorized to monitor.
// HTTP checks are read-only (GET/HEAD); UDP checks need a protocol-specific payload.
// Example HTTP URL: https://service.example.invalid/health
// Example TCP URL: tcp://service.example.invalid:443
// Example UDP URL: udp://service.example.invalid:53 (also set udpPayload)
// Example ICMP URL: icmp://service.example.invalid
export const statusChecks: StatusCheckDefinition[] = [
  {
    id: "client-portal",
    name: "Client Portal",
    category: "Core Services",
    method: "HTTP",
    url: "https://my.northdeck.net",
    httpMethod: "GET",
  },
  {
    id: "website",
    name: "Website",
    category: "Core Services",
    method: "HTTP",
    url: "https://northdeck.net",
    httpMethod: "GET",
  },
];
