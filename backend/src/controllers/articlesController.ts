import { Request, Response } from "express";
import prisma from "@/utils/prisma";

export async function listArticles(req: Request, res: Response) {
  const articles = await prisma.article.findMany({
    orderBy: { createdAt: "desc" },
  });
  res.json({ data: articles });
}

export async function getArticle(req: Request, res: Response) {
  const { slug } = req.params;
  const article = await prisma.article.findUnique({ where: { slug } });
  if (!article) return res.status(404).json({ error: "Article not found" });
  res.json({ data: article });
}

export async function createArticle(req: Request, res: Response) {
  try {
    const {
      title,
      slug,
      excerpt,
      content,
      featuredImage,
      pdfPageNumber,
      isPublished,
      editionId,
      regionIds,
      communityIds,
    } = req.body;

    const article = await prisma.article.create({
      data: {
        title,
        slug,
        excerpt,
        content,
        featuredImage,
        pdfPageNumber: pdfPageNumber ? Number(pdfPageNumber) : null,
        isPublished: !!isPublished,
        edition: editionId ? { connect: { id: Number(editionId) } } : undefined,
      },
    });

    // connect regions
    if (Array.isArray(regionIds) && regionIds.length) {
      const connectRegions = regionIds.map((id: any) => ({
        articleId: article.id,
        regionId: Number(id),
      }));
      await prisma.articleRegion.createMany({
        data: connectRegions,
        skipDuplicates: true,
      });
    }

    // connect communities
    if (Array.isArray(communityIds) && communityIds.length) {
      const connectCommunities = communityIds.map((id: any) => ({
        articleId: article.id,
        communityId: Number(id),
      }));
      await prisma.articleCommunity.createMany({
        data: connectCommunities,
        skipDuplicates: true,
      });
    }

    res.status(201).json({ data: article });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}

export async function updateArticle(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const data = req.body;
    if (data.pdfPageNumber) data.pdfPageNumber = Number(data.pdfPageNumber);
    const article = await prisma.article.update({
      where: { id: Number(id) },
      data,
    });
    res.json({ data: article });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}

export async function deleteArticle(req: Request, res: Response) {
  try {
    const { id } = req.params;
    await prisma.article.delete({ where: { id: Number(id) } });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}
