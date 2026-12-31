import { expect, it, vi } from "vitest";
import { errorHandler } from "@/middleware/errorHandler";
import { publicObjectUrl } from "@/modules/media/queries";
import type { Request, Response } from "express";

it("logs structured errors without identifiers, inputs or exception details supplied by a caller", () => {
  const write = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const req = { method: "POST", baseUrl: "/api/auth", route: { path: "/recovery" }, originalUrl: "/api/auth/recovery?token=private",
      body: { password: "private" } } as Request;
    const res = { locals: {}, status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    errorHandler(Object.assign(new Error("private"), { code: "private", name: "private" }), req, res, vi.fn());
    const logged = write.mock.calls[0][0];
    expect(JSON.parse(logged)).toMatchObject({ level: "error", event: "api.request.failed", method: "POST", code: "INTERNAL" });
    expect(logged).not.toContain("private");
  } finally {
    write.mockRestore();
  }
});

it("keeps ordinary legacy media URLs and removes URLs that carry credentials", () => {
  expect(publicObjectUrl("https://files.example.invalid/issues/a.pdf")).toBe("https://files.example.invalid/issues/a.pdf");
  expect(publicObjectUrl("/api/media/photo.webp")).toBe("/api/media/photo.webp");
  for (const url of [
    "https://user:password@files.example.invalid/a.pdf",
    "https://files.example.invalid/a.pdf?version=1&amp;X-Amz-Signature=private",
    "https://files.example.invalid/a.pdf?access_token=private",
  ]) expect(publicObjectUrl(url)).toBeNull();
});
