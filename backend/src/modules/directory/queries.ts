import prisma from "@/utils/prisma";

export const listReleases = () => prisma.directoryRelease.findMany({ orderBy: { releaseDate: "desc" } });
