import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";

dotenv.config();

import editionsRouter from "@/routes/editions";
import articlesRouter from "@/routes/articles";
import regionsRouter from "@/routes/regions";
import communitiesRouter from "@/routes/communities";
import categoriesRouter from "@/routes/categories";
import uploadRouter from "@/routes/upload";
import authRouter from "@/routes/auth";
import { notFound, errorHandler } from "@/middleware/errorHandler";

const app = express();
const port = process.env.PORT || 4000;

app.use(express.json());
app.use(
  cors({
    origin: process.env.CORS_ORIGIN || "http://localhost:3000",
  }),
);

// serve uploads statically — harden against stored-content executing as script
app.use(
  "/uploads",
  (req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!/\.(jpg|jpeg|png|gif|webp)$/i.test(req.path)) {
      res.setHeader("Content-Disposition", "attachment");
    }
    next();
  },
  express.static(path.join(process.cwd(), "uploads")),
);

app.use("/api/editions", editionsRouter);
app.use("/api/articles", articlesRouter);
app.use("/api/regions", regionsRouter);
app.use("/api/communities", communitiesRouter);
app.use("/api/categories", categoriesRouter);
app.use("/api/upload", uploadRouter);
app.use("/api/auth", authRouter);

app.get("/health", (req, res) => res.json({ status: "ok" }));

app.use(notFound);
app.use(errorHandler as any);

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`AZT backend running on http://localhost:${port}`);
});
