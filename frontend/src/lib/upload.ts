import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

export const MAX_PDF = 500 * 1024 * 1024;
export const INTAKE_ACCEPT = ".pdf,.qxp,.qxd,.zip,.txt";
export type IntakeMetadata = { quarkVersion?: string; operatingSystem?: string; layout?: string };

export function intakeKind(name: string) {
  if (/\.qx[pd]$/i.test(name)) return "QUARK";
  if (/\.zip$/i.test(name)) return "BUNDLE";
  if (/\.txt$/i.test(name)) return "TEXT";
  return "PDF";
}

export function intakeError(files: File[], exportOnly = false) {
  if (!files.length) return "Choose a file.";
  if (exportOnly && (files.length !== 1 || !/\.pdf$/i.test(files[0].name))) return "Choose a single PDF exported from Quark.";
  const kinds = files.map((file) => intakeKind(file.name));
  if (new Set(kinds).size !== kinds.length || kinds.includes("BUNDLE") && kinds.length !== 1) {
    return "You can pick one PDF, one Quark file and one TXT. Upload a ZIP separately.";
  }
  for (const file of files) {
    if (!/\.(pdf|qx[dp]|zip|txt)$/i.test(file.name) || !file.size) return "Choose a PDF, Quark, ZIP or TXT file.";
    const size = intakeKind(file.name) === "QUARK" ? 1536 : intakeKind(file.name) === "TEXT" ? 5 : 500;
    if (file.size > size * 1024 * 1024) return `File is larger than ${size === 1536 ? "1.5 GB" : `${size} MB`}.`;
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
