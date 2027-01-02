import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

export const MAX_PDF = 500 * 1024 * 1024;
export const INTAKE_ACCEPT = ".pdf,.qxp,.qxd,.zip,.txt";
export type IntakeMetadata = { quarkVersion?: string; operatingSystem?: string; layout?: string; autoDivide?: boolean };

export function intakeKind(name: string) {
  if (/\.qx[pd]$/i.test(name)) return "QUARK";
  if (/\.zip$/i.test(name)) return "BUNDLE";
  if (/\.txt$/i.test(name)) return "TEXT";
  return "PDF";
}

export function intakeError(files: File[], exportOnly = false) {
  if (!files.length) return "File चुनें।";
  if (exportOnly && (files.length !== 1 || !/\.pdf$/i.test(files[0].name))) return "Quark से export की हुई एक PDF चुनें।";
  const kinds = files.map((file) => intakeKind(file.name));
  if (new Set(kinds).size !== kinds.length || kinds.includes("BUNDLE") && kinds.length !== 1) {
    return "एक PDF, एक Quark file और एक TXT file चुन सकते हैं। ZIP अलग से upload करें।";
  }
  for (const file of files) {
    if (!/\.(pdf|qx[dp]|zip|txt)$/i.test(file.name) || !file.size) return "PDF, Quark, ZIP या TXT file चुनें।";
    const size = intakeKind(file.name) === "QUARK" ? 1536 : intakeKind(file.name) === "TEXT" ? 5 : 500;
    if (file.size > size * 1024 * 1024) return `File ${size === 1536 ? "1.5 GB" : `${size} MB`} से बड़ी है।`;
  }
  return "";
}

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
