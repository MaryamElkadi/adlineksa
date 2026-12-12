import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { connectToDatabase } from "@/lib/mongodb";
import Lead from "@/models/Lead";
import { requireAdmin } from "@/lib/requireAdmin";

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const MAX_IMPORT_ROWS = 5000;

function normalizeRow(row: any) {
  return {
    company: String(row.company || row.Company || "").trim(),
    contactName: String(row.contactName || row["Contact Name"] || row.contact || "").trim(),
    jobTitle: String(row.jobTitle || row["Job Title"] || "").trim(),
    email: String(row.email || row.Email || "").trim().toLowerCase(),
    phone: String(row.phone || row.Phone || "").trim(),
    city: String(row.city || row.City || "Other").trim(),
    industry: String(row.industry || row.Industry || "").trim(),
    website: String(row.website || row.Website || "").trim(),
    source: String(row.source || row.Source || "Import").trim(),
    priority: String(row.priority || row.Priority || "Medium").trim(),
    stage: String(row.stage || row.Stage || "New Lead").trim(),
    estimatedValue: Number(row.estimatedValue || row["Estimated Value"] || 0) || 0,
    notes: String(row.notes || row.Notes || "").trim(),
  };
}

function validateRow(row: ReturnType<typeof normalizeRow>, index: number) {
  const errors: string[] = [];
  if (!row.company) errors.push("Company is required");
  if (!row.contactName) errors.push("Contact name is required");
  if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) errors.push("Invalid email");
  if (!["High", "Medium", "Low"].includes(row.priority)) errors.push("Invalid priority");
  if (!["New Lead", "Contacted", "Interested", "Qualified", "Quote Requested", "Quote Sent", "Negotiation", "Won", "Lost", "Follow Up Later"].includes(row.stage)) errors.push("Invalid stage");
  return { index, row, errors, valid: errors.length === 0 };
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;

  try {
    await connectToDatabase();
    const formData = await request.formData();
    const file = formData.get("file");
    const commit = formData.get("commit") === "true";
    if (!(file instanceof File)) return NextResponse.json({ message: "File is required." }, { status: 400 });
    if (file.size > MAX_IMPORT_BYTES) {
      return NextResponse.json({ message: "File is too large (max 5MB)." }, { status: 413 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const workbook = XLSX.read(buffer, { type: "buffer", cellFormula: false, cellHTML: false });
    const sheetName = workbook.SheetNames[0];
    const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
    if (!sheet) return NextResponse.json({ message: "The file has no sheets." }, { status: 400 });
    const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
    if (rawRows.length > MAX_IMPORT_ROWS) {
      return NextResponse.json({ message: `Too many rows (max ${MAX_IMPORT_ROWS}).` }, { status: 413 });
    }
    const preview = rawRows.map((row, index) => validateRow(normalizeRow(row), index));

    if (!commit) {
      return NextResponse.json({
        total: preview.length,
        valid: preview.filter((item) => item.valid).length,
        invalid: preview.filter((item) => !item.valid).length,
        rows: preview,
      });
    }

    let imported = 0;
    const errors: { index: number; errors: string[] }[] = [];
    for (const item of preview) {
      if (!item.valid) {
        errors.push({ index: item.index, errors: item.errors });
        continue;
      }
      try {
        const duplicate = await Lead.findOne({ email: item.row.email, company: new RegExp(`^${item.row.company.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), isArchived: { $ne: true } }).lean();
        if (duplicate) {
          errors.push({ index: item.index, errors: ["Duplicate lead"] });
          continue;
        }
        await Lead.create({ ...item.row, createdBy: auth.user?._id || null });
        imported += 1;
      } catch (error) {
        errors.push({ index: item.index, errors: [error instanceof Error ? error.message : "Import failed"] });
      }
    }

    return NextResponse.json({ total: preview.length, imported, skipped: preview.length - imported, errors });
  } catch (error) {
    console.error("CRM IMPORT ERROR:", error);
    return NextResponse.json({ message: "Could not import leads" }, { status: 500 });
  }
}
