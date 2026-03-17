import "dotenv/config";
import express from "express";

const app = express();
const port = Number(process.env.API_PORT ?? 4000);

app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({ service: "api", status: "ok" });
});

app.listen(port, () => {
  console.log(`[api] running on http://localhost:${port}`);
});
