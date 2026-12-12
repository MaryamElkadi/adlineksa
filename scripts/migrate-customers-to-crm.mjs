import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import fs from "node:fs";

const line = fs.readFileSync(".env.local", "utf8").split(/\r?\n/).find((l) => l.startsWith("MONGODB_URI="));
if (!line) throw new Error("MONGODB_URI not found in .env.local");
process.env.MONGODB_URI = line.slice("MONGODB_URI=".length).trim();

await mongoose.connect(process.env.MONGODB_URI);

const User = mongoose.models.User || mongoose.model("User", new mongoose.Schema({}, { strict: false, collection: "users" }));
const Lead = mongoose.models.Lead || mongoose.model("Lead", new mongoose.Schema({}, { strict: false, collection: "leads" }));

const customers = await User.find({ role: { $ne: "admin" }, email: { $exists: true, $ne: "" } }).lean();
console.log("customers found:", customers.length);

let created = 0;
let skipped = 0;

for (const customer of customers) {
  const existing = await Lead.findOne({ email: customer.email }).lean();
  if (existing) {
    skipped += 1;
    continue;
  }

  const name = `${customer.firstName || ""} ${customer.lastName || ""}`.trim() || "عميل";
  await Lead.create({
    company: name,
    contactName: name,
    jobTitle: "",
    email: customer.email,
    phone: customer.phone || "",
    city: "Dammam",
    industry: "",
    website: "",
    source: "Existing Customer",
    interests: [],
    assignedTo: null,
    priority: "Medium",
    stage: "New Lead",
    lostReason: "",
    estimatedValue: 0,
    expectedCloseDate: null,
    lastContactDate: null,
    nextFollowUpDate: null,
    notes: "",
    createdBy: null,
    isArchived: false,
  });
  created += 1;
}

console.log("leads created:", created);
console.log("leads skipped (already exist or no email):", skipped);
await mongoose.disconnect();
