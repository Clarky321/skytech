import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  CreateBucketCommand,
  GetBucketPolicyCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import sharp from 'sharp';
import type { AppConfig } from '../platform/config.js';
import { notFound } from '../platform/problem.js';
import { detectImageMime } from './image-processing.js';

export function privateStore(config: AppConfig) {
  return {
    Bucket: config.S3_BUCKET + '-private',
    client: new S3Client({
      endpoint: config.S3_ENDPOINT,
      region: config.S3_REGION,
      forcePathStyle: config.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: config.S3_ACCESS_KEY, secretAccessKey: config.S3_SECRET_KEY },
    }),
  };
}
type Store = ReturnType<typeof privateStore>;
const missing = (err: unknown) =>
  err instanceof S3ServiceException && err.$metadata.httpStatusCode === 404;

export async function ensurePrivate({ Bucket, client }: Store) {
  try {
    await client.send(new HeadBucketCommand({ Bucket }));
  } catch (err) {
    if (!missing(err)) throw err;
    await client.send(new CreateBucketCommand({ Bucket }));
  }
  try {
    await client.send(new GetBucketPolicyCommand({ Bucket }));
  } catch (err) {
    if (missing(err)) return;
    throw err;
  }
  throw new Error('Library bucket must have no bucket policy. Use private service credentials.');
}

export async function storeBlob(store: Store, folder: string, digest: string) {
  if (!/^[a-f0-9]{64}$/.test(digest)) throw Error('Invalid digest');
  const path = join(folder, 'blobs', digest);
  if ((await stat(path)).size > 200 * 1024 * 1024) throw Error('File exceeds 200 MiB');
  const body = await readFile(path);
  if (createHash('sha256').update(body).digest('hex') !== digest) throw Error('Checksum mismatch');
  await putPrivateBytes(store, body, digest);
}

export async function putPrivateBytes(store: Store, body: Buffer, digest: string) {
  async function put(suffix: string, make: () => Promise<Buffer>, contentType: string) {
    const key = { Bucket: store.Bucket, Key: digest + suffix };
    try {
      await store.client.send(new HeadObjectCommand(key));
      return;
    } catch (err) {
      if (!missing(err)) throw err;
    }
    await store.client.send(
      new PutObjectCommand({
        ...key,
        Body: await make(),
        ContentType: contentType,
        CacheControl: 'private, no-store',
      }),
    );
  }
  await put('', () => Promise.resolve(body), 'application/octet-stream');
  if (await detectImageMime(body))
    await put(
      '.webp',
      () => sharp(body, { limitInputPixels: 50000000 }).rotate().webp({ quality: 90 }).toBuffer(),
      'image/webp',
    );
}

export async function readPrivate(store: Store, digest: string, inline: boolean) {
  try {
    return await store.client.send(
      new GetObjectCommand({ Bucket: store.Bucket, Key: digest + (inline ? '.webp' : '') }),
    );
  } catch (err) {
    if (missing(err)) throw notFound('Файл недоступен');
    throw err;
  }
}
