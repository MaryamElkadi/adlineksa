import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import Lead from "@/models/Lead";
import { requireAdmin } from "@/lib/requireAdmin";

function csvEscape(value: unknown) {
  const text = String(value ?? "");
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;

  try {
    await connectToDatabase();
    const leads = await Lead.find({ isArchived: { $ne: true } }).sort({ createdAt: -1 }).lean();
    const headers = ["Company", "Contact Name", "Job Title", "Email", "Phone", "City", "Industry", "Source", "Priority", "Stage", "Estimated Value", "Expected Close", "Next Follow-up", "Notes", "Created"];
    const rows = leads.map((lead: any) => [
      lead.company, lead.contactName, lead.jobTitle, lead.email, lead.phone, lead.city, lead.industry,
      lead.source, lead.priority, lead.stage, lead.estimatedValue, lead.expectedCloseDate, lead.nextFollowUpDate,
      lead.notes, lead.createdAt,
    ].map(csvEscape).join(","));

    const csv = [headers.join(","), ...rows].join("\n");
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="adline-crm-leads.csv"',
      },
    });
  } catch (error) {
    console.error("CRM EXPORT ERROR:", error);
    return NextResponse.json({ message: "Could not export leads" }, { status: 500 });
  }
}
