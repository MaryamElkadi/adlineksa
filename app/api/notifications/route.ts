import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import Notification from "@/models/Notification";
import { getCurrentUser } from "@/lib/currentUser";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    await connectToDatabase();

    const notifications = await Notification.find({ userId: currentUser._id })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    const unreadCount = await Notification.countDocuments({
      userId: currentUser._id,
      read: false,
    });

    return NextResponse.json({
      notifications: notifications.map((n: any) => ({
        ...n,
        _id: n._id.toString(),
        id: n._id.toString(),
      })),
      unreadCount,
    });
  } catch (error) {
    console.error("GET NOTIFICATIONS ERROR:", error);
    return NextResponse.json(
      { message: "Could not load notifications" },
      { status: 500 }
    );
  }
}

/** Marks one notification as read when an `id` is sent, otherwise all of them. */
export async function PATCH(request: Request) {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const id = body?.id;
    if (id !== undefined && (typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id))) {
      return NextResponse.json({ message: "Invalid notification id" }, { status: 400 });
    }

    await connectToDatabase();

    await Notification.updateMany(
      { userId: currentUser._id, read: false, ...(id ? { _id: id } : {}) },
      { read: true }
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("MARK NOTIFICATIONS READ ERROR:", error);
    return NextResponse.json(
      { message: "Could not update notifications" },
      { status: 500 }
    );
  }
}
