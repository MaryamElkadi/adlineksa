import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import Lead from "@/models/Lead";
import LeadActivity from "@/models/LeadActivity";
import FollowUpTask from "@/models/FollowUpTask";
import Quotation from "@/models/Quotation";
import { requireAdmin } from "@/lib/requireAdmin";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  try {
    await connectToDatabase();
    const { id } = await params;
    if (!/^[a-f\d]{24}$/i.test(id)) return NextResponse.json({ message: "Invalid lead ID" }, { status: 400 });

    const lead = await Lead.findById(id).lean();
    if (!lead) return NextResponse.json({ message: "Lead not found" }, { status: 404 });

    const [activities, tasks, quotations] = await Promise.all([
      LeadActivity.find({ leadId: id }).sort({ createdAt: -1 }).lean(),
      FollowUpTask.find({ leadId: id }).sort({ dueDate: 1 }).lean(),
      Quotation.find({ leadId: id }).sort({ createdAt: -1 }).lean(),
    ]);

    return NextResponse.json({
      lead: { ...lead, _id: String((lead as any)._id), id: String((lead as any)._id) },
      activities: activities.map((item: any) => ({ ...item, _id: String(item._id), id: String(item._id) })),
      tasks: tasks.map((item: any) => ({ ...item, _id: String(item._id), id: String(item._id) })),
      quotations: quotations.map((item: any) => ({ ...item, _id: String(item._id), id: String(item._id) })),
    });
  } catch (error) {
    console.error("CRM LEAD GET ERROR:", error);
    return NextResponse.json({ message: "Could not load lead" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;

  try {
    await connectToDatabase();
    const { id } = await params;
    if (!/^[a-f\d]{24}$/i.test(id)) return NextResponse.json({ message: "Invalid lead ID" }, { status: 400 });

    const body = await request.json();
    const lead = await Lead.findById(id);
    if (!lead) return NextResponse.json({ message: "Lead not found" }, { status: 404 });

    const previousStage = lead.stage;
    const fields = [
      "company", "contactName", "jobTitle", "email", "phone", "city", "industry", "website",
      "source", "interests", "assignedTo", "priority", "stage", "lostReason", "estimatedValue",
      "expectedCloseDate", "lastContactDate", "nextFollowUpDate", "notes", "isArchived",
    ];

    for (const field of fields) {
      if (body[field] !== undefined) {
        if (field === "assignedTo") {
          (lead as any)[field] = typeof body[field] === "string" && /^[a-f\d]{24}$/i.test(body[field]) ? body[field] : null;
        } else if (field === "interests") {
          (lead as any)[field] = Array.isArray(body[field]) ? body[field].map((item: unknown) => String(item).trim()).filter(Boolean).slice(0, 30) : [];
        } else if (field === "estimatedValue") {
          (lead as any)[field] = Number.isFinite(Number(body[field])) ? Math.max(0, Number(body[field])) : 0;
        } else if (["expectedCloseDate", "lastContactDate", "nextFollowUpDate"].includes(field)) {
          (lead as any)[field] = body[field] ? new Date(body[field]) : null;
        } else if (typeof body[field] === "string") {
          (lead as any)[field] = body[field].trim().slice(0, field === "notes" ? 4000 : 240);
        } else if (typeof body[field] === "boolean") {
          (lead as any)[field] = body[field];
        }
      }
    }

    await lead.save();

    if (body.stage && body.stage !== previousStage) {
      await LeadActivity.create({
        leadId: id,
        userId: auth.user?._id || null,
        type: "Internal Note",
        summary: `Stage changed from ${previousStage} to ${body.stage}.`,
        outcome: body.stage === "Lost" ? String(body.lostReason || "").trim() : "",
      });
    }

    return NextResponse.json({ success: true, lead: { ...lead.toObject(), _id: String(lead._id), id: String(lead._id) } });
  } catch (error) {
    console.error("CRM LEAD UPDATE ERROR:", error);
    return NextResponse.json({ message: "Could not update lead" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  try {
    await connectToDatabase();
    const { id } = await params;
    if (!/^[a-f\d]{24}$/i.test(id)) return NextResponse.json({ message: "Invalid lead ID" }, { status: 400 });
    await Lead.findByIdAndUpdate(id, { isArchived: true });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error("CRM LEAD DELETE ERROR:", error);
    return NextResponse.json({ message: "Could not archive lead" }, { status: 500 });
  }
}
