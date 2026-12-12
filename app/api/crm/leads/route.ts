import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import Lead from "@/models/Lead";
import User from "@/models/User";
import { requireAdmin } from "@/lib/requireAdmin";

const PAGE_DEFAULT = 20;

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;

  try {
    await connectToDatabase();
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("search") || "").trim().slice(0, 120);
    const stage = searchParams.get("stage") || "";
    const priority = searchParams.get("priority") || "";
    const city = searchParams.get("city") || "";
    const assignedTo = searchParams.get("assignedTo") || "";
    const includeArchived = searchParams.get("archived") === "true";
    const page = Math.max(1, Number(searchParams.get("page") || "1"));
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") || String(PAGE_DEFAULT))));
    const sort = searchParams.get("sort") || "createdAt";
    const direction = searchParams.get("direction") === "asc" ? 1 : -1;

    const query: Record<string, unknown> = {};
    if (!includeArchived) query.isArchived = { $ne: true };
    if (stage && stage !== "all") query.stage = stage;
    if (priority && priority !== "all") query.priority = priority;
    if (city && city !== "all") query.city = city;
    if (assignedTo && assignedTo !== "all") {
      if (assignedTo === "me") query.assignedTo = auth.user?._id;
      else if (/^[a-f\d]{24}$/i.test(assignedTo)) query.assignedTo = assignedTo;
    }
    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      query.$or = [
        { company: regex },
        { contactName: regex },
        { email: regex },
        { phone: regex },
        { industry: regex },
        { notes: regex },
      ];
    }

    const sortField = ["createdAt", "updatedAt", "company", "estimatedValue", "nextFollowUpDate", "priority"].includes(sort)
      ? sort
      : "createdAt";

    const [total, leads] = await Promise.all([
      Lead.countDocuments(query),
      Lead.find(query)
        .sort({ [sortField]: direction })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    const userIds = [...new Set(leads.flatMap((lead: any) => [lead.assignedTo, lead.createdBy].filter(Boolean).map(String)))];
    const users = userIds.length
      ? await User.find({ _id: { $in: userIds } }).select("firstName lastName email").lean()
      : [];
    const userMap = new Map(users.map((user: any) => [String(user._id), `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.email]));

    return NextResponse.json({
      leads: leads.map((lead: any) => ({
        ...lead,
        _id: String(lead._id),
        id: String(lead._id),
        assignedToName: lead.assignedTo ? userMap.get(String(lead.assignedTo)) || null : null,
        createdByName: lead.createdBy ? userMap.get(String(lead.createdBy)) || null : null,
      })),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("CRM LEADS GET ERROR:", error);
    return NextResponse.json({ message: "Could not load leads" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;

  try {
    await connectToDatabase();
    const body = await request.json();
    const company = String(body.company || "").trim().slice(0, 160);
    const contactName = String(body.contactName || "").trim().slice(0, 120);

    if (!company || !contactName) {
      return NextResponse.json({ message: "Company and contact name are required." }, { status: 400 });
    }

    const email = typeof body.email === "string" ? body.email.toLowerCase().trim().slice(0, 160) : "";
    if (email) {
      const duplicate = await Lead.findOne({ email, company: new RegExp(`^${escapeRegex(company)}$`, "i"), isArchived: { $ne: true } }).lean();
      if (duplicate) {
        return NextResponse.json(
          { message: "A similar lead already exists.", duplicateId: String((duplicate as any)._id) },
          { status: 409 }
        );
      }
    }

    const assignedTo = typeof body.assignedTo === "string" && /^[a-f\d]{24}$/i.test(body.assignedTo) ? body.assignedTo : null;
    const lead = await Lead.create({
      company,
      contactName,
      jobTitle: String(body.jobTitle || "").trim().slice(0, 120),
      email,
      phone: String(body.phone || "").trim().slice(0, 40),
      city: String(body.city || "Other").trim().slice(0, 80),
      industry: String(body.industry || "").trim().slice(0, 120),
      website: String(body.website || "").trim().slice(0, 240),
      source: String(body.source || "Manual").trim().slice(0, 120),
      interests: Array.isArray(body.interests) ? body.interests.map((item: unknown) => String(item).trim()).filter(Boolean).slice(0, 30) : [],
      assignedTo,
      priority: ["High", "Medium", "Low"].includes(body.priority) ? body.priority : "Medium",
      stage: ["New Lead", "Contacted", "Interested", "Qualified", "Quote Requested", "Quote Sent", "Negotiation", "Won", "Lost", "Follow Up Later"].includes(body.stage)
        ? body.stage
        : "New Lead",
      lostReason: String(body.lostReason || "").trim().slice(0, 240),
      estimatedValue: Number.isFinite(Number(body.estimatedValue)) ? Math.max(0, Number(body.estimatedValue)) : 0,
      expectedCloseDate: body.expectedCloseDate ? new Date(body.expectedCloseDate) : null,
      lastContactDate: body.lastContactDate ? new Date(body.lastContactDate) : null,
      nextFollowUpDate: body.nextFollowUpDate ? new Date(body.nextFollowUpDate) : null,
      notes: String(body.notes || "").trim().slice(0, 4000),
      createdBy: auth.user?._id || null,
    });

    return NextResponse.json({ _id: String(lead._id), id: String(lead._id), ...lead.toObject() }, { status: 201 });
  } catch (error) {
    console.error("CRM LEAD CREATE ERROR:", error);
    return NextResponse.json({ message: "Could not create lead" }, { status: 500 });
  }
}
