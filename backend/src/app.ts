import express from "express";
import cors from "cors";
import helmet from "helmet";
import { MemoryStore } from "express-rate-limit";
import cookieParser from "cookie-parser";
import { editionFilesRouter, editionsRouter } from "@/modules/issues/routes";
import { candidatesRouter, importsRouter } from "@/modules/extraction/routes";
import { adminSubmissionsRouter, submissionsRouter } from "@/modules/submissions/routes";
import { adminEventsRouter, publicEntriesRouter, publicEventsRouter } from "@/modules/events/routes";
import adminRouter from "@/routes/admin";
import articlesRouter from "@/modules/stories/routes";
import mediaRouter, { adminMediaRouter } from "@/modules/media/routes";
import { adminSiteRouter, publicSiteRouter, storyTagsRouter } from "@/modules/site/routes";
import searchRouter from "@/modules/search/routes";
import { adminSubjectsRouter, publicSubjectsRouter } from "@/modules/taxonomy/subjects.routes";
import { adminIssueTextRouter, issueTextRouter } from "@/modules/search/page-text.routes";
import { taxonomyRouter } from "@/modules/taxonomy/routes";
import uploadRouter from "@/modules/upload/routes";
import directoryRouter, { adminListingsRouter, publicListingsRouter } from "@/modules/directory/routes";
import { authRouter } from "@/modules/auth/routes";
import usersRouter from "@/modules/users/routes";
import { notFound, errorHandler } from "@/middleware/errorHandler";
import { ApiError } from "@/lib/errors";
import { fromWebServer, isRead, limitRequests } from "@/lib/rateLimit";
import { readToken } from "@/modules/auth/session";
import { adminAnalyticsRouter, analyticsRouter } from "@/modules/analytics/routes";
import { notificationsRouter } from "@/modules/notifications/routes";
import { deskRouter, operationsRouter } from "@/modules/operations/routes";

import { distributionRouter, feedTokensRouter } from "@/modules/distribution/routes";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");

  // Number of reverse proxies in front of us, so rate limits see the real IP.
  app.set("trust proxy", Number(process.env.TRUST_PROXY) || 0);

  const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const vercelPreviewPattern = /^https:\/\/azt(-[a-z0-9]+)*-adhyan-jains-projects\.vercel\.app$/;
  const allowPreviews = process.env.ALLOW_VERCEL_PREVIEWS === "true";

  app.use(helmet({
    strictTransportSecurity: process.env.NODE_ENV === "production",
    crossOriginResourcePolicy: { policy: "same-origin" },
  }));
  app.use(cookieParser());
  app.use((req, res, next) => {
    if (!isRead(req.method) || req.headers.authorization || readToken(req) || /^\/api\/auth(?:\/|$)/i.test(req.path)) {
      res.set("Cache-Control", "private, no-store");
    }
    next();
  });
  app.use(
    cors({
      credentials: true,
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin) || (allowPreviews && vercelPreviewPattern.test(origin))) {
          return callback(null, true);
        }
        callback(new ApiError("FORBIDDEN", "Origin not allowed", "इस वेबसाइट से अनुरोध की अनुमति नहीं है"));
      },
    }),
  );
  app.use("/api", limitRequests("writes", 600, { skip: (req) => isRead(req.method) || /^\/analytics\/?$/i.test(req.path) }));
  app.use("/api/search", limitRequests("search", 600, { skip: (req) => !isRead(req.method) || fromWebServer(req), passOnStoreError: true }));
  app.use(
    ["/api/articles", "/api/editions", "/api/media", "/api/regions", "/api/communities", "/api/categories", "/api/directory"],
    // Pages rendered by the website all come from its one address, so this only stops floods.
    limitRequests("public-reads", 3000, { skip: (req) => !isRead(req.method) || fromWebServer(req), store: new MemoryStore() }),
  );
  app.use(express.json({ limit: "1mb" }));

  app.use("/api/editions", editionsRouter);
  app.use("/api/edition-files", editionFilesRouter);
  app.use("/api/imports", importsRouter);
  app.use("/api/candidates", candidatesRouter);
  app.use("/api/submissions", submissionsRouter());
  app.use("/api/admin/submissions", adminSubmissionsRouter);
  app.use("/api/admin/events", adminEventsRouter);
  app.use("/api/events", publicEventsRouter());
  app.use("/api/entries", publicEntriesRouter());
  app.use("/api/admin/site", adminSiteRouter);
  app.use("/api/admin/media", adminMediaRouter);
  app.use("/api/site", publicSiteRouter);
  app.use("/api/admin/story-tags", storyTagsRouter);
  app.use("/api/analytics", analyticsRouter);
  app.use("/api/admin/analytics", adminAnalyticsRouter);
  app.use("/api/admin/notifications", notificationsRouter);
  app.use("/api/admin/operations", operationsRouter);
  app.use("/api/v1", distributionRouter);
  app.use("/api/admin/feed-tokens", feedTokensRouter);
  app.use("/api/admin", deskRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/media", mediaRouter);
  app.use("/api/search", searchRouter);
  app.use("/api/subjects", publicSubjectsRouter);
  app.use("/api/admin/subjects", adminSubjectsRouter);
  app.use("/api/issue-text", issueTextRouter);
  app.use("/api/admin/issue-text", adminIssueTextRouter);
  app.use("/api/articles", articlesRouter);
  app.use("/api/regions", taxonomyRouter("region"));
  app.use("/api/communities", taxonomyRouter("community"));
  app.use("/api/categories", taxonomyRouter("category"));
  app.use("/api/upload", uploadRouter);
  app.use("/api/auth", authRouter());
  app.use("/api/directory/listings", publicListingsRouter);
  app.use("/api/admin/listings", adminListingsRouter);
  app.use("/api/directory", directoryRouter);
  app.use("/api/users", usersRouter);

  app.get("/health", (req, res) => res.json({ status: "ok" }));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
