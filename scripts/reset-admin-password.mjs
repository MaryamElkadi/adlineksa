// Sets a new random password for an admin account and prints it once.
// Passwords are stored as bcrypt hashes, so the old one cannot be recovered.
//
//   node scripts/reset-admin-password.mjs admin@example.com
//
// It also signs out every existing session of that account.
import { createRequire } from "module";
import crypto from "crypto";
import path from "path";

const require = createRequire(path.join(process.cwd(), "package.json"));
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

dotenv.config({ path: ".env.local", quiet: true });
dotenv.config({ quiet: true });

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: node scripts/reset-admin-password.mjs <admin-email>");
  process.exit(1);
}

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
const password = Array.from(crypto.randomBytes(20), (byte) => alphabet[byte % alphabet.length]).join("");

await mongoose.connect(process.env.MONGODB_URI);
const users = mongoose.connection.db.collection("users");
const result = await users.updateOne(
  { email, role: "admin" },
  {
    $set: { password: await bcrypt.hash(password, 12), isActive: true },
    $inc: { sessionVersion: 1 },
    $unset: { resetPasswordToken: "", resetPasswordExpires: "" },
  },
);
await mongoose.disconnect();

if (!result.matchedCount) {
  console.error(`No admin account found for ${email}`);
  process.exit(1);
}
console.log(`New password for ${email}:\n\n  ${password}\n\nSave it in a password manager; it is not stored anywhere else.`);
