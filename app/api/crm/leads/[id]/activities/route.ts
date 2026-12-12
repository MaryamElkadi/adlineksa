import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import LeadActivity from "@/models/LeadActivity";
import FollowUpTask from "@/models/FollowUpTask";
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
    const activities = await LeadActivity.find({ leadId: id }).sort({ createdAt: -1 }).lean();
    return NextResponse.json(activities.map((item: any) => ({ ...item, _id: String(item._id), id: String(item._id) })));
  } catch (error) {
    console.error("CRM ACTIVITIES GET ERROR:", error);
    return NextResponse.json({ message: "Could not load activities" }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;

  try {
    await connectToDatabase();
    const { id } = await params;
    const body = await request.json();
    if (!body.summary || typeof body.summary !== "string") {
      return NextResponse.json({ message: "Activity summary is required." }, { status: 400 });
    }

    const activity = await LeadActivity.create({
      leadId: id,
      userId: auth.user?._id || null,
      type: typeof body.type === "string" ? body.type : "Other",
      summary: body.summary.trim().slice(0, 2000),
      outcome: typeof body.outcome === "string" ? body.outcome.trim().slice(0, 1000) : "",
      nextAction: typeof body.nextAction === "string" ? body.nextAction.trim().slice(0, 1000) : "",
      nextFollowUpDate: body.nextFollowUpDate ? new Date(body.nextFollowUpDate) : null,
    });

    if (body.nextFollowUpDate) {
      await FollowUpTask.create({
        title: body.nextAction ? String(body.nextAction).trim().slice(0, 200) : `Follow up: ${String(body.summary).trim().slice(0, 120)}`,
        leadId: id,
        assignedTo: auth.user?._id || null,
        createdBy: auth.user?._id || null,
        dueDate: new Date(body.nextFollowUpDate),
        priority: "Medium",
        status: "Pending",
      });
    }

    return NextResponse.json({ _id: String(activity._id), id: String(activity._id), ...activity.toObject() }, { status: 201 });
  } catch (error) {
    console.error("CRM ACTIVITY CREATE ERROR:", error);
    return NextResponse.json({ message: "Could not create activity" }, { status: 500 });
  }
}
