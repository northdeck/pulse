import {
  getIncidents,
  subscribeToIncidents,
} from "@/lib/status/incidents/store";
import { createIncidentStreamHandler } from "@/lib/status/incidents/stream";

export const GET = createIncidentStreamHandler({
  getIncidents,
  subscribeToIncidents,
});
