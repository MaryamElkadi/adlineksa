import type { Model, PipelineStage } from 'mongoose';

export type HomepageImageCollection = 'products' | 'categories' | 'services' | 'exhibitions';
export type HomepageImageField = 'image' | 'coverImage';

const BASE64_IMAGE = /^data:image\/(?:jpe?g|png|webp|avif|gif);base64,/i;

export function isBase64Image(value: unknown): value is string {
  return typeof value === 'string' && BASE64_IMAGE.test(value);
}

/**
 * Images stored as base64 in MongoDB are swapped for a small URL that streams
 * the same bytes (cacheable), so list responses and pages stay light.
 */
export function homepageImageUrl(
  collection: HomepageImageCollection,
  id: string,
  image: string | undefined,
  updatedAt?: Date | string,
  field: HomepageImageField = 'image',
) {
  if (!image) return '/products/printing.png';

  if (isBase64Image(image)) {
    const version = updatedAt instanceof Date ? updatedAt.getTime() : updatedAt ? Date.parse(updatedAt) : 0;
    const params = new URLSearchParams();
    if (field === 'coverImage') params.set('field', 'cover');
    if (version) params.set('v', String(version));
    const query = params.toString();
    return `/api/homepage-image/${collection}/${id}${query ? `?${query}` : ''}`;
  }

  return image;
}

const BASE64_STUB = 'data:image/jpeg;base64,';

/**
 * MongoDB projection expression: returns the field as-is unless it holds an
 * inline base64 image, in which case only a tiny stub is sent over the wire.
 * Pair with withServedImages(), which turns the stub into a served URL.
 */
export function base64StubExpression(field: HomepageImageField) {
  return {
    $cond: [
      { $eq: [{ $substrCP: [{ $ifNull: [`$${field}`, ''] }, 0, 5] }, 'data:'] },
      BASE64_STUB,
      `$${field}`,
    ],
  };
}

/** Replaces base64 `image` / `coverImage` values on a plain document with served URLs. */
export function withServedImages<T extends { _id?: unknown; id?: unknown; image?: unknown; coverImage?: unknown; updatedAt?: Date | string }>(
  collection: HomepageImageCollection,
  doc: T,
): T {
  const id = String(doc._id ?? doc.id);
  const next = { ...doc };
  if (isBase64Image(doc.image)) next.image = homepageImageUrl(collection, id, doc.image, doc.updatedAt);
  if (isBase64Image(doc.coverImage)) {
    next.coverImage = homepageImageUrl(collection, id, doc.coverImage, doc.updatedAt, 'coverImage');
  }
  return next;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AggregatableModel = Model<any>;

/**
 * Lists documents with every field intact, except that base64 `image` /
 * `coverImage` values are stubbed inside MongoDB and returned as served URLs.
 */
export async function listWithServedImages(
  model: AggregatableModel,
  collection: HomepageImageCollection,
  match: Record<string, unknown>,
  sort: Record<string, 1 | -1>,
  limit = 0,
) {
  const pipeline: PipelineStage[] = [{ $match: match }, { $sort: sort }];
  if (limit > 0) pipeline.push({ $limit: limit });
  pipeline.push({ $set: { image: base64StubExpression('image'), coverImage: base64StubExpression('coverImage') } });
  const docs = (await model.aggregate(pipeline)) as { _id?: unknown; image?: unknown; coverImage?: unknown; updatedAt?: Date | string }[];
  return docs.map((doc) => withServedImages(collection, doc));
}
