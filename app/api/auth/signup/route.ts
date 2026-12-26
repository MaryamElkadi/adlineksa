import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";

import User from "@/models/User";
import { connectToDatabase } from "@/lib/mongodb";
import { createToken } from "@/lib/auth";
import { AUTH_COOKIE_NAME, getAuthCookieOptions } from "@/lib/authCookie";
import { getClientIp, rateLimitResponse } from "@/lib/rateLimit";
import { persistentRateLimit } from "@/lib/persistentRateLimit";
import { assertSameOrigin } from "@/lib/requestSecurity";
import { notifyAdmins } from "@/lib/notifications";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const limited = await persistentRateLimit(`signup:${getClientIp(req)}`, 8, 60 * 60_000);
  if (!limited.ok) {
    return NextResponse.json(rateLimitResponse(limited.retryAfter), {
      status: 429,
      headers: { "Retry-After": String(limited.retryAfter) },
    });
  }

  try {
    await connectToDatabase();

    const {
      firstName,
      lastName,
      email,
      phone,
      password,
    } = await req.json();

    if (
      !firstName ||
      !lastName ||
      !email ||
      !password ||
      typeof firstName !== "string" ||
      typeof lastName !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return NextResponse.json(
        {
          message: "Please fill all required fields.",
        },
        {
          status: 400,
        }
      );
    }

    if (!EMAIL_REGEX.test(email) || password.length < 6) {
      return NextResponse.json(
        { message: "A valid email and a password of at least 6 characters are required." },
        { status: 400 }
      );
    }

    const exists = await User.findOne({
      email: email.toLowerCase(),
    });

    if (exists) {
      return NextResponse.json(
        {
          message: "Email already exists.",
        },
        {
          status: 400,
        }
      );
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await User.create({
      firstName: firstName.trim().slice(0, 80),
      lastName: lastName.trim().slice(0, 80),
      email: email.toLowerCase().trim(),
      phone: typeof phone === "string" ? phone.trim().slice(0, 30) : "",
      password: hashedPassword,
      role: "user",
    });

    await notifyAdmins({
      title: "عميل جديد 👤",
      message: `سجّل حساب جديد: ${user.firstName} ${user.lastName} (${user.email}).`,
      link: "/admin/customers",
    });

    const token = createToken({
      id: user._id.toString(),
      role: user.role,
      sessionVersion: user.sessionVersion || 0,
    });

    const cookieStore = await cookies();

    cookieStore.set({
      name: AUTH_COOKIE_NAME,
      value: token,
      ...getAuthCookieOptions(),
    });

    return NextResponse.json({
      success: true,
      user: {
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Signup failed:", error instanceof Error ? error.name : "unknown");

    return NextResponse.json(
      {
        message: "Server Error",
      },
      {
        status: 500,
      }
    );
  }
}
