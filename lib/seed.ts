import bcrypt from "bcryptjs";
import { CATEGORIES, PRODUCTS } from "@/lib/constants";
import Category from "@/models/Category";
import Product from "@/models/Product";
import User from "@/models/User";

let seedPromise: Promise<void> | undefined;

export function ensureInitialCatalog() {
  if (!seedPromise) seedPromise = (async () => {
    if (await Category.estimatedDocumentCount() === 0) {
      await Category.insertMany(CATEGORIES.map(({ id, itemCount, ...category }) => category));
    }
    if (await Product.estimatedDocumentCount() === 0) {
      await Product.insertMany(PRODUCTS.map(({ id, ...product }) => ({ ...product, featured: true })));
    }
    const adminExists = await User.findOne({ role: "admin" });
    const seedAdminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
    const seedAdminPassword = process.env.SEED_ADMIN_PASSWORD;
    if (!adminExists && seedAdminEmail && seedAdminPassword && seedAdminPassword.length >= 12) {
      const hashedPassword = await bcrypt.hash(seedAdminPassword, 12);
      await User.create({
        firstName: process.env.SEED_ADMIN_FIRST_NAME?.trim() || "Admin",
        lastName: process.env.SEED_ADMIN_LAST_NAME?.trim() || "User",
        email: seedAdminEmail,
        password: hashedPassword,
        role: "admin",
        isVerified: true,
        isActive: true,
      });
    }
  })();
  return seedPromise;
}

