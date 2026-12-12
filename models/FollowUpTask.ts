import mongoose, { Schema, model, models } from "mongoose";

const FollowUpTaskSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    leadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null, index: true },
    assignedTo: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    dueDate: { type: Date, required: true, index: true },
    priority: { type: String, enum: ["High", "Medium", "Low"], default: "Medium" },
    status: { type: String, enum: ["Pending", "Completed", "Cancelled"], default: "Pending", index: true },
    completedAt: { type: Date, default: null },
    reminderStatus: { type: String, enum: ["Pending", "Sent", "Failed", "Not Needed"], default: "Pending" },
    notes: { type: String, default: "", maxlength: 2000 },
  },
  { timestamps: true }
);

FollowUpTaskSchema.index({ assignedTo: 1, status: 1, dueDate: 1 });
FollowUpTaskSchema.index({ leadId: 1, status: 1 });

export default models.FollowUpTask || model("FollowUpTask", FollowUpTaskSchema);
