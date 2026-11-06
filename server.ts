import dotenv from "dotenv";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { DB_NAME, initDatabase, pool } from "./src/db";
import { authRouter } from "./src/routes/auth";
import { setupPush, startStreakReminders } from "./src/push";
import { friendsRouter } from "./src/routes/friends";
import { meRouter } from "./src/routes/me";
import { pushRouter } from "./src/routes/push";
import { workoutsRouter } from "./src/routes/workouts";
import { asyncHandler, errorHandler } from "./src/validation";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, ".env.local") });
dotenv.config();

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  await initDatabase();
  if (setupPush()) startStreakReminders();

  const app = express();
  // Atras de um proxy (Render, Railway, Nginx) o IP real vem do X-Forwarded-For;
  // sem isso o rate limit enxerga todos os usuarios com o IP do proxy.
  const trustProxy = Number(process.env.TRUST_PROXY || 0);
  if (trustProxy > 0) app.set("trust proxy", trustProxy);
  app.use(express.json({ limit: "512kb" }));

  app.get("/api/health", asyncHandler(async (_req, res) => {
    await pool.query("SELECT 1");
    res.json({ ok: true, app: "FitQuest API", database: DB_NAME });
  }));

  app.use("/api/auth", authRouter);
  app.use("/api/me", meRouter);
  app.use("/api/push", pushRouter);
  app.use("/api/friends", friendsRouter);
  app.use("/api/workouts", workoutsRouter);
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Endpoint nao encontrado." });
  });
  app.use("/api", errorHandler);

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`FitQuest rodando em http://localhost:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error("Erro ao iniciar o servidor:", error);
  process.exit(1);
});
