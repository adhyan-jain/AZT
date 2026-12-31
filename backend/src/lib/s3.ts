import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { clock } from "@/lib/clock";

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

  const sizeMb = (buffer.length / 1024 / 1024).toFixed(2);
  console.log(`[s3] uploading ${key} (${sizeMb} MB, ${contentType}) to ${bucket}...`);
  const startedAt = clock.now().getTime();

  try {
    const upload = new Upload({
      client: s3Client,
      params: {
        Bucket: bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      },
      // Only kicks in multipart above ~5MB; smaller files still go through
      // as a single part.
      partSize: 10 * 1024 * 1024,
      queueSize: 4,
    });

    let lastLoggedPercent = -1;
    upload.on("httpUploadProgress", (progress) => {
      if (!progress.total) return;
      const percent = Math.round((progress.loaded! / progress.total) * 100);
      // Log every 10% instead of every part to keep the console readable.
      if (percent >= lastLoggedPercent + 10) {
        lastLoggedPercent = percent;
        const elapsedSec = (clock.now().getTime() - startedAt) / 1000;
        console.log(
          `[s3] ${key}: ${percent}% (${(progress.loaded! / 1024 / 1024).toFixed(1)}/${(progress.total / 1024 / 1024).toFixed(1)} MB, ${elapsedSec.toFixed(1)}s elapsed)`,
        );
      }
    });

    await upload.done();
  } catch (err) {
    console.error(`[s3] upload FAILED for ${key} after ${clock.now().getTime() - startedAt}ms`);
    throw err;
  }

  const elapsedMs = clock.now().getTime() - startedAt;
  const mbps = ((buffer.length / 1024 / 1024) / (elapsedMs / 1000)).toFixed(2);
  console.log(`[s3] uploaded ${key} in ${elapsedMs}ms (${mbps} MB/s)`);

  const publicBase = process.env.S3_PUBLIC_URL;
  if (publicBase) {
    return `${publicBase.replace(/\/$/, "")}/${key}`;
  }
  return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
}
