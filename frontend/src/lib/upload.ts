import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

export const MAX_PDF = 500 * 1024 * 1024;

/** Hashes in slices, so a phone does not hold the whole issue in memory. */
export async function hashFile(file: Blob, onProgress: (done: number) => void, signal?: AbortSignal) {
  const hash = sha256.create();
  const step = 5 * 1024 * 1024;
  for (let at = 0; at < file.size; at += step) {
    signal?.throwIfAborted();
    hash.update(new Uint8Array(await file.slice(at, at + step).arrayBuffer()));
    onProgress(Math.min(file.size, at + step));
  }
  return bytesToHex(hash.digest());
}
