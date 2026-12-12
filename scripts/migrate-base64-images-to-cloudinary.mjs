// Moves images stored inline as base64 in MongoDB to Cloudinary and keeps only
// their HTTPS URLs in the documents. Large base64 strings make every list and
// detail request slow, so this is a one-time cleanup.
//
//   node scripts/migrate-base64-images-to-cloudinary.mjs          # preview only, changes nothing
//   node scripts/migrate-base64-images-to-cloudinary.mjs --apply  # back up, upload and update
//
// With --apply, the original values of every touched field are first written to
// tmp/base64-images-backup-<timestamp>.json so they can be restored.
import { createRequire } from "module";
import fs from "fs";
import path from "path";

const require = createRequire(path.join(process.cwd(), "package.json"));
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const { v2: cloudinary } = require("cloudinary");

dotenv.config({ path: ".env.local", quiet: true });
dotenv.config({ quiet: true });

const APPLY = process.argv.includes("--apply");
const COLLECTIONS = ["products", "services", "exhibitions", "categories"];
const BASE64 = /^data:image\/[a-z0-9.+-]+;base64,/i;

const isBase64 = (value) => typeof value === "string" && BASE64.test(value);

function collectBase64(doc) {
  const values = new Set();
  for (const field of ["image", "coverImage"]) if (isBase64(doc[field])) values.add(doc[field]);
  if (Array.isArray(doc.gallery)) for (const item of doc.gallery) if (isBase64(item)) values.add(item);
  if (Array.isArray(doc.images)) for (const item of doc.images) if (isBase64(item?.url)) values.add(item.url);
  return [...values];
}

function replaceAll(doc, urlFor) {
  const update = {};
  for (const field of ["image", "coverImage"]) if (isBase64(doc[field])) update[field] = urlFor.get(doc[field]);
  if (Array.isArray(doc.gallery) && doc.gallery.some(isBase64)) {
    update.gallery = doc.gallery.map((item) => (isBase64(item) ? urlFor.get(item) : item));
  }
  if (Array.isArray(doc.images) && doc.images.some((item) => isBase64(item?.url))) {
    update.images = doc.images.map((item) => (isBase64(item?.url) ? { ...item, url: urlFor.get(item.url) } : item));
  }
  return update;
}

async function upload(dataUrl, folder) {
  const result = await cloudinary.uploader.upload(dataUrl, { folder, resource_type: "image" });
  if (!result?.secure_url) throw new Error("Cloudinary returned no secure_url");
  return result.secure_url;
}

async function main() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not set");
  if (APPLY && !(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET)) {
    throw new Error("Cloudinary credentials are not set");
  }
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });

  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;
  const backupPath = path.join(process.cwd(), "tmp", `base64-images-backup-${Date.now()}.json`);
  let backupStream = null;
  let totals = { docs: 0, images: 0, bytes: 0, updated: 0, failed: 0 };

  if (APPLY) {
    fs.mkdirSync(path.dirname(backupPath), { recursive: true });
    backupStream = fs.createWriteStream(backupPath);
    backupStream.write("[\n");
  }
  let firstBackup = true;

  for (const name of COLLECTIONS) {
    const collection = db.collection(name);
    const docs = await collection
      .find({}, { projection: { image: 1, coverImage: 1, gallery: 1, images: 1, name: 1, title: 1, slug: 1 } })
      .toArray();

    for (const doc of docs) {
      const values = collectBase64(doc);
      if (!values.length) continue;
      totals.docs += 1;
      totals.images += values.length;
      totals.bytes += values.reduce((sum, value) => sum + value.length, 0);
      const label = `${name}/${doc._id} (${doc.slug || doc.name || doc.title || ""})`;

      if (!APPLY) {
        console.log(`[preview] ${label}: ${values.length} image(s)`);
        continue;
      }

      try {
        const original = {};
        for (const field of ["image", "coverImage", "gallery", "images"]) if (doc[field] !== undefined) original[field] = doc[field];
        backupStream.write(`${firstBackup ? "" : ",\n"}${JSON.stringify({ collection: name, _id: String(doc._id), original })}`);
        firstBackup = false;

        const urlFor = new Map();
        for (const value of values) urlFor.set(value, await upload(value, `adline_migrated/${name}`));
        const update = replaceAll(doc, urlFor);
        await collection.updateOne({ _id: doc._id }, { $set: update });
        totals.updated += 1;
        console.log(`[done] ${label}: ${values.length} image(s) uploaded`);
      } catch (error) {
        totals.failed += 1;
        console.error(`[failed] ${label}:`, error?.message || error);
      }
    }
  }

  if (backupStream) {
    backupStream.write("\n]\n");
    await new Promise((resolve) => backupStream.end(resolve));
    console.log(`Backup of original values: ${backupPath}`);
  }

  console.log(
    `${APPLY ? "Migrated" : "Would migrate"}: ${totals.docs} documents, ${totals.images} unique images, ` +
      `${(totals.bytes / 1024 / 1024).toFixed(1)} MB of base64` +
      (APPLY ? ` | updated ${totals.updated}, failed ${totals.failed}` : ""),
  );
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error?.message || error);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
