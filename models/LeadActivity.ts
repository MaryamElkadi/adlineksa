import mongoose, { Schema, model, models } from "mongoose";

const LeadActivitySchema = new Schema(
  {
    leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    type: {
      type: String,
      enum: ["Phone Call", "WhatsApp", "Email", "Meeting", "Site Visit", "Quotation Sent", "Internal Note", "Other"],
      default: "Other",
    },
    summary: { type: String, required: true, trim: true, maxlength: 2000 },
    outcome: { type: String, default: "", trim: true, maxlength: 1000 },
    nextAction: { type: String, default: "", trim: true, maxlength: 1000 },
    nextFollowUpDate: { type: Date, default: null },
  },
  { timestamps: true }
);

LeadActivitySchema.index({ leadId: 1, createdAt: -1 });

export default models.LeadActivity || model("LeadActivity", LeadActivitySchema);
