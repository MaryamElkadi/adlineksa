import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import FollowUpTask from "@/models/FollowUpTask";
import { requireAdmin } from "@/lib/requireAdmin";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;

  try {
    await connectToDatabase();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "all";
    const assignedTo = searchParams.get("assignedTo") || "all";
    const view = searchParams.get("view") || "all";
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);

    const query: Record<string, unknown> = {};
    if (status !== "all") query.status = status;
    if (assignedTo === "me") query.assignedTo = auth.user?._id;
    else if (assignedTo !== "all" && /^[a-f\d]{24}$/i.test(assignedTo)) query.assignedTo = assignedTo;

    if (view === "today") query.dueDate = { $gte: startOfDay, $lt: endOfDay };
    if (view === "overdue") query.dueDate = { $lt: startOfDay };
    if (view === "upcoming") query.dueDate = { $gte: endOfDay };

    const tasks = await FollowUpTask.find(query).sort({ dueDate: 1 }).lean();
    return NextResponse.json(tasks.map((task: any) => ({ ...task, _id: String(task._id), id: String(task._id) })));
  } catch (error) {
    console.error("CRM TASKS GET ERROR:", error);
    return NextResponse.json({ message: "Could not load tasks" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;

  try {
    await connectToDatabase();
    const body = await request.json();
    if (!body.title || typeof body.title !== "string") {
      return NextResponse.json({ message: "Task title is required." }, { status: 400 });
    }
    if (!body.dueDate) {
      return NextResponse.json({ message: "Due date is required." }, { status: 400 });
    }

    const task = await FollowUpTask.create({
      title: body.title.trim().slice(0, 200),
      leadId: typeof body.leadId === "string" && /^[a-f\d]{24}$/i.test(body.leadId) ? body.leadId : null,
      assignedTo: typeof body.assignedTo === "string" && /^[a-f\d]{24}$/i.test(body.assignedTo) ? body.assignedTo : auth.user?._id || null,
      createdBy: auth.user?._id || null,
      dueDate: new Date(body.dueDate),
      priority: ["High", "Medium", "Low"].includes(body.priority) ? body.priority : "Medium",
      status: "Pending",
      notes: typeof body.notes === "string" ? body.notes.trim().slice(0, 2000) : "",
    });

    return NextResponse.json({ _id: String(task._id), id: String(task._id), ...task.toObject() }, { status: 201 });
  } catch (error) {
    console.error("CRM TASK CREATE ERROR:", error);
    return NextResponse.json({ message: "Could not create task" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;

  try {
    await connectToDatabase();
    const body = await request.json();
    if (!body.id || !/^[a-f\d]{24}$/i.test(String(body.id))) {
      return NextResponse.json({ message: "Task ID is required." }, { status: 400 });
    }

    const task = await FollowUpTask.findById(body.id);
    if (!task) return NextResponse.json({ message: "Task not found" }, { status: 404 });

    if (body.title !== undefined) task.title = String(body.title).trim().slice(0, 200);
    if (body.dueDate !== undefined) task.dueDate = new Date(body.dueDate);
    if (body.priority !== undefined && ["High", "Medium", "Low"].includes(body.priority)) task.priority = body.priority;
    if (body.status !== undefined && ["Pending", "Completed", "Cancelled"].includes(body.status)) {
      task.status = body.status;
      if (body.status === "Completed") task.completedAt = new Date();
      if (body.status !== "Completed") task.completedAt = null;
    }
    if (body.assignedTo !== undefined) {
      task.assignedTo = typeof body.assignedTo === "string" && /^[a-f\d]{24}$/i.test(body.assignedTo) ? (body.assignedTo as any) : null;
    }
    if (body.reminderStatus !== undefined) task.reminderStatus = body.reminderStatus;
    if (body.notes !== undefined) task.notes = String(body.notes).trim().slice(0, 2000);

    await task.save();
    return NextResponse.json({ success: true, task: { ...task.toObject(), _id: String(task._id), id: String(task._id) } });
  } catch (error) {
    console.error("CRM TASK UPDATE ERROR:", error);
    return NextResponse.json({ message: "Could not update task" }, { status: 500 });
  }
}
