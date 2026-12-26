import Notification from "@/models/Notification";
import User from "@/models/User";
import { connectToDatabase } from "@/lib/mongodb";

interface CreateNotificationParams {
  userId: string;
  title: string;
  message: string;
  link?: string;
  type?: "order" | "quote" | "proof" | "ticket" | "system";
}

export async function createNotification({
  userId,
  title,
  message,
  link = "",
  type = "system",
}: CreateNotificationParams) {
  try {
    await connectToDatabase();
    await Notification.create({
      userId,
      title,
      message,
      link,
      type,
      read: false,
    });
  } catch (error) {
    console.error("CREATE NOTIFICATION ERROR:", error);
  }
}

/** Sends the same notification to every active admin account. */
export async function notifyAdmins({
  title,
  message,
  link = "/admin",
  type = "system",
}: Omit<CreateNotificationParams, "userId">) {
  try {
    await connectToDatabase();
    const admins = await User.find({ role: "admin", isActive: { $ne: false } })
      .select("_id")
      .lean();
    if (!admins.length) return;

    await Notification.insertMany(
      admins.map((admin) => ({
        userId: admin._id,
        title,
        message,
        link,
        type,
        read: false,
      }))
    );
  } catch (error) {
    console.error("NOTIFY ADMINS ERROR:", error);
  }
}
