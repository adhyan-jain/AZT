import { Request, Response } from "express";
import prisma from "@/utils/prisma";

export async function listRegions(req: Request, res: Response) {
  const regions = await prisma.region.findMany({ orderBy: { name: "asc" } });
  res.json({ data: regions });
}

export async function createRegion(req: Request, res: Response) {
  try {
    const { name, slug } = req.body;
    const region = await prisma.region.create({ data: { name, slug } });
    res.status(201).json({ data: region });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}
