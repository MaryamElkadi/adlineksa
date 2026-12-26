import Notification from "@/models/Notification";
import User from "@/models/User";
import { after } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { sendAdminAlertEmail } from "@/lib/email";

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

/** ADMIN_NOTIFICATION_EMAIL (comma separated) overrides the admin accounts' own addresses. */
function adminEmailRecipients(admins: Array<{ email: string }>) {
  const configured = (process.env.ADMIN_NOTIFICATION_EMAIL || "")
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);
  return configured.length ? configured : admins.map((admin) => admin.email);
}

/** Notifies every active admin on the site and by email. */
export async function notifyAdmins({
  title,
  message,
  link = "/admin",
  type = "system",
}: Omit<CreateNotificationParams, "userId">) {
  try {
    await connectToDatabase();
    const admins = await User.find({ role: "admin", isActive: { $ne: false } })
      .select("_id email")
      .lean();

    // Sent after the response so a slow mail server never delays the customer.
    after(async () => {
      try {
        await sendAdminAlertEmail({ to: adminEmailRecipients(admins), title, message, link });
      } catch (error) {
        console.error("ADMIN ALERT EMAIL ERROR:", error);
      }
    });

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
