import mongoose, { Schema, model, models } from "mongoose";

const LeadSchema = new Schema(
  {
    company: { type: String, required: true, trim: true, maxlength: 160 },
    contactName: { type: String, required: true, trim: true, maxlength: 120 },
    jobTitle: { type: String, default: "", trim: true, maxlength: 120 },
    email: { type: String, default: "", lowercase: true, trim: true, maxlength: 160 },
    phone: { type: String, default: "", trim: true, maxlength: 40 },
    city: { type: String, default: "Other", trim: true, maxlength: 80 },
    industry: { type: String, default: "", trim: true, maxlength: 120 },
    website: { type: String, default: "", trim: true, maxlength: 240 },
    source: { type: String, default: "Manual", trim: true, maxlength: 120 },
    interests: { type: [String], default: [] },
    assignedTo: { type: Schema.Types.ObjectId, ref: "User", default: null },
    priority: { type: String, enum: ["High", "Medium", "Low"], default: "Medium" },
    stage: {
      type: String,
      enum: [
        "New Lead",
        "Contacted",
        "Interested",
        "Qualified",
        "Quote Requested",
        "Quote Sent",
        "Negotiation",
        "Won",
        "Lost",
        "Follow Up Later",
      ],
      default: "New Lead",
    },
    lostReason: { type: String, default: "", trim: true, maxlength: 240 },
    estimatedValue: { type: Number, default: 0, min: 0 },
    expectedCloseDate: { type: Date, default: null },
    lastContactDate: { type: Date, default: null },
    nextFollowUpDate: { type: Date, default: null },
    notes: { type: String, default: "", maxlength: 4000 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

LeadSchema.index({ company: 1, contactName: 1 });
LeadSchema.index({ email: 1 });
LeadSchema.index({ assignedTo: 1, stage: 1 });
LeadSchema.index({ nextFollowUpDate: 1 });
LeadSchema.index({ createdAt: -1 });

export default models.Lead || model("Lead", LeadSchema);
