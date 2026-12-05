import mongoose, { Schema } from "mongoose";
import {
  incidentStatuses,
  type Incident,
  type IncidentUpdate,
} from "@/types/incident";
import type { Status } from "@/types/status";

export interface IncidentDocument extends Incident {
  expiresAt: Date;
}

export interface StatusTransitionDocument {
  eventId: string;
  id: string;
  name: string;
  category: string;
  status: Status;
  previousStatus?: Status;
  changedAt: string;
  incidentId?: string;
  expiresAt: Date;
}

export interface ServiceStatusDocument {
  serviceId: string;
  status: Status;
  checkedAt: string;
}

export interface UptimeObservationDocument {
  serviceId: string;
  date: string;
  checks: number;
  operationalChecks: number;
  expiresAt: Date;
}

const incidentUpdateSchema = new Schema<IncidentUpdate>(
  {
    status: {
      type: String,
      enum: [...incidentStatuses],
      required: true,
    },
    message: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { _id: false }
);

const incidentSchema = new Schema<IncidentDocument>(
  {
    id: { type: String, required: true, unique: true },
    serviceId: { type: String, required: true, index: true },
    serviceName: { type: String, required: true },
    category: { type: String, required: true },
    title: { type: String, required: true },
    status: {
      type: String,
      enum: [...incidentStatuses],
      required: true,
    },
    startedAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
    resolvedAt: { type: String },
    updates: { type: [incidentUpdateSchema], default: [] },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false }
);
incidentSchema.index({ startedAt: -1, id: -1 });
incidentSchema.index({ serviceId: 1, status: 1 });

const statusTransitionSchema = new Schema<StatusTransitionDocument>(
  {
    eventId: { type: String, required: true, unique: true },
    id: { type: String, required: true },
    name: { type: String, required: true },
    category: { type: String, required: true },
    status: { type: String, required: true },
    previousStatus: { type: String },
    changedAt: { type: String, required: true },
    incidentId: { type: String },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false }
);
statusTransitionSchema.index({ changedAt: -1, eventId: -1 });

const serviceStatusSchema = new Schema<ServiceStatusDocument>(
  {
    serviceId: { type: String, required: true, unique: true },
    status: { type: String, required: true },
    checkedAt: { type: String, required: true },
  },
  { versionKey: false }
);

const uptimeObservationSchema = new Schema<UptimeObservationDocument>(
  {
    serviceId: { type: String, required: true },
    date: { type: String, required: true },
    checks: { type: Number, required: true, min: 0 },
    operationalChecks: { type: Number, required: true, min: 0 },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false }
);
uptimeObservationSchema.index({ serviceId: 1, date: 1 }, { unique: true });

export const IncidentModel =
  (mongoose.models.StatusIncident as
    | mongoose.Model<IncidentDocument>
    | undefined) ?? mongoose.model<IncidentDocument>("StatusIncident", incidentSchema);

export const StatusTransitionModel =
  (mongoose.models.StatusTransition as
    | mongoose.Model<StatusTransitionDocument>
    | undefined) ??
  mongoose.model<StatusTransitionDocument>(
    "StatusTransition",
    statusTransitionSchema
  );

export const ServiceStatusModel =
  (mongoose.models.ServiceStatus as
    | mongoose.Model<ServiceStatusDocument>
    | undefined) ??
  mongoose.model<ServiceStatusDocument>("ServiceStatus", serviceStatusSchema);

export const UptimeObservationModel =
  (mongoose.models.UptimeObservation as
    | mongoose.Model<UptimeObservationDocument>
    | undefined) ??
  mongoose.model<UptimeObservationDocument>(
    "UptimeObservation",
    uptimeObservationSchema
  );
