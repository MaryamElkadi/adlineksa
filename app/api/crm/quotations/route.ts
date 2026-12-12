import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import Quotation from "@/models/Quotation";
import { requireAdmin } from "@/lib/requireAdmin";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;

  try {
    await connectToDatabase();
    const { searchParams } = new URL(request.url);
    const leadId = searchParams.get("leadId");
    const query = leadId && /^[a-f\d]{24}$/i.test(leadId) ? { leadId } : {};
    const quotations = await Quotation.find(query).sort({ createdAt: -1 }).lean();
    return NextResponse.json(quotations.map((item: any) => ({ ...item, _id: String(item._id), id: String(item._id) })));
  } catch (error) {
    console.error("CRM QUOTATIONS GET ERROR:", error);
    return NextResponse.json({ message: "Could not load quotations" }, { status: 500 });
  }
}
