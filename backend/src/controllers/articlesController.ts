import { Request, Response } from "express";
import prisma from "@/utils/prisma";

const DEFAULT_LIMIT = 12;

export async function listArticles(req: Request, res: Response) {
  const isAdmin = req.user?.role === "ADMIN";
  const includeUnpublished = isAdmin && req.query.includeUnpublished === "true";

  const where = includeUnpublished ? {} : { isPublished: true };

  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.max(1, Number(req.query.limit) || DEFAULT_LIMIT);
  const skip = req.query.skip !== undefined ? Number(req.query.skip) : (page - 1) * limit;
  const take = req.query.take !== undefined ? Number(req.query.take) : limit;

  const include = {
    edition: true,
    regions: { include: { region: true } },
    communities: { include: { community: true } },
    categories: { include: { category: true } },
  };

  const [rows, total] = await Promise.all([
    prisma.article.findMany({
      where,
      include,
      orderBy: [{ isHighlighted: "desc" }, { score: "desc" }, { createdAt: "desc" }],
      skip,
      take,
    }),
    prisma.article.count({ where }),
  ]);

  const articles = rows.map(serializeArticle);

  res.json({ data: articles, articles, total, page, limit: take });
}

export async function getArticle(req: Request, res: Response) {
  const slug = req.params.slug as string;
  const isAdmin = req.user?.role === "ADMIN";
  const article = await prisma.article.findUnique({
    where: { slug },
    include: {
      edition: true,
      regions: { include: { region: true } },
      communities: { include: { community: true } },
      categories: { include: { category: true } },
    },
  });
  if (!article) return res.status(404).json({ error: "Article not found" });
  if (!article.isPublished && !isAdmin) {
    return res.status(404).json({ error: "Article not found" });
  }
  res.json({ data: serializeArticle(article) });
}

function serializeArticle(article: any) {
  return {
    ...article,
    regions: article.regions?.map((r: any) => r.region) ?? [],
    communities: article.communities?.map((c: any) => c.community) ?? [],
    categories: article.categories?.map((c: any) => c.category) ?? [],
  };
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
      isHighlighted,
      standalone,
      author,
      score,
      editionId,
      regionIds,
      communityIds,
      categoryIds,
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
        isHighlighted: !!isHighlighted,
        standalone: !!standalone,
        author: author || null,
        score: score !== undefined ? Number(score) : 0,
        edition: editionId && !standalone ? { connect: { id: Number(editionId) } } : undefined,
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

    // connect categories
    if (Array.isArray(categoryIds) && categoryIds.length) {
      const connectCategories = categoryIds.map((id: any) => ({
        articleId: article.id,
        categoryId: Number(id),
      }));
      await prisma.articleCategory.createMany({
        data: connectCategories,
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
    if (data.editionId !== undefined) data.editionId = data.editionId ? Number(data.editionId) : null;
    if (data.standalone) {
      data.editionId = null;
      data.pdfPageNumber = null;
    }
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
