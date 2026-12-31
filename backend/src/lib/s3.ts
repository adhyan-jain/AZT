import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";

const region = process.env.AWS_REGION;
const bucket = process.env.S3_BUCKET_NAME;

export const s3Bucket = bucket;

export const s3Client = new S3Client({
  region,
  // Set for S3-compatible stores (local development); unset means AWS.
  endpoint: process.env.S3_ENDPOINT || undefined,
  forcePathStyle: !!process.env.S3_ENDPOINT,
  credentials:
    process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
      ? {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        }
      : undefined,
});

export async function uploadBufferToS3(
  buffer: Buffer,
  key: string,
  contentType: string,
): Promise<string> {
  if (!bucket) {
    throw new Error("S3_BUCKET_NAME is not configured");
  }

  const upload = new Upload({
    client: s3Client,
    params: { Bucket: bucket, Key: key, Body: buffer, ContentType: contentType },
    partSize: 10 * 1024 * 1024,
    queueSize: 4,
  });
  await upload.done();

  const publicBase = process.env.S3_PUBLIC_URL;
  if (publicBase) {
    return `${publicBase.replace(/\/$/, "")}/${key}`;
  }
  return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
}
