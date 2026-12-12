import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import Lead from "@/models/Lead";
import FollowUpTask from "@/models/FollowUpTask";
import Quotation from "@/models/Quotation";
import { requireAdmin } from "@/lib/requireAdmin";

const STAGE_PROBABILITY: Record<string, number> = {
  "New Lead": 0.1,
  "Contacted": 0.2,
  "Interested": 0.35,
  "Qualified": 0.5,
  "Quote Requested": 0.6,
  "Quote Sent": 0.7,
  "Negotiation": 0.8,
  "Won": 1,
  "Lost": 0,
  "Follow Up Later": 0.15,
};

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;

  try {
    await connectToDatabase();
    const { searchParams } = new URL(request.url);
    const assignedTo = searchParams.get("assignedTo") || "all";
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);

    const leadQuery: Record<string, unknown> = { isArchived: { $ne: true } };
    if (assignedTo !== "all" && /^[a-f\d]{24}$/i.test(assignedTo)) leadQuery.assignedTo = assignedTo;
    if (assignedTo === "me") leadQuery.assignedTo = auth.user?._id;

    const [leads, dueToday, overdue, awaitingQuotes, users] = await Promise.all([
      Lead.find(leadQuery).lean(),
      FollowUpTask.countDocuments({ ... (assignedTo !== "all" ? { assignedTo: assignedTo === "me" ? auth.user?._id : assignedTo } : {}), status: "Pending", dueDate: { $gte: startOfDay, $lt: endOfDay } }),
      FollowUpTask.countDocuments({ ... (assignedTo !== "all" ? { assignedTo: assignedTo === "me" ? auth.user?._id : assignedTo } : {}), status: "Pending", dueDate: { $lt: startOfDay } }),
      Quotation.countDocuments({ status: { $in: ["Pending", "Sent", "Quoted"] }, ...(assignedTo !== "all" ? {} : {}) }),
      (await import("@/models/User")).default.find({ role: "admin" }).select("firstName lastName").lean(),
    ]);

    const activeLeads = leads.filter((lead: any) => !["Won", "Lost"].includes(lead.stage));
    const newThisMonth = leads.filter((lead: any) => new Date(lead.createdAt) >= startOfMonth).length;
    const won = leads.filter((lead: any) => lead.stage === "Won").length;
    const lost = leads.filter((lead: any) => lead.stage === "Lost").length;
    const totalPipelineValue = activeLeads.reduce((sum: number, lead: any) => sum + (lead.estimatedValue || 0), 0);
    const weightedPipelineValue = activeLeads.reduce((sum: number, lead: any) => sum + (lead.estimatedValue || 0) * (STAGE_PROBABILITY[lead.stage] || 0), 0);
    const conversionRate = won + lost > 0 ? won / (won + lost) : 0;

    const byStage = Object.keys(STAGE_PROBABILITY).map((stage) => ({
      stage,
      count: leads.filter((lead: any) => lead.stage === stage).length,
      value: leads.filter((lead: any) => lead.stage === stage).reduce((sum: number, lead: any) => sum + (lead.estimatedValue || 0), 0),
    }));

    const byAssignee = (users as any[]).map((user: any) => ({
      userId: String(user._id),
      name: `${user.firstName || ""} ${user.lastName || ""}`.trim() || "Unassigned",
      count: leads.filter((lead: any) => String(lead.assignedTo) === String(user._id)).length,
      value: leads.filter((lead: any) => String(lead.assignedTo) === String(user._id)).reduce((sum: number, lead: any) => sum + (lead.estimatedValue || 0), 0),
    }));

    return NextResponse.json({
      totalActiveLeads: activeLeads.length,
      newLeadsThisMonth: newThisMonth,
      won,
      lost,
      totalPipelineValue,
      weightedPipelineValue,
      conversionRate,
      dueToday,
      overdue,
      awaitingQuotes,
      byStage,
      byAssignee,
      stageProbability: STAGE_PROBABILITY,
    });
  } catch (error) {
    console.error("CRM DASHBOARD ERROR:", error);
    return NextResponse.json({ message: "Could not load CRM dashboard" }, { status: 500 });
  }
}
