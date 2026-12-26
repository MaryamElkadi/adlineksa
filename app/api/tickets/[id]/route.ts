import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import Ticket from "@/models/Ticket";
import { getCurrentUser } from "@/lib/currentUser";
import { createNotification, notifyAdmins } from "@/lib/notifications";

const STATUS_LABELS: Record<string, string> = {
  Open: "مفتوحة",
  "In Progress": "قيد المعالجة",
  Resolved: "تم الحل",
  Closed: "مغلقة",
};

export const dynamic = "force-dynamic";

function sanitizeTicket(doc: any, isAdmin: boolean) {
  const t = doc.toObject ? doc.toObject() : doc;

  const messages = Array.isArray(t.messages)
    ? t.messages.filter((m: any) => isAdmin || !m.isInternalNote)
    : [];

  return {
    ...t,
    _id: t._id.toString(),
    id: t._id.toString(),
    messages: messages.map((m: any) => ({
      ...m,
      _id: m._id ? m._id.toString() : undefined,
    })),
    date: t.createdAt ? new Date(t.createdAt).toISOString().slice(0, 10) : "",
  };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    await connectToDatabase();

    const ticket = await Ticket.findById(id).lean();

    if (!ticket) {
      return NextResponse.json({ message: "Ticket not found" }, { status: 404 });
    }

    if (
      currentUser.role !== "admin" &&
      ticket.userId?.toString() !== currentUser._id?.toString()
    ) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json(sanitizeTicket(ticket, currentUser.role === "admin"));
  } catch (error) {
    console.error("GET TICKET BY ID ERROR:", error);
    return NextResponse.json(
      { message: "Could not load ticket details" },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();

    if (!body.text && !body.message) {
      return NextResponse.json({ message: "Message text is required" }, { status: 400 });
    }

    await connectToDatabase();

    const ticket = await Ticket.findById(id);

    if (!ticket) {
      return NextResponse.json({ message: "Ticket not found" }, { status: 404 });
    }

    if (
      currentUser.role !== "admin" &&
      ticket.userId?.toString() !== currentUser._id?.toString()
    ) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const isInternal = currentUser.role === "admin" && Boolean(body.isInternalNote);
    const sender = currentUser.role === "admin" ? "admin" : "customer";
    const senderName =
      currentUser.role === "admin"
        ? "فريق الدعم الفني 🛡️"
        : `${currentUser.firstName || ""} ${currentUser.lastName || ""}`.trim() || currentUser.email;

    const newMessage = {
      sender,
      senderName,
      text: body.text || body.message,
      attachments: Array.isArray(body.attachments) ? body.attachments : [],
      isInternalNote: isInternal,
      createdAt: new Date(),
    };

    ticket.messages.push(newMessage as any);

    if (currentUser.role === "admin") {
      ticket.adminReply = body.text || body.message;
      if (!isInternal && ticket.status === "Open") {
        ticket.status = "In Progress";
      }
    } else {
      if (ticket.status === "Resolved" || ticket.status === "Closed") {
        ticket.status = "Open";
      }
    }

    if (body.status && currentUser.role === "admin") {
      ticket.status = body.status;
    }

    await ticket.save();

    // Notify customer if admin replied publicly
    if (currentUser.role === "admin" && !isInternal) {
      await createNotification({
        userId: ticket.userId.toString(),
        title: "رد جديد على تذكرة الدعم",
        message: `قام فريق الدعم بالرد على تذكرتك رقم (${ticket.ticketNumber}).`,
        link: "/dashboard?tab=tickets",
        type: "ticket",
      });
    } else if (currentUser.role !== "admin") {
      await notifyAdmins({
        title: "رد جديد من عميل 💬",
        message: `رد جديد من ${senderName} على التذكرة رقم ${ticket.ticketNumber}: ${ticket.subject}`,
        link: "/admin/tickets",
        type: "ticket",
      });
    }

    return NextResponse.json(sanitizeTicket(ticket, currentUser.role === "admin"));
  } catch (error) {
    console.error("ADD TICKET MESSAGE ERROR:", error);
    return NextResponse.json(
      { message: "Could not post message to ticket" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    await connectToDatabase();

    const ticket = await Ticket.findById(id);

    if (!ticket) {
      return NextResponse.json({ message: "Ticket not found" }, { status: 404 });
    }

    if (
      currentUser.role !== "admin" &&
      ticket.userId?.toString() !== currentUser._id?.toString()
    ) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const previousStatus = ticket.status;
    const customerStatuses = new Set(["Closed", "Open"]);
    const adminStatuses = new Set(["Open", "In Progress", "Resolved", "Closed"]);
    if (body.status) {
      if (currentUser.role === "admin" && adminStatuses.has(body.status)) {
        ticket.status = body.status;
      } else if (currentUser.role !== "admin" && customerStatuses.has(body.status)) {
        ticket.status = body.status;
      }
    }
    if (body.priority && currentUser.role === "admin") ticket.priority = body.priority;

    await ticket.save();

    if (currentUser.role === "admin" && ticket.status !== previousStatus) {
      await createNotification({
        userId: ticket.userId.toString(),
        title: "تحديث حالة تذكرة الدعم",
        message: `حالة تذكرتك رقم ${ticket.ticketNumber} الآن: ${STATUS_LABELS[ticket.status]}.`,
        link: "/dashboard?tab=tickets",
        type: "ticket",
      });
    }

    return NextResponse.json(sanitizeTicket(ticket, currentUser.role === "admin"));
  } catch (error) {
    console.error("PATCH TICKET ERROR:", error);
    return NextResponse.json(
      { message: "Could not update ticket" },
      { status: 500 }
    );
  }
}