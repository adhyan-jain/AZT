require("dotenv").config();
const express = require("express");
const cors = require("cors");

const app = express();
const port = process.env.PORT || 4000;

app.use(express.json());
app.use(
  cors({
    origin: process.env.CORS_ORIGIN || "http://localhost:3000",
  }),
);

// Health
app.get("/health", (req, res) => res.json({ status: "ok" }));

// Example: public articles endpoint (placeholder)
app.get("/api/articles", (req, res) => {
  res.json({
    articles: [
      { id: 1, title: "Sample article 1", excerpt: "This is a placeholder." },
      { id: 2, title: "Sample article 2", excerpt: "Replace with real data." },
    ],
  });
});

// Example: basic auth-check endpoint using API key from env
app.get("/api/admin/check", (req, res) => {
  const key = req.header("x-api-key") || req.query.key;
  if (!process.env.ADMIN_API_KEY) {
    return res.status(500).json({ error: "ADMIN_API_KEY not configured" });
  }
  if (key === process.env.ADMIN_API_KEY) return res.json({ ok: true });
  return res.status(401).json({ ok: false });
});

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`AZT backend listening on port ${port}`);
});
