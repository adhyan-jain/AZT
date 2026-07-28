import { Request, Response } from "express";
import prisma from "@/utils/prisma";

export async function listUsers(req: Request, res: Response) {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, email: true, name: true, role: true, createdAt: true },
  });
  res.json({ data: users });
}

export async function updateUserRole(req: Request, res: Response) {
  try {
    const { email, role } = req.body;
    if (!email || !email.trim()) {
      return res.status(400).json({ error: "Email is required" });
    }
    if (role !== "ADMIN" && role !== "VIEWER") {
      return res.status(400).json({ error: "Role must be ADMIN or VIEWER" });
    }

    const target = await prisma.user.findUnique({ where: { email: email.trim() } });
    if (!target) {
      return res.status(404).json({
        error: "No account with that email yet — they need to sign up first, then you can promote them.",
      });
    }

    if (target.id === req.user?.id && role === "VIEWER") {
      return res.status(400).json({ error: "You can't remove your own admin access." });
    }

    const updated = await prisma.user.update({
      where: { email: email.trim() },
      data: { role },
      select: { id: true, email: true, name: true, role: true, createdAt: true },
    });

    res.json({ data: updated });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}
