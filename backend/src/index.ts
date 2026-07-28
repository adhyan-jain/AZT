import express from "express";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

import editionsRouter from "@/routes/editions";
import articlesRouter from "@/routes/articles";
import regionsRouter from "@/routes/regions";
import communitiesRouter from "@/routes/communities";
import categoriesRouter from "@/routes/categories";
import uploadRouter from "@/routes/upload";
import authRouter from "@/routes/auth";
import directoryRouter from "@/routes/directory";
import usersRouter from "@/routes/users";
import { notFound, errorHandler } from "@/middleware/errorHandler";

const app = express();
const port = process.env.PORT || 4000;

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

app.use(express.json());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin) || vercelPreviewPattern.test(origin)) {
        return callback(null, true);
      }
      callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
  }),
);

app.use("/api/editions", editionsRouter);
app.use("/api/articles", articlesRouter);
app.use("/api/regions", regionsRouter);
app.use("/api/communities", communitiesRouter);
app.use("/api/categories", categoriesRouter);
app.use("/api/upload", uploadRouter);
app.use("/api/auth", authRouter);
app.use("/api/directory", directoryRouter);
app.use("/api/users", usersRouter);

app.get("/health", (req, res) => res.json({ status: "ok" }));

app.use(notFound);
app.use(errorHandler as any);

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`AZT backend running on http://localhost:${port}`);
});
