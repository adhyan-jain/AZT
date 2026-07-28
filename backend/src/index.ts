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

app.use(express.json());
app.use(
  cors({
    origin: process.env.CORS_ORIGIN || "http://localhost:3000",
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
