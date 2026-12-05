import mongoose, { Schema } from "mongoose";
import {
  incidentStatuses,
  type Incident,
  type IncidentUpdate,
} from "@/types/incident";
import type { Status } from "@/types/status";

export interface IncidentIdempotencyDocument {
  key: string;
  requestHash: string;
  incident: Incident;
  createdAt: Date;
  expiresAt: Date;
}

export interface IncidentNotificationOutboxDocument {
  eventId: string;
  incidentId: string;
  kind: "created" | "updated";
  incident: Incident;
  update: IncidentUpdate;
  status: "pending" | "processing" | "delivered";
  attempts: number;
  availableAt: Date;
  leaseUntil?: Date;
  leaseToken?: string;
  lastError?: string;
  lastFailureAt?: Date;
  createdAt: Date;
  deliveredAt?: Date;
}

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

const incidentIdempotencySchema = new Schema<IncidentIdempotencyDocument>(
  {
    key: { type: String, required: true, unique: true },
    requestHash: { type: String, required: true },
    incident: { type: Schema.Types.Mixed, required: true },
    createdAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false }
);

const incidentNotificationOutboxSchema =
  new Schema<IncidentNotificationOutboxDocument>(
    {
      eventId: { type: String, required: true, unique: true },
      incidentId: { type: String, required: true },
      kind: { type: String, enum: ["created", "updated"], required: true },
      incident: { type: Schema.Types.Mixed, required: true },
      update: { type: Schema.Types.Mixed, required: true },
      status: {
        type: String,
        enum: ["pending", "processing", "delivered"],
        required: true,
        default: "pending",
      },
      attempts: { type: Number, required: true, default: 0 },
      availableAt: { type: Date, required: true },
      leaseUntil: { type: Date },
      leaseToken: { type: String },
      lastError: { type: String },
      lastFailureAt: { type: Date },
      createdAt: { type: Date, required: true },
      deliveredAt: { type: Date },
    },
    { versionKey: false }
  );
incidentNotificationOutboxSchema.index({ status: 1, availableAt: 1, createdAt: 1 });
incidentNotificationOutboxSchema.index({ status: 1, leaseUntil: 1 });
incidentNotificationOutboxSchema.index({ status: 1, deliveredAt: 1 });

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

export const IncidentIdempotencyModel =
  (mongoose.models.IncidentIdempotency as
    | mongoose.Model<IncidentIdempotencyDocument>
    | undefined) ??
  mongoose.model<IncidentIdempotencyDocument>(
    "IncidentIdempotency",
    incidentIdempotencySchema
  );

export const IncidentNotificationOutboxModel =
  (mongoose.models.IncidentNotificationOutbox as
    | mongoose.Model<IncidentNotificationOutboxDocument>
    | undefined) ??
  mongoose.model<IncidentNotificationOutboxDocument>(
    "IncidentNotificationOutbox",
    incidentNotificationOutboxSchema
  );
