import { Document, Schema, model, Types } from "mongoose";
import { baseFields, IBaseDocument } from "./common";
import type { MatchingSelection } from "../utils/providerMatching";

export interface IOrderAssignment extends Document, IBaseDocument {
  orderId: Types.ObjectId;
  providerId: Types.ObjectId;
  assignmentType: "dispatch" | "appointment" | "direct_request";
  status: "pending" | "accepted" | "rejected" | "timeout" | "cancelled";
  assignedAt: Date;
  responseDeadline: Date;
  rejectReason?: string | null;
  respondedAt?: Date | null;
  matchingSelection?: MatchingSelection;
}

const OrderAssignmentSchema = new Schema<IOrderAssignment>(
  {
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    providerId: { type: Schema.Types.ObjectId, ref: "Provider", required: true },
    assignmentType: {
      type: String,
      enum: ["dispatch", "appointment", "direct_request"],
      default: "dispatch",
    },
    status: {
      type: String,
      enum: ["pending", "accepted", "rejected", "timeout", "cancelled"],
      default: "pending",
    },
    assignedAt: { type: Date, default: Date.now },
    responseDeadline: { type: Date, required: true },
    rejectReason: { type: String, default: null },
    respondedAt: { type: Date, default: null },
    matchingSelection: { type: new Schema<MatchingSelection>({
      version: { type: String, required: true },
      reason: { type: String, enum: ["quality", "opportunity", "weighted"], required: true },
      score: { type: Number, required: true, min: 0, max: 100 },
      scores: { type: new Schema({
        distance: { type: Number, required: true, min: 0, max: 100 },
        rating: { type: Number, required: true, min: 0, max: 100 },
        reliability: { type: Number, required: true, min: 0, max: 100 },
        experience: { type: Number, required: true, min: 0, max: 100 },
      }, { _id: false }), required: true },
    }, { _id: false }), select: false },
    ...baseFields,
  },
  { timestamps: true },
);

OrderAssignmentSchema.index({ orderId: 1 });
OrderAssignmentSchema.index({ providerId: 1, status: 1 });
OrderAssignmentSchema.index({ providerId: 1, isDeleted: 1, assignedAt: -1 });
OrderAssignmentSchema.index(
   { orderId: 1, providerId: 1 },
   { unique: true }
);

export const OrderAssignment = model<IOrderAssignment>(
  "OrderAssignment",
  OrderAssignmentSchema,
  "orderassignments",
);
