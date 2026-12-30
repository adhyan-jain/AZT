import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { editionFilesRouter, editionsRouter } from "@/modules/issues/routes";
import { candidatesRouter, importsRouter } from "@/modules/extraction/routes";
import adminRouter from "@/routes/admin";
import articlesRouter from "@/modules/stories/routes";
import mediaRouter from "@/modules/media/routes";
import searchRouter from "@/modules/search/routes";
import regionsRouter from "@/routes/regions";
import communitiesRouter from "@/routes/communities";
import categoriesRouter from "@/routes/categories";
import uploadRouter from "@/routes/upload";
import directoryRouter from "@/routes/directory";
import { authRouter } from "@/modules/auth/routes";
import usersRouter from "@/modules/users/routes";
import { notFound, errorHandler } from "@/middleware/errorHandler";
import { ApiError } from "@/lib/errors";

export function createApp() {
  const app = express();

  // Number of reverse proxies in front of us, so rate limits see the real IP.
  app.set("trust proxy", Number(process.env.TRUST_PROXY) || 0);

  // CORS_ORIGIN is a comma-separated list of exact allowed origins (e.g. your
  // custom domain, or "http://localhost:3000" for local dev). On top of that,
  // always allow any Vercel preview/production URL for this project — Vercel
  // assigns every deployment a new random hash URL, so pinning CORS_ORIGIN to
  // one specific deploy breaks on the very next deploy.
  const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const vercelPreviewPattern = /^https:\/\/azt(-[a-z0-9]+)*-adhyan-jains-projects\.vercel\.app$/;

  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.use(
    cors({
      credentials: true,
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin) || vercelPreviewPattern.test(origin)) {
          return callback(null, true);
        }
        callback(new ApiError("FORBIDDEN", `Origin ${origin} not allowed by CORS`));
      },
    }),
  );

  app.use("/api/editions", editionsRouter);
  app.use("/api/edition-files", editionFilesRouter);
  app.use("/api/imports", importsRouter);
  app.use("/api/candidates", candidatesRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/media", mediaRouter);
  app.use("/api/search", searchRouter);
  app.use("/api/articles", articlesRouter);
  app.use("/api/regions", regionsRouter);
  app.use("/api/communities", communitiesRouter);
  app.use("/api/categories", categoriesRouter);
  app.use("/api/upload", uploadRouter);
  app.use("/api/auth", authRouter());
  app.use("/api/directory", directoryRouter);
  app.use("/api/users", usersRouter);

  app.get("/health", (req, res) => res.json({ status: "ok" }));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
